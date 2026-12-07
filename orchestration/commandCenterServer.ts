/**
 * ASTRA Engineering Command Center — HTTP + SSE Server
 *
 * Single source of truth backed directly by SQLite (.orchestrator/orchestrator.db),
 * AutonomousConductor, TeamRunner, AgentExecutionAdapter, ROLE_REGISTRY, and skillsDiscovery.
 * All persisted updates are committed to SQLite before being broadcast over SSE.
 */

import http from 'http';
import fs from 'fs';
import path from 'path';
import Database from 'better-sqlite3';
import { getDatabase } from './db';
import { ROLE_REGISTRY, RoleId, getRole } from './roleRegistry';
import { TeamRunner } from './teamRunner';
import { AgentExecutionAdapter, redactSecrets } from './agentAdapter';
import { AutonomousConductor } from './autonomousConductor';
import { WorkspaceManager } from './workspaceManager';
import { discoverAndSyncSkills } from './skillsDiscovery';

const UI_DIR = path.resolve(__dirname, 'ui');

function safeJsonParse<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function sendJson(res: http.ServerResponse, statusCode: number, data: unknown): void {
  const payload = redactSecrets(JSON.stringify(data));
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
  });
  res.end(payload);
}

function readRequestBody(req: http.IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', (chunk) => {
      body += chunk.toString();
      if (body.length > 2 * 1024 * 1024) {
        reject(new Error('Request body too large'));
      }
    });
    req.on('end', () => resolve(body));
    req.on('error', reject);
  });
}

function isLocalOrigin(req: http.IncomingMessage): boolean {
  const origin = req.headers.origin;
  if (origin) {
    try {
      const u = new URL(origin);
      if (u.hostname !== '127.0.0.1' && u.hostname !== 'localhost') return false;
    } catch {
      return false;
    }
  }
  const host = req.headers.host || '';
  if (host && !host.startsWith('127.0.0.1') && !host.startsWith('localhost')) {
    return false;
  }
  return true;
}

export class CommandCenterServer {
  private db: Database.Database;
  private workspaceMgr: WorkspaceManager;
  private runner: TeamRunner;
  private adapter: AgentExecutionAdapter;
  private conductor: AutonomousConductor;
  private sseClients = new Set<http.ServerResponse>();
  private lastFingerprint = '';
  private pollTimer: NodeJS.Timeout | null = null;
  private server: http.Server | null = null;

  constructor(db?: Database.Database) {
    this.db = db || getDatabase();
    this.workspaceMgr = new WorkspaceManager();
    this.runner = new TeamRunner(this.db, this.workspaceMgr);
    this.adapter = new AgentExecutionAdapter(this.db, this.runner);
    this.conductor = new AutonomousConductor(this.db, this.workspaceMgr);

    const skillCount = (this.db.prepare('SELECT COUNT(*) as cnt FROM skills_registry').get() as { cnt: number }).cnt;
    if (skillCount === 0) {
      discoverAndSyncSkills(this.db);
    }
  }

  public getOverview() {
    // Reconciled ASTRA vs Legacy counts (never conflates 31 discovered ASTRA milestones with 52 total rows)
    const astraCounts = this.db.prepare(`
      SELECT
        COUNT(*) as astraTotalTasks,
        SUM(CASE WHEN m.task_id IS NOT NULL THEN 1 ELSE 0 END) as discoveredMilestones,
        SUM(CASE WHEN t.state = 'COMPLETED' THEN 1 ELSE 0 END) as astraCompleted,
        SUM(CASE WHEN t.state = 'VERIFIED' THEN 1 ELSE 0 END) as astraVerified,
        SUM(CASE WHEN t.state IN ('ASSIGNED', 'IN_PROGRESS', 'TESTING', 'INTEGRATED') THEN 1 ELSE 0 END) as astraInProgress,
        SUM(CASE WHEN t.state = 'REVIEWING' THEN 1 ELSE 0 END) as astraAwaitingReview,
        SUM(CASE WHEN t.state = 'PENDING' THEN 1 ELSE 0 END) as astraPending,
        SUM(CASE WHEN t.state = 'READY' THEN 1 ELSE 0 END) as astraReady,
        SUM(CASE WHEN t.state = 'BLOCKED' THEN 1 ELSE 0 END) as astraBlocked,
        SUM(CASE WHEN t.state = 'FAILED' THEN 1 ELSE 0 END) as astraFailed,
        SUM(CASE WHEN t.retry_count > 0 AND t.state NOT IN ('COMPLETED', 'FAILED') THEN 1 ELSE 0 END) as activeCorrectionCycles
      FROM tasks t
      LEFT JOIN task_metadata m ON t.id = m.task_id
      WHERE t.batch_id LIKE 'ASTRA-%'
    `).get() as any;

    const legacyCounts = this.db.prepare(`
      SELECT
        COUNT(*) as legacyTotalTasks,
        SUM(CASE WHEN state = 'COMPLETED' THEN 1 ELSE 0 END) as legacyCompleted
      FROM tasks
      WHERE batch_id NOT LIKE 'ASTRA-%'
    `).get() as any;

    // Mutually exclusive execution classification: Origin vs Outcome
    const execRows = this.db.prepare('SELECT executor_type, status, output_json FROM agent_executions').all() as any[];
    const executionOrigin = { realSubagent: 0, simulated: 0, cliOrInterrupted: 0 };
    const executionOutcome = { succeeded: 0, failed: 0, running: 0 };

    for (const row of execRows) {
      const out = safeJsonParse<any>(row.output_json, {});
      if (row.executor_type === 'role-isolated') {
        executionOrigin.simulated += 1;
      } else if (row.executor_type === 'subagent' && out.agentConversationId) {
        executionOrigin.realSubagent += 1;
      } else {
        executionOrigin.cliOrInterrupted += 1;
      }

      if (row.status === 'SUCCEEDED') executionOutcome.succeeded += 1;
      else if (row.status === 'FAILED') executionOutcome.failed += 1;
      else if (row.status === 'RUNNING') executionOutcome.running += 1;
    }

    const totalExecutions = execRows.length;
    const control = this.conductor.getControlState();
    const workflow = this.db.prepare('SELECT * FROM workflow_settings WHERE id = 1').get() as any;
    const astraTotal = astraCounts.astraTotalTasks || 0;
    const astraCompleted = astraCounts.astraCompleted || 0;
    const astraVerified = astraCounts.astraVerified || 0;
    const astraProgressPct = astraTotal > 0 ? Math.round(((astraCompleted + astraVerified * 0.5) / astraTotal) * 100) : 0;

    return {
      // Reconciled ASTRA metrics
      astraTotalTasks: astraTotal,
      discoveredMilestones: astraCounts.discoveredMilestones || 0,
      astraReleaseGates: astraTotal - (astraCounts.discoveredMilestones || 0),
      completedMilestones: astraCompleted,
      verifiedMilestones: astraVerified,
      inProgressTasks: astraCounts.astraInProgress || 0,
      awaitingReviewTasks: astraCounts.astraAwaitingReview || 0,
      pendingTasks: astraCounts.astraPending || 0,
      readyTasks: astraCounts.astraReady || 0,
      blockedTasks: astraCounts.astraBlocked || 0,
      failedTasks: astraCounts.astraFailed || 0,
      activeCorrectionCycles: astraCounts.activeCorrectionCycles || 0,
      progressPct: astraProgressPct,
      // Legacy reconciliation
      legacyTotalTasks: legacyCounts.legacyTotalTasks || 0,
      legacyCompletedTasks: legacyCounts.legacyCompleted || 0,
      allDatabaseTasks: astraTotal + (legacyCounts.legacyTotalTasks || 0),
      // Mutually exclusive execution breakdowns
      totalExecutions,
      activeAgents: executionOutcome.running,
      failedExecutions: executionOutcome.failed,
      executionOrigin,
      executionOutcome,
      control,
      workflow,
      nextEligibleTaskId: this.conductor.selectNextEligibleTask()?.id || null,
      dataSources: {
        milestones: 'tasks JOIN task_metadata WHERE batch_id LIKE "ASTRA-%"',
        legacyTasks: 'tasks WHERE batch_id NOT LIKE "ASTRA-%"',
        executions: 'agent_executions (mutually exclusive origin & outcome)',
        qaReports: 'test_reports',
        reviews: 'review_findings',
        integrations: 'integration_history',
        blockers: 'blockers_decisions',
      },
    };
  }

  public getActivityFeed(limit = 80) {
    const events: any[] = [];

    const execs = this.db.prepare(`
      SELECT e.id, e.task_id, e.attempt_no, e.role_id, e.executor_type, e.stage, e.status,
             e.started_at, e.finished_at, e.output_json, t.title as task_title
      FROM agent_executions e
      LEFT JOIN tasks t ON e.task_id = t.id
      ORDER BY e.id DESC LIMIT ?
    `).all(limit) as any[];

    for (const e of execs) {
      const out = safeJsonParse<any>(e.output_json, {});
      const origin = e.executor_type === 'role-isolated'
        ? 'SIMULATED'
        : (e.executor_type === 'subagent' && out.agentConversationId) ? 'REAL_SUBAGENT' : 'CLI_OR_INTERRUPTED';

      events.push({
        eventId: `exec-start-${e.id}`,
        timestamp: e.started_at,
        kind: 'EXECUTION_STARTED',
        taskId: e.task_id,
        taskTitle: e.task_title,
        roleId: e.role_id,
        stage: e.stage,
        origin,
        executionId: e.id,
        conversationId: out.agentConversationId || null,
        summary: `${e.role_id} started ${e.stage} (Attempt ${e.attempt_no})`,
        status: e.status,
      });
      if (e.finished_at) {
        events.push({
          eventId: `exec-end-${e.id}`,
          timestamp: e.finished_at,
          kind: e.status === 'SUCCEEDED' ? 'EXECUTION_COMPLETED' : 'EXECUTION_FAILED',
          taskId: e.task_id,
          taskTitle: e.task_title,
          roleId: e.role_id,
          stage: e.stage,
          origin,
          executionId: e.id,
          conversationId: out.agentConversationId || null,
          filesChanged: out.filesChanged || [],
          summary: out.workPerformed || out.error || out.note || `${e.role_id} ${e.status} ${e.stage}`,
          status: e.status,
        });
      }
    }

    const tests = this.db.prepare(`
      SELECT r.id, r.task_id, r.attempt_no, r.qa_role, r.passed, r.total_cases, r.failed_cases, r.output_summary, r.created_at, t.title as task_title
      FROM test_reports r LEFT JOIN tasks t ON r.task_id = t.id ORDER BY r.id DESC LIMIT ?
    `).all(limit) as any[];
    for (const r of tests) {
      events.push({
        eventId: `test-${r.id}`,
        timestamp: r.created_at,
        kind: r.passed ? 'QA_PASSED' : 'TEST_FAILURE',
        taskId: r.task_id,
        taskTitle: r.task_title,
        roleId: r.qa_role,
        summary: `${r.passed ? 'PASSED' : 'FAILED'} (${r.total_cases - r.failed_cases}/${r.total_cases}): ${r.output_summary}`,
        status: r.passed ? 'SUCCEEDED' : 'FAILED',
      });
    }

    const reviews = this.db.prepare(`
      SELECT f.id, f.task_id, f.attempt_no, f.reviewer_role, f.gate_type, f.verdict, f.findings_json, f.created_at, t.title as task_title
      FROM review_findings f LEFT JOIN tasks t ON f.task_id = t.id ORDER BY f.id DESC LIMIT ?
    `).all(limit) as any[];
    for (const f of reviews) {
      const findings = safeJsonParse<unknown>(f.findings_json, []);
      const findingsText = Array.isArray(findings) ? findings.join('; ') : String(findings);
      events.push({
        eventId: `review-${f.id}`,
        timestamp: f.created_at,
        kind: f.gate_type === 'SECURITY' ? 'SECURITY_REVIEW' : 'CODE_REVIEW',
        taskId: f.task_id,
        taskTitle: f.task_title,
        roleId: f.reviewer_role,
        summary: `${f.gate_type} review ${f.verdict}: ${findingsText}`,
        status: f.verdict === 'APPROVED' ? 'SUCCEEDED' : 'FAILED',
      });
    }

    const integrations = this.db.prepare(`
      SELECT i.id, i.task_id, i.patch_path, i.files_changed_json, i.integrated_by, i.status, i.created_at, t.title as task_title
      FROM integration_history i LEFT JOIN tasks t ON i.task_id = t.id ORDER BY i.id DESC LIMIT ?
    `).all(limit) as any[];
    for (const i of integrations) {
      events.push({
        eventId: `int-${i.id}`,
        timestamp: i.created_at,
        kind: 'INTEGRATION',
        taskId: i.task_id,
        taskTitle: i.task_title,
        roleId: i.integrated_by,
        filesChanged: safeJsonParse<string[]>(i.files_changed_json, []),
        summary: `Patch ${i.status}: ${path.basename(i.patch_path || '')}`,
        status: i.status === 'APPLIED' ? 'SUCCEEDED' : 'FAILED',
      });
    }

    const govs = this.db.prepare(`
      SELECT g.id, g.task_id, g.event_type, g.actor, g.payload_json, g.timestamp, t.title as task_title
      FROM governance_events g LEFT JOIN tasks t ON g.task_id = t.id ORDER BY g.id DESC LIMIT ?
    `).all(limit) as any[];
    for (const g of govs) {
      const payload = safeJsonParse<any>(g.payload_json, {});
      events.push({
        eventId: `gov-${g.id}`,
        timestamp: g.timestamp,
        kind: g.event_type,
        taskId: g.task_id,
        taskTitle: g.task_title,
        roleId: g.actor,
        summary: payload.reason || (payload.mode ? `Control mode -> ${payload.mode}` : g.event_type),
        status: g.event_type === 'ESCALATED_FAILURE' ? 'FAILED' : 'INFO',
      });
    }

    const blockers = this.db.prepare(`
      SELECT b.id, b.task_id, b.decision_id, b.question, b.status, b.created_at, t.title as task_title
      FROM blockers_decisions b LEFT JOIN tasks t ON b.task_id = t.id ORDER BY b.id DESC LIMIT ?
    `).all(limit) as any[];
    for (const b of blockers) {
      events.push({
        eventId: `blocker-${b.id}`,
        timestamp: b.created_at,
        kind: 'BLOCKER',
        taskId: b.task_id,
        taskTitle: b.task_title,
        roleId: 'engineering_manager',
        summary: `${b.decision_id} (${b.status}): ${b.question}`,
        status: b.status === 'OPEN' ? 'BLOCKED' : 'SUCCEEDED',
      });
    }

    events.sort((a, b) => b.timestamp - a.timestamp);
    return events.slice(0, limit);
  }

  public getProjectsAndPlans() {
    const planDocs = this.db.prepare('SELECT * FROM plan_documents ORDER BY file_path ASC').all() as any[];
    const batches = this.db.prepare(`
      SELECT b.id, b.phase_id, b.title, b.operating_mode, b.lifecycle_state,
             COUNT(t.id) as taskCount,
             SUM(CASE WHEN t.state = 'COMPLETED' THEN 1 ELSE 0 END) as completedCount,
             SUM(CASE WHEN t.state = 'BLOCKED' THEN 1 ELSE 0 END) as blockedCount
      FROM batches b
      LEFT JOIN tasks t ON b.id = t.batch_id
      GROUP BY b.id
      ORDER BY b.id ASC
    `).all();

    const repos = [
      { id: 'websocket-mobile', name: 'WebSocket-Mobile (Mobile + Orchestrator)', path: '/home/shahid/projects/WebSocket-Mobile' },
      { id: 'websocket-backend', name: 'WebSocket (Backend + Web Client)', path: '/home/shahid/projects/WebSocket' },
    ];

    return { repos, planDocuments: planDocs, batches };
  }

  public getTeamRoster() {
    const execs = this.db.prepare('SELECT * FROM agent_executions ORDER BY id DESC').all() as any[];
    const cfgRows = this.db.prepare('SELECT * FROM role_configs').all() as any[];
    const cfgMap = new Map(cfgRows.map((c) => [c.role_id, c]));

    return Object.values(ROLE_REGISTRY).map((role) => {
      const roleExecs = execs.filter((e) => e.role_id === role.id);
      const running = roleExecs.find((e) => e.status === 'RUNNING');
      const cfg = cfgMap.get(role.id);

      let realSubagent = 0;
      let simulated = 0;
      let cliOrInterrupted = 0;
      let succeeded = 0;
      let failed = 0;

      for (const e of roleExecs) {
        const out = safeJsonParse<any>(e.output_json, {});
        if (e.executor_type === 'role-isolated') simulated += 1;
        else if (e.executor_type === 'subagent' && out.agentConversationId) realSubagent += 1;
        else cliOrInterrupted += 1;

        if (e.status === 'SUCCEEDED') succeeded += 1;
        else if (e.status === 'FAILED') failed += 1;
      }

      const recentDeliverables = roleExecs.slice(0, 5).map((e) => {
        const out = safeJsonParse<any>(e.output_json, {});
        const origin = e.executor_type === 'role-isolated'
          ? 'SIMULATED'
          : (e.executor_type === 'subagent' && out.agentConversationId) ? 'REAL_SUBAGENT' : 'CLI_OR_INTERRUPTED';
        return {
          executionId: e.id,
          taskId: e.task_id,
          stage: e.stage,
          status: e.status,
          origin,
          conversationId: out.agentConversationId || null,
          summary: out.workPerformed || out.error || out.note || null,
          filesChanged: out.filesChanged || [],
          finishedAt: e.finished_at,
        };
      });

      return {
        id: role.id,
        title: role.title,
        enabled: cfg ? cfg.enabled === 1 : true,
        customInstructions: cfg?.custom_instructions || '',
        assignedSkills: cfg ? safeJsonParse<string[]>(cfg.assigned_skills_json, []) : [],
        defaultInstructions: role.instructions,
        responsibilities: role.responsibilities,
        tools: role.requiredTools,
        permissions: role.permissions,
        currentAssignment: running ? { taskId: running.task_id, stage: running.stage, executionId: running.id } : null,
        currentStatus: cfg && cfg.enabled === 0 ? 'DISABLED' : running ? 'WORKING' : roleExecs.length > 0 ? 'IDLE' : 'STANDBY',
        stats: {
          total: roleExecs.length,
          succeeded,
          failed,
          realSubagent,
          simulated,
          cliOrInterrupted,
        },
        recentDeliverables,
      };
    });
  }

  public getSkills() {
    const skills = this.db.prepare('SELECT * FROM skills_registry ORDER BY source_type ASC, name ASC').all() as any[];
    const execs = this.db.prepare('SELECT id, task_id, role_id, input_json FROM agent_executions').all() as any[];
    const usageCount = new Map<string, number>();
    for (const e of execs) {
      const inp = safeJsonParse<any>(e.input_json, {});
      for (const sid of (inp.assignedSkills || [])) {
        usageCount.set(sid, (usageCount.get(sid) || 0) + 1);
      }
    }
    return skills.map((s) => ({
      ...s,
      enabled: s.enabled === 1,
      usedInExecutions: usageCount.get(s.skill_id) || 0,
    }));
  }

  public getMilestones(scope: 'astra' | 'legacy' | 'all' = 'all') {
    let where = '';
    if (scope === 'astra') where = "WHERE t.batch_id LIKE 'ASTRA-%'";
    else if (scope === 'legacy') where = "WHERE t.batch_id NOT LIKE 'ASTRA-%'";

    const rows = this.db.prepare(`
      SELECT t.*, m.milestone_id, m.source_doc, m.source_section, m.repo_root, m.lifecycle_stage,
             m.priority, m.risk_level, m.requires_design_review, m.requires_security_review,
             CASE WHEN t.batch_id LIKE 'ASTRA-%' THEN 'ASTRA' ELSE 'LEGACY' END as scope_type
      FROM tasks t
      LEFT JOIN task_metadata m ON t.id = m.task_id
      ${where}
      ORDER BY CASE WHEN t.batch_id LIKE 'ASTRA-%' THEN 0 ELSE 1 END, COALESCE(m.priority, 50) DESC, t.created_at ASC
    `).all() as any[];

    return rows.map((r) => ({
      ...r,
      isDiscoveredMilestone: Boolean(r.milestone_id),
      gates: this.runner.evaluateGates(r.id),
    }));
  }

  public getMilestoneWorkspace(taskId: string) {
    const task = this.db.prepare(`
      SELECT t.*, m.milestone_id, m.source_doc, m.source_section, m.repo_root, m.lifecycle_stage,
             m.priority, m.risk_level, m.acceptance_criteria_json, m.target_files_json,
             m.requires_design_review, m.requires_security_review
      FROM tasks t
      LEFT JOIN task_metadata m ON t.id = m.task_id
      WHERE t.id = ?
    `).get(taskId) as any;

    if (!task) return null;

    const dependencies = this.db.prepare(`
      SELECT d.depends_on_task_id as id, t.title, t.state
      FROM task_dependencies d
      LEFT JOIN tasks t ON d.depends_on_task_id = t.id
      WHERE d.task_id = ?
    `).all(taskId);

    const executions = (this.db.prepare('SELECT * FROM agent_executions WHERE task_id = ? ORDER BY id ASC').all(taskId) as any[]).map((e) => {
      const inp = safeJsonParse<any>(e.input_json, {});
      const out = safeJsonParse<any>(e.output_json, {});
      const origin = e.executor_type === 'role-isolated'
        ? 'SIMULATED'
        : (e.executor_type === 'subagent' && out.agentConversationId) ? 'REAL_SUBAGENT' : 'CLI_OR_INTERRUPTED';
      return {
        id: e.id,
        attemptNo: e.attempt_no,
        roleId: e.role_id,
        executorType: e.executor_type,
        origin,
        stage: e.stage,
        status: e.status,
        startedAt: e.started_at,
        finishedAt: e.finished_at,
        conversationId: out.agentConversationId || null,
        workPerformed: out.workPerformed || out.error || out.note || null,
        filesChanged: out.filesChanged || [],
        assignedSkills: inp.assignedSkills || [],
      };
    });

    const testReports = this.db.prepare('SELECT * FROM test_reports WHERE task_id = ? ORDER BY id DESC').all(taskId);
    const reviewFindings = (this.db.prepare('SELECT * FROM review_findings WHERE task_id = ? ORDER BY id DESC').all(taskId) as any[]).map((r) => ({
      ...r,
      findings: safeJsonParse<unknown>(r.findings_json, []),
    }));
    const integrations = (this.db.prepare('SELECT * FROM integration_history WHERE task_id = ? ORDER BY id DESC').all(taskId) as any[]).map((i) => ({
      ...i,
      filesChanged: safeJsonParse<string[]>(i.files_changed_json, []),
    }));
    const blockers = this.db.prepare('SELECT * FROM blockers_decisions WHERE task_id = ? ORDER BY id DESC').all(taskId);

    let patchContent: string | null = null;
    const candidatePatch = task.patch_path && fs.existsSync(task.patch_path)
      ? task.patch_path
      : path.resolve(process.cwd(), `.orchestrator/patches/${taskId.toLowerCase().replace(/[^a-z0-9_-]/g, '-')}.patch`);
    if (fs.existsSync(candidatePatch)) {
      patchContent = redactSecrets(fs.readFileSync(candidatePatch, 'utf8').slice(0, 50000));
    }

    return {
      task: {
        ...task,
        acceptanceCriteria: safeJsonParse<string[]>(task.acceptance_criteria_json, [task.description]),
        targetFiles: safeJsonParse<string[]>(task.target_files_json, []),
      },
      dependencies,
      executions,
      testReports,
      reviewFindings,
      integrations,
      blockers,
      gates: this.runner.evaluateGates(taskId),
      patchContent,
    };
  }

  public getExecutionInspector(executionId: number) {
    const row = this.db.prepare('SELECT * FROM agent_executions WHERE id = ?').get(executionId) as any;
    if (!row) return null;
    const input = safeJsonParse<any>(row.input_json, {});
    const output = safeJsonParse<any>(row.output_json, {});
    const role = ROLE_REGISTRY[row.role_id as RoleId];
    const origin = row.executor_type === 'role-isolated'
      ? 'SIMULATED'
      : (row.executor_type === 'subagent' && output.agentConversationId) ? 'REAL_SUBAGENT' : 'CLI_OR_INTERRUPTED';

    return {
      id: row.id,
      taskId: row.task_id,
      attemptNo: row.attempt_no,
      roleId: row.role_id,
      roleTitle: role?.title || row.role_id,
      executorType: row.executor_type,
      origin,
      isRealSubagent: origin === 'REAL_SUBAGENT',
      stage: row.stage,
      status: row.status,
      startedAt: row.started_at,
      finishedAt: row.finished_at,
      conversationId: output.agentConversationId || null,
      instructions: input.roleInstructions || role?.instructions || '',
      tools: role?.requiredTools || [],
      assignedSkills: input.assignedSkills || [],
      acceptanceCriteria: input.acceptanceCriteria || [],
      filesChanged: output.filesChanged || [],
      output,
      testResults: output.testResults || null,
      outstandingIssues: output.outstandingIssues || [],
      evidenceRefs: output.evidenceRefs || [],
    };
  }

  public getEngineeringHealth() {
    const execs = this.db.prepare(`
      SELECT e.id, e.task_id, e.attempt_no, e.role_id, e.executor_type, e.stage, e.status, e.started_at, e.finished_at, e.output_json
      FROM agent_executions e
      JOIN tasks t ON e.task_id = t.id
      WHERE t.batch_id LIKE 'ASTRA-%'
    `).all() as any[];

    let realSubagent = 0;
    let simulated = 0;
    let cliOrInterrupted = 0;
    let totalDurationMs = 0;
    let durationCount = 0;
    const activeRoles = new Set<string>();

    for (const e of execs) {
      const out = safeJsonParse<any>(e.output_json, {});
      if (e.executor_type === 'role-isolated') simulated += 1;
      else if (e.executor_type === 'subagent' && out.agentConversationId) realSubagent += 1;
      else cliOrInterrupted += 1;

      if (e.status === 'RUNNING') activeRoles.add(e.role_id);
      if (e.started_at && e.finished_at && e.finished_at >= e.started_at) {
        totalDurationMs += (e.finished_at - e.started_at);
        durationCount += 1;
      }
    }

    const totalRegisteredRoles = Object.keys(ROLE_REGISTRY).length;
    const disabledRoleCount = (this.db.prepare('SELECT COUNT(*) as cnt FROM role_configs WHERE enabled = 0').get() as { cnt: number }).cnt;
    const enabledRolesCount = Math.max(0, totalRegisteredRoles - disabledRoleCount);
    const activeRolesCount = activeRoles.size;
    const utilizationPct = enabledRolesCount > 0 ? Math.round((activeRolesCount / enabledRolesCount) * 100) : 0;

    const completedAstra = this.db.prepare("SELECT id, retry_count FROM tasks WHERE batch_id LIKE 'ASTRA-%' AND state = 'COMPLETED'").all() as { id: string; retry_count: number }[];
    const firstAttemptCompleted = completedAstra.filter((t) => t.retry_count === 0).length;
    const firstAttemptSuccessRate = completedAstra.length > 0 ? Math.round((firstAttemptCompleted / completedAstra.length) * 100) : 0;
    const correctionCycles = (this.db.prepare(`
      SELECT COUNT(*) as cnt FROM governance_events g
      JOIN tasks t ON g.task_id = t.id
      WHERE g.event_type = 'CORRECTION_CYCLE' AND t.batch_id LIKE 'ASTRA-%'
    `).get() as { cnt: number }).cnt;
    const qaFailures = (this.db.prepare(`
      SELECT COUNT(*) as cnt FROM test_reports r
      JOIN tasks t ON r.task_id = t.id
      WHERE r.passed = 0 AND t.batch_id LIKE 'ASTRA-%'
    `).get() as { cnt: number }).cnt;
    const regressionFailures = (this.db.prepare(`
      SELECT COUNT(*) as cnt FROM test_reports r
      JOIN tasks t ON r.task_id = t.id
      JOIN integration_history i ON r.task_id = i.task_id AND i.status = 'APPLIED'
      WHERE r.passed = 0 AND r.created_at >= i.created_at AND t.batch_id LIKE 'ASTRA-%'
    `).get() as { cnt: number }).cnt;
    const blockedCount = (this.db.prepare("SELECT COUNT(*) as cnt FROM tasks WHERE batch_id LIKE 'ASTRA-%' AND state = 'BLOCKED'").get() as { cnt: number }).cnt;

    return {
      scope: 'ASTRA-%',
      firstAttemptSuccessRate,
      firstAttemptCompleted,
      completedAstraCount: completedAstra.length,
      correctionCycles,
      qaFailures,
      regressionFailures,
      avgExecutionDurationMs: durationCount > 0 ? Math.round(totalDurationMs / durationCount) : 0,
      blockedCount,
      agentUtilization: {
        activeRolesCount,
        enabledRolesCount,
        utilizationPct,
        definition: 'activeRolesCount / enabledRolesCount (ASTRA-scoped RUNNING executions)',
      },
      executionOrigin: { realSubagent, simulated, cliOrInterrupted, total: execs.length },
    };
  }

  public getApprovalInbox() {
    const blockers = this.db.prepare(`
      SELECT b.*, t.title as task_title, t.batch_id
      FROM blockers_decisions b
      LEFT JOIN tasks t ON b.task_id = t.id
      WHERE b.status = 'OPEN'
      ORDER BY b.created_at DESC
    `).all();
    const unreviewedSkills = this.db.prepare("SELECT skill_id, name, source_type, source_path FROM skills_registry WHERE security_status = 'UNREVIEWED'").all();
    const failedTasks = this.db.prepare("SELECT id, title, batch_id, retry_count, max_retries FROM tasks WHERE state = 'FAILED'").all();
    return {
      humanApprovals: {
        blockers,
        unreviewedSkills,
      },
      operationalRetries: {
        failedTasks,
      },
      blockers,
      unreviewedSkills,
    };
  }

  public getRoadmapGraph() {
    const nodes = this.db.prepare(`
      SELECT t.id, t.batch_id, t.title, t.state, m.lifecycle_stage, m.priority, m.risk_level
      FROM tasks t
      LEFT JOIN task_metadata m ON t.id = m.task_id
      WHERE t.batch_id LIKE 'ASTRA-%'
      ORDER BY t.batch_id ASC, COALESCE(m.priority, 50) DESC, t.created_at ASC
    `).all();
    const edges = this.db.prepare(`
      SELECT d.task_id as target, d.depends_on_task_id as source
      FROM task_dependencies d
      JOIN tasks t ON d.task_id = t.id
      WHERE t.batch_id LIKE 'ASTRA-%'
    `).all();
    return { nodes, edges };
  }

  public searchAll(query: string) {
    const q = query.trim().toLowerCase();
    if (!q) return { milestones: [], roles: [], executions: [], blockers: [], decisions: [] };
    const like = `%${q}%`;

    const milestones = this.db.prepare(
      'SELECT id, batch_id, title, state FROM tasks WHERE LOWER(id) LIKE ? OR LOWER(title) LIKE ? OR LOWER(description) LIKE ? LIMIT 20'
    ).all(like, like, like);
    const roles = Object.values(ROLE_REGISTRY)
      .filter((r) => `${r.id} ${r.title} ${r.instructions}`.toLowerCase().includes(q))
      .map((r) => ({ id: r.id, title: r.title }));
    const executions = this.db.prepare(`
      SELECT id, task_id, role_id, stage, status, json_extract(output_json, '$.agentConversationId') as conversationId
      FROM agent_executions
      WHERE LOWER(task_id) LIKE ? OR LOWER(role_id) LIKE ? OR LOWER(output_json) LIKE ?
      ORDER BY id DESC LIMIT 20
    `).all(like, like, like);
    const blockers = this.db.prepare(
      'SELECT id, task_id, decision_id, question, status FROM blockers_decisions WHERE LOWER(task_id) LIKE ? OR LOWER(decision_id) LIKE ? OR LOWER(question) LIKE ? LIMIT 20'
    ).all(like, like, like);
    const decisions = this.db.prepare(
      "SELECT id, task_id, decision_type, summary, reason, created_at FROM orchestrator_decisions WHERE LOWER(COALESCE(task_id, '')) LIKE ? OR LOWER(summary) LIKE ? OR LOWER(reason) LIKE ? ORDER BY id DESC LIMIT 20"
    ).all(like, like, like);

    return { milestones, roles, executions, blockers, decisions };
  }

  private computeFingerprint(): string {
    const row = this.db.prepare(`
      SELECT
        (SELECT COALESCE(MAX(id), 0) FROM agent_executions) as eMax,
        (SELECT COALESCE(MAX(finished_at), 0) FROM agent_executions) as eFin,
        (SELECT COALESCE(MAX(id), 0) FROM test_reports) as tMax,
        (SELECT COALESCE(MAX(id), 0) FROM review_findings) as rMax,
        (SELECT COALESCE(MAX(id), 0) FROM integration_history) as iMax,
        (SELECT COALESCE(MAX(id), 0) FROM governance_events) as gMax,
        (SELECT COALESCE(MAX(updated_at), 0) FROM tasks) as taskUpd,
        (SELECT updated_at FROM orchestrator_control WHERE id = 1) as ctrlUpd,
        (SELECT updated_at FROM workflow_settings WHERE id = 1) as wfUpd,
        (SELECT COALESCE(MAX(last_heartbeat_at), 0) FROM supervisor_heartbeats) as supUpd
    `).get() as any;
    return JSON.stringify(row);
  }

  public broadcastUpdate(eventType = 'state_update'): void {
    const payload = redactSecrets(JSON.stringify({
      type: eventType,
      timestamp: Date.now(),
      overview: this.getOverview(),
      supervisorHealth: this.conductor.getSupervisorHealth(),
      activity: this.getActivityFeed(40),
    }));
    const frame = `event: ${eventType}\ndata: ${payload}\n\n`;
    for (const client of this.sseClients) {
      try {
        client.write(frame);
      } catch {
        this.sseClients.delete(client);
      }
    }
  }

  public async handleRequest(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
    const url = new URL(req.url || '/', 'http://127.0.0.1');
    const pathname = url.pathname;
    const method = req.method || 'GET';

    if (method !== 'GET' && !isLocalOrigin(req)) {
      return sendJson(res, 403, { error: 'CROSS_ORIGIN_FORBIDDEN: Write endpoints accept localhost requests only' });
    }

    try {
      if (method === 'GET' && pathname === '/api/events') {
        res.writeHead(200, {
          'Content-Type': 'text/event-stream',
          'Cache-Control': 'no-cache',
          Connection: 'keep-alive',
        });
        this.sseClients.add(res);
        res.write(`event: connected\ndata: ${JSON.stringify({ timestamp: Date.now() })}\n\n`);
        req.on('close', () => { this.sseClients.delete(res); });
        return;
      }

      if (method === 'GET' && pathname === '/api/overview') return sendJson(res, 200, this.getOverview());
      if (method === 'GET' && pathname === '/api/recommendations') return sendJson(res, 200, this.conductor.getPriorityEvaluation());
      if (method === 'GET' && pathname === '/api/queue') return sendJson(res, 200, { queue: this.conductor.getQueueStatus() });
      if (method === 'GET' && pathname === '/api/dispatches/pending') return sendJson(res, 200, { pending: this.conductor.getPendingDispatches() });
      if (method === 'GET' && pathname === '/api/dispatches/active') {
        return sendJson(res, 200, {
          active: this.conductor.getActiveDispatches(),
          quarantined: this.conductor.getQuarantinedExecutions(),
        });
      }
      if (method === 'GET' && pathname === '/api/supervisor/health') {
        const staleMs = url.searchParams.get('staleMs');
        const threshold = staleMs ? Math.max(1000, Number(staleMs)) : 45000;
        return sendJson(res, 200, this.conductor.getSupervisorHealth(threshold));
      }
      if (method === 'GET' && pathname === '/api/decisions') {
        const limit = Math.min(200, Math.max(1, Number(url.searchParams.get('limit') || '50')));
        const decisions = this.db.prepare('SELECT * FROM orchestrator_decisions ORDER BY id DESC LIMIT ?').all(limit);
        return sendJson(res, 200, { decisions });
      }
      if (method === 'GET' && pathname === '/api/approvals') return sendJson(res, 200, this.getApprovalInbox());
      if (method === 'GET' && pathname === '/api/health-metrics') return sendJson(res, 200, this.getEngineeringHealth());
      if (method === 'GET' && pathname === '/api/roadmap/graph') return sendJson(res, 200, this.getRoadmapGraph());
      if (method === 'GET' && pathname === '/api/search') {
        const q = url.searchParams.get('q') || '';
        return sendJson(res, 200, this.searchAll(q));
      }
      if (method === 'GET' && pathname === '/api/projects') return sendJson(res, 200, this.getProjectsAndPlans());
      if (method === 'GET' && pathname === '/api/activity') {
        const limit = Math.min(200, Math.max(1, Number(url.searchParams.get('limit') || '80')));
        return sendJson(res, 200, { events: this.getActivityFeed(limit) });
      }
      if (method === 'GET' && pathname === '/api/team') return sendJson(res, 200, { roles: this.getTeamRoster() });
      if (method === 'GET' && pathname === '/api/skills') return sendJson(res, 200, { skills: this.getSkills() });
      if (method === 'GET' && pathname === '/api/workflow') {
        const workflow = this.db.prepare('SELECT * FROM workflow_settings WHERE id = 1').get();
        return sendJson(res, 200, { workflow });
      }
      if (method === 'GET' && pathname === '/api/views') {
        const views = this.db.prepare('SELECT * FROM dashboard_views ORDER BY created_at DESC').all() as any[];
        return sendJson(res, 200, { views: views.map((v) => ({ ...v, config: safeJsonParse(v.config_json, {}) })) });
      }
      if (method === 'GET' && pathname === '/api/reports/audit') {
        const reports = this.db.prepare("SELECT * FROM governance_events WHERE event_type = 'PHASE4_ACCURACY_REPORT' ORDER BY id DESC LIMIT 5").all() as any[];
        return sendJson(res, 200, { reports: reports.map((r) => ({ ...r, payload: safeJsonParse(r.payload_json, {}) })) });
      }
      if (method === 'GET' && pathname === '/api/milestones') {
        const scope = (url.searchParams.get('scope') || 'all') as 'astra' | 'legacy' | 'all';
        return sendJson(res, 200, { milestones: this.getMilestones(scope) });
      }
      if (method === 'GET' && pathname.startsWith('/api/milestones/')) {
        const id = decodeURIComponent(pathname.replace('/api/milestones/', ''));
        const ws = this.getMilestoneWorkspace(id);
        if (!ws) return sendJson(res, 404, { error: `Milestone not found: ${id}` });
        return sendJson(res, 200, ws);
      }
      if (method === 'GET' && pathname === '/api/executions') {
        const limit = Math.min(200, Math.max(1, Number(url.searchParams.get('limit') || '100')));
        const rows = this.db.prepare(`
          SELECT e.id, e.task_id, e.attempt_no, e.role_id, e.executor_type, e.stage, e.status,
                 e.started_at, e.finished_at, e.input_json, e.output_json, t.title as task_title, t.batch_id
          FROM agent_executions e
          LEFT JOIN tasks t ON e.task_id = t.id
          ORDER BY e.id DESC LIMIT ?
        `).all(limit) as any[];
        const executions = rows.map((e) => {
          const inp = safeJsonParse<any>(e.input_json, {});
          const out = safeJsonParse<any>(e.output_json, {});
          const origin = e.executor_type === 'role-isolated'
            ? 'SIMULATED'
            : (e.executor_type === 'subagent' && out.agentConversationId) ? 'REAL_SUBAGENT' : 'CLI_OR_INTERRUPTED';
          return {
            id: e.id,
            taskId: e.task_id,
            taskTitle: e.task_title,
            batchId: e.batch_id,
            attemptNo: e.attempt_no,
            roleId: e.role_id,
            origin,
            stage: e.stage,
            status: e.status,
            startedAt: e.started_at,
            finishedAt: e.finished_at,
            durationMs: (e.started_at && e.finished_at && e.finished_at >= e.started_at) ? (e.finished_at - e.started_at) : null,
            conversationId: out.agentConversationId || null,
            workPerformed: out.workPerformed || out.error || out.note || null,
            filesChanged: out.filesChanged || [],
            assignedSkills: inp.assignedSkills || [],
          };
        });
        return sendJson(res, 200, { executions });
      }
      if (method === 'GET' && pathname.startsWith('/api/executions/')) {
        const id = Number(pathname.replace('/api/executions/', ''));
        const exec = this.getExecutionInspector(id);
        if (!exec) return sendJson(res, 404, { error: `Execution not found: ${id}` });
        return sendJson(res, 200, exec);
      }

      // Role configuration
      if (method === 'POST' && pathname.startsWith('/api/team/') && pathname.endsWith('/config')) {
        const roleId = decodeURIComponent(pathname.slice('/api/team/'.length, -'/config'.length)) as RoleId;
        getRole(roleId);
        const body = JSON.parse(await readRequestBody(req));
        const enabled = typeof body.enabled === 'boolean' ? (body.enabled ? 1 : 0) : 1;
        const customInstructions = typeof body.customInstructions === 'string' ? body.customInstructions.slice(0, 2000) : '';
        const assignedSkills: string[] = Array.isArray(body.assignedSkills) ? body.assignedSkills : [];

        // Validate every assigned skill is APPROVED and enabled
        for (const sid of assignedSkills) {
          const sk = this.db.prepare('SELECT security_status, enabled FROM skills_registry WHERE skill_id = ?').get(sid) as any;
          if (!sk) return sendJson(res, 400, { error: `Unknown skill: ${sid}` });
          if (sk.security_status !== 'APPROVED' || sk.enabled !== 1) {
            return sendJson(res, 400, { error: `SKILL_NOT_APPROVED: ${sid} must be APPROVED and enabled before role assignment` });
          }
        }

        this.db.prepare(`
          INSERT INTO role_configs (role_id, enabled, custom_instructions, assigned_skills_json, updated_at, updated_by)
          VALUES (?, ?, ?, ?, ?, 'dashboard_operator')
          ON CONFLICT(role_id) DO UPDATE SET
            enabled = excluded.enabled,
            custom_instructions = excluded.custom_instructions,
            assigned_skills_json = excluded.assigned_skills_json,
            updated_at = excluded.updated_at,
            updated_by = excluded.updated_by
        `).run(roleId, enabled, customInstructions, JSON.stringify(assignedSkills), Date.now());

        this.runner.logGovernanceEvent('SYSTEM', null, 'ROLE_CONFIG_UPDATED', 'dashboard_operator', { roleId, enabled: enabled === 1, assignedSkills });
        this.broadcastUpdate('config_update');
        return sendJson(res, 200, { updated: true, roleId });
      }

      // Skills discovery, security review, and toggle
      if (method === 'POST' && pathname === '/api/skills/discover') {
        const found = discoverAndSyncSkills(this.db);
        this.runner.logGovernanceEvent('SYSTEM', null, 'SKILLS_DISCOVERED', 'dashboard_operator', { count: found.length });
        this.broadcastUpdate('config_update');
        return sendJson(res, 200, { discovered: found.length, skills: this.getSkills() });
      }
      if (method === 'POST' && pathname.startsWith('/api/skills/') && pathname.endsWith('/review')) {
        const skillId = decodeURIComponent(pathname.slice('/api/skills/'.length, -'/review'.length));
        const body = JSON.parse(await readRequestBody(req));
        if (!['APPROVED', 'REJECTED'].includes(body.securityStatus)) {
          return sendJson(res, 400, { error: 'securityStatus must be APPROVED or REJECTED' });
        }
        const existing = this.db.prepare('SELECT skill_id FROM skills_registry WHERE skill_id = ?').get(skillId);
        if (!existing) return sendJson(res, 404, { error: `Skill not found: ${skillId}` });
        this.db.prepare('UPDATE skills_registry SET security_status = ?, enabled = ?, reviewed_by = ?, reviewed_at = ? WHERE skill_id = ?')
          .run(body.securityStatus, body.securityStatus === 'APPROVED' ? 1 : 0, 'security_reviewer', Date.now(), skillId);
        this.runner.logGovernanceEvent('SYSTEM', null, 'SKILL_REVIEWED', 'security_reviewer', { skillId, securityStatus: body.securityStatus });
        this.broadcastUpdate('config_update');
        return sendJson(res, 200, { updated: true, skillId, securityStatus: body.securityStatus });
      }
      if (method === 'POST' && pathname.startsWith('/api/skills/') && pathname.endsWith('/toggle')) {
        const skillId = decodeURIComponent(pathname.slice('/api/skills/'.length, -'/toggle'.length));
        const body = JSON.parse(await readRequestBody(req));
        const sk = this.db.prepare('SELECT security_status FROM skills_registry WHERE skill_id = ?').get(skillId) as any;
        if (!sk) return sendJson(res, 404, { error: `Skill not found: ${skillId}` });
        if (body.enabled && sk.security_status !== 'APPROVED') {
          return sendJson(res, 400, { error: `SKILL_REVIEW_REQUIRED: ${skillId} cannot be enabled until security_status is APPROVED` });
        }
        this.db.prepare('UPDATE skills_registry SET enabled = ? WHERE skill_id = ?').run(body.enabled ? 1 : 0, skillId);
        this.runner.logGovernanceEvent('SYSTEM', null, 'SKILL_TOGGLED', 'dashboard_operator', { skillId, enabled: Boolean(body.enabled) });
        this.broadcastUpdate('config_update');
        return sendJson(res, 200, { updated: true, skillId, enabled: Boolean(body.enabled) });
      }

      // Workflow settings
      if (method === 'POST' && pathname === '/api/workflow') {
        const body = JSON.parse(await readRequestBody(req));
        if (!['SUPERVISED', 'AUTONOMOUS', 'STRICT_GATED'].includes(body.autonomy_mode)) {
          return sendJson(res, 400, { error: 'Invalid autonomy_mode' });
        }
        const maxRetries = Math.min(5, Math.max(0, Number(body.max_retries)));
        const timeoutMs = Math.min(600000, Math.max(10000, Number(body.default_timeout_ms)));
        const maxConcurrent = Math.min(4, Math.max(1, Number(body.max_concurrent_tasks)));
        if (Number.isNaN(maxRetries) || Number.isNaN(timeoutMs) || Number.isNaN(maxConcurrent)) {
          return sendJson(res, 400, { error: 'Numeric policy values required' });
        }

        // Preserve mandatory safety gates
        this.db.prepare(`
          UPDATE workflow_settings SET
            autonomy_mode = ?,
            max_retries = ?,
            default_timeout_ms = ?,
            max_concurrent_tasks = ?,
            updated_at = ?,
            updated_by = 'dashboard_operator'
          WHERE id = 1
        `).run(body.autonomy_mode, maxRetries, timeoutMs, maxConcurrent, Date.now());

        this.runner.logGovernanceEvent('SYSTEM', null, 'WORKFLOW_SETTINGS_UPDATED', 'dashboard_operator', {
          autonomy_mode: body.autonomy_mode,
          max_retries: maxRetries,
          default_timeout_ms: timeoutMs,
          max_concurrent_tasks: maxConcurrent,
        });
        this.broadcastUpdate('config_update');
        return sendJson(res, 200, { workflow: this.db.prepare('SELECT * FROM workflow_settings WHERE id = 1').get() });
      }

      // Saved dashboard views
      if (method === 'POST' && pathname === '/api/views') {
        const body = JSON.parse(await readRequestBody(req));
        if (!body.name || typeof body.name !== 'string') return sendJson(res, 400, { error: 'View name required' });
        const id = `view-${Date.now()}`;
        this.db.prepare('INSERT INTO dashboard_views (id, name, config_json, created_at) VALUES (?, ?, ?, ?)')
          .run(id, body.name.slice(0, 60), JSON.stringify(body.config || {}), Date.now());
        return sendJson(res, 200, { id, name: body.name });
      }
      if (method === 'DELETE' && pathname.startsWith('/api/views/')) {
        const id = decodeURIComponent(pathname.replace('/api/views/', ''));
        this.db.prepare('DELETE FROM dashboard_views WHERE id = ?').run(id);
        return sendJson(res, 200, { deleted: true });
      }

      // Orchestrator Control Endpoints
      if (method === 'POST' && pathname === '/api/recommendations/evaluate') {
        const evaluation = this.conductor.evaluateAndRecordPriority('dashboard_operator');
        this.broadcastUpdate('control_update');
        return sendJson(res, 200, evaluation);
      }
      if (method === 'POST' && pathname === '/api/control/start-recommended') {
        const body = safeJsonParse<any>(await readRequestBody(req), {});
        const result = this.conductor.startRecommended(body.expectedTaskId, 'dashboard_operator');
        this.broadcastUpdate('control_update');
        return sendJson(res, result.started ? 200 : 409, result);
      }
      if (method === 'POST' && pathname === '/api/control/start') {
        this.conductor.setControlMode('RUNNING', 'dashboard_operator');
        const body = safeJsonParse<any>(await readRequestBody(req), {});
        const directive = this.conductor.stepTask(body.taskId);
        this.broadcastUpdate('control_update');
        return sendJson(res, 200, { control: this.conductor.getControlState(), directive });
      }
      if (method === 'POST' && pathname === '/api/control/pause') {
        const control = this.conductor.setControlMode('PAUSED', 'dashboard_operator');
        this.broadcastUpdate('control_update');
        return sendJson(res, 200, { control });
      }
      if (method === 'POST' && pathname === '/api/control/resume') {
        this.conductor.setControlMode('RUNNING', 'dashboard_operator');
        const directive = this.conductor.stepTask();
        this.broadcastUpdate('control_update');
        return sendJson(res, 200, { control: this.conductor.getControlState(), directive });
      }
      if (method === 'POST' && pathname === '/api/control/stop-after-current') {
        const control = this.conductor.setControlMode('STOP_AFTER_CURRENT', 'dashboard_operator');
        this.broadcastUpdate('control_update');
        return sendJson(res, 200, { control });
      }
      if (method === 'POST' && pathname.startsWith('/api/control/retry/')) {
        const taskId = decodeURIComponent(pathname.replace('/api/control/retry/', ''));
        const retryRes = this.conductor.retryFailedTask(taskId, 'dashboard_operator');
        if (!retryRes.retried) return sendJson(res, 400, retryRes);
        this.broadcastUpdate('control_update');
        return sendJson(res, 200, retryRes);
      }
      if (method === 'POST' && pathname.startsWith('/api/control/request-review/')) {
        const taskId = decodeURIComponent(pathname.replace('/api/control/request-review/', ''));
        const gates = this.runner.evaluateGates(taskId);
        if (!gates.qaPassed) {
          return sendJson(res, 400, { error: `QA_GATE_REQUIRED: ${taskId} must pass QA before requesting independent review` });
        }
        const task = this.db.prepare('SELECT id, state FROM tasks WHERE id = ?').get(taskId) as { id: string; state: string } | undefined;
        if (!task) return sendJson(res, 404, { error: `Task not found: ${taskId}` });
        if (task.state === 'BLOCKED' || task.state === 'COMPLETED') {
          return sendJson(res, 400, { error: `Cannot request review for ${taskId} in state ${task.state}` });
        }
        this.runner.setLifecycleStage(taskId, 'INDEPENDENT_REVIEW');
        this.db.prepare("UPDATE tasks SET state = 'REVIEWING', updated_at = ? WHERE id = ?").run(Date.now(), taskId);
        this.conductor.recordDecision({
          taskId,
          decisionType: 'ELIGIBILITY_EVALUATED',
          summary: `Operator requested independent review for ${taskId}`,
          reason: 'QA gate passed; task routed to INDEPENDENT_REVIEW',
          actor: 'dashboard_operator',
        });
        this.broadcastUpdate('control_update');
        return sendJson(res, 200, { requested: true, taskId, stage: 'INDEPENDENT_REVIEW' });
      }
      if (method === 'POST' && pathname === '/api/control/step') {
        const body = safeJsonParse<any>(await readRequestBody(req), {});
        const directive = this.conductor.stepTask(body.taskId);
        this.broadcastUpdate('control_update');
        return sendJson(res, 200, { directive });
      }
      if (method === 'POST' && pathname === '/api/control/step-batch') {
        const body = safeJsonParse<any>(await readRequestBody(req), {});
        if (body.maxSlots !== undefined && (!Number.isInteger(body.maxSlots) || body.maxSlots < 1 || body.maxSlots > 4)) {
          return sendJson(res, 400, { error: 'INVALID_MAX_SLOTS: maxSlots must be an integer between 1 and 4' });
        }
        const batch = this.conductor.stepAvailableSlots(body.maxSlots);
        this.broadcastUpdate('control_update');
        return sendJson(res, 200, { control: this.conductor.getControlState(), ...batch });
      }
      if (method === 'POST' && pathname === '/api/control/recover') {
        const body = safeJsonParse<any>(await readRequestBody(req), {});
        if (body.maxAgeMs !== undefined && (typeof body.maxAgeMs !== 'number' || body.maxAgeMs < 0)) {
          return sendJson(res, 400, { error: 'INVALID_MAX_AGE_MS: maxAgeMs must be a non-negative number' });
        }
        const recoveredCount = this.adapter.recoverInterruptedExecutions(body.maxAgeMs);
        let reconciled = null;
        if (Array.isArray(body.activeConversationIds)) {
          if (!body.activeConversationIds.every((id: unknown) => typeof id === 'string')) {
            return sendJson(res, 400, { error: 'INVALID_CONVERSATION_IDS: activeConversationIds must be string[]' });
          }
          reconciled = this.adapter.reconcileHostRestart(body.activeConversationIds);
        }
        this.broadcastUpdate('execution_update');
        return sendJson(res, 200, {
          recoveredCount,
          reconciled,
          active: this.conductor.getActiveDispatches(),
          quarantined: this.conductor.getQuarantinedExecutions(),
        });
      }
      if (method === 'POST' && pathname === '/api/supervisor/heartbeat') {
        const body = JSON.parse(await readRequestBody(req));
        if (!body.supervisorId || typeof body.supervisorId !== 'string' || !body.supervisorId.trim()) {
          return sendJson(res, 400, { error: 'INVALID_SUPERVISOR_ID: supervisorId is required' });
        }
        if (body.activeConversationIds !== undefined && !Array.isArray(body.activeConversationIds)) {
          return sendJson(res, 400, { error: 'INVALID_ACTIVE_CONVERSATIONS: activeConversationIds must be an array' });
        }
        const health = this.conductor.recordSupervisorHeartbeat({
          supervisorId: body.supervisorId.trim(),
          activeConversationIds: body.activeConversationIds || [],
          pid: typeof body.pid === 'number' ? body.pid : null,
          hostInfo: body.hostInfo && typeof body.hostInfo === 'object' ? body.hostInfo : {},
          status: body.status === 'STOPPED' ? 'STOPPED' : 'ACTIVE',
        });
        this.broadcastUpdate('supervisor_update');
        return sendJson(res, 200, health);
      }
      if (method === 'POST' && pathname === '/api/control/submit-result') {
        const body = JSON.parse(await readRequestBody(req));
        const directive = this.conductor.submitResult(body);
        this.broadcastUpdate('execution_update');
        return sendJson(res, 200, { directive });
      }
      if (method === 'POST' && pathname.startsWith('/api/control/cancel/')) {
        const taskId = decodeURIComponent(pathname.replace('/api/control/cancel/', ''));
        const body = safeJsonParse<any>(await readRequestBody(req), {});
        const resCancel = this.conductor.requestCancelTask(taskId, body.reason || 'Cancelled by operator', 'dashboard_operator');
        this.broadcastUpdate('control_update');
        return sendJson(res, 200, resCancel);
      }
      if (method === 'POST' && pathname.startsWith('/api/executions/') && pathname.endsWith('/ack')) {
        const id = Number(pathname.slice('/api/executions/'.length, -'/ack'.length));
        const body = JSON.parse(await readRequestBody(req));
        this.adapter.acknowledgeHostDispatch(id, body.agentConversationId);
        this.broadcastUpdate('execution_update');
        return sendJson(res, 200, { acknowledged: true, executionId: id });
      }
      if (method === 'POST' && pathname.startsWith('/api/executions/') && pathname.endsWith('/cancel')) {
        const id = Number(pathname.slice('/api/executions/'.length, -'/cancel'.length));
        const body = safeJsonParse<any>(await readRequestBody(req), {});
        const resCancel = this.conductor.requestCancelExecution(id, body.reason || 'Execution cancel requested', 'dashboard_operator');
        this.broadcastUpdate('control_update');
        return sendJson(res, 200, resCancel);
      }
      if (method === 'POST' && pathname.startsWith('/api/executions/') && pathname.endsWith('/confirm-cancelled')) {
        const id = Number(pathname.slice('/api/executions/'.length, -'/confirm-cancelled'.length));
        const body = safeJsonParse<any>(await readRequestBody(req), {});
        const resConf = this.conductor.confirmHostTermination(id, body.reason || 'Host confirmed subagent terminated', 'host_bridge');
        this.broadcastUpdate('control_update');
        return sendJson(res, 200, resConf);
      }
      if (method === 'POST' && pathname.startsWith('/api/executions/') && pathname.endsWith('/quarantine')) {
        const id = Number(pathname.slice('/api/executions/'.length, -'/quarantine'.length));
        const body = JSON.parse(await readRequestBody(req));
        const resQuar = this.conductor.quarantineExecutionOverride(id, body.reason, 'dashboard_operator');
        this.broadcastUpdate('control_update');
        return sendJson(res, 200, resQuar);
      }
      if (method === 'POST' && pathname.startsWith('/api/milestones/') && pathname.endsWith('/priority')) {
        const id = decodeURIComponent(pathname.slice('/api/milestones/'.length, -'/priority'.length));
        const body = JSON.parse(await readRequestBody(req));
        const resPrio = this.conductor.setTaskPriority(id, body.priority, 'dashboard_operator');
        this.broadcastUpdate('config_update');
        return sendJson(res, 200, resPrio);
      }
      if (method === 'POST' && pathname.startsWith('/api/milestones/') && pathname.endsWith('/assign')) {
        const id = decodeURIComponent(pathname.slice('/api/milestones/'.length, -'/assign'.length));
        const body = JSON.parse(await readRequestBody(req));
        const resAssign = this.conductor.reassignTaskSpecialist(id, body.roleId, 'dashboard_operator');
        this.broadcastUpdate('config_update');
        return sendJson(res, 200, resAssign);
      }
      if (method === 'POST' && pathname.startsWith('/api/phases/') && pathname.endsWith('/run')) {
        const phaseId = decodeURIComponent(pathname.slice('/api/phases/'.length, -'/run'.length));
        const directive = this.conductor.runPhase(phaseId, 'dashboard_operator');
        this.broadcastUpdate('control_update');
        return sendJson(res, 200, { directive });
      }

      if (method === 'GET' && pathname === '/favicon.ico') {
        res.writeHead(204, { 'Cache-Control': 'public, max-age=86400' });
        res.end();
        return;
      }

      // Static UI assets
      const fileMap: Record<string, { file: string; type: string }> = {
        '/': { file: 'index.html', type: 'text/html; charset=utf-8' },
        '/index.html': { file: 'index.html', type: 'text/html; charset=utf-8' },
        '/styles.css': { file: 'styles.css', type: 'text/css; charset=utf-8' },
        '/app.js': { file: 'app.js', type: 'application/javascript; charset=utf-8' },
      };
      const asset = fileMap[pathname];
      if (method === 'GET' && asset) {
        const fullPath = path.join(UI_DIR, asset.file);
        if (!fs.existsSync(fullPath)) {
          res.writeHead(404);
          res.end('UI asset not found');
          return;
        }
        res.writeHead(200, { 'Content-Type': asset.type, 'Cache-Control': 'no-store' });
        res.end(fs.readFileSync(fullPath, 'utf8'));
        return;
      }

      sendJson(res, 404, { error: 'Not found' });
    } catch (err: any) {
      sendJson(res, 500, { error: err.message });
    }
  }

  public start(port = Number(process.env.ASTRA_COMMAND_PORT || 4545), host = '127.0.0.1'): Promise<{ port: number; host: string }> {
    return new Promise((resolve) => {
      this.lastFingerprint = this.computeFingerprint();
      this.server = http.createServer((req, res) => {
        void this.handleRequest(req, res);
      });
      this.pollTimer = setInterval(() => {
        try {
          const fp = this.computeFingerprint();
          if (fp !== this.lastFingerprint) {
            this.lastFingerprint = fp;
            this.broadcastUpdate('state_update');
          }
        } catch {}
      }, 1000);

      this.server.listen(port, host, () => {
        const addr = this.server!.address() as { port: number };
        resolve({ port: addr.port, host });
      });
    });
  }

  public stop(): Promise<void> {
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
    for (const c of this.sseClients) {
      try { c.end(); } catch {}
    }
    this.sseClients.clear();
    return new Promise((resolve) => {
      if (this.server) {
        this.server.close(() => resolve());
      } else {
        resolve();
      }
    });
  }
}

if (require.main === module) {
  const port = Number(process.argv[2] || process.env.ASTRA_COMMAND_PORT || 4545);
  const srv = new CommandCenterServer();
  srv.start(port).then(({ port: boundPort, host }) => {
    console.log(JSON.stringify({ status: 'COMMAND_CENTER_RUNNING', url: `http://${host}:${boundPort}` }));
  });
}
