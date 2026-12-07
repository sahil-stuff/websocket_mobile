/**
 * Provider-Independent Specialist Agent Execution Adapter
 *
 * Bridges TeamRunner and RoleRegistry to external/platform subagent runtimes
 * (such as Antigravity `invoke_subagent`) with:
 * - Explicit role, task, spec, workspace, permission, and output contracts
 * - Duplicate execution protection via unique dispatch_nonce
 * - Timeout, cancellation, and interrupted-execution recovery
 * - Secret redaction on persisted logs
 * - Strict verification: never marks SUCCEEDED without real agentId/conversationId
 */

import crypto from 'crypto';
import Database from 'better-sqlite3';
import { getDatabase } from './db';
import { RoleId, getRole } from './roleRegistry';
import { LifecycleStage, TeamRunner } from './teamRunner';

export interface AgentDispatchPacket {
  dispatchNonce: string;
  executionId: number;
  taskId: string;
  attemptNo: number;
  roleId: RoleId;
  roleTitle: string;
  roleInstructions: string;
  stage: LifecycleStage;
  repoRoot: string;
  workspacePath: string | null;
  targetFiles: string[];
  dependencies: string[];
  acceptanceCriteria: string[];
  permissions: Record<string, boolean>;
  assignedSkills: string[];
  priorAttemptContext?: {
    retryCount: number;
    lastFailureReason?: string;
    lastFailedTest?: string;
    lastReviewFindings?: string[];
    noRepeatRule: string;
  };
  expectedOutputFormat: string[];
  timeoutMs: number;
  createdAt: number;
}

export interface AgentExecutionResult {
  dispatchNonce: string;
  agentConversationId: string;
  roleId: RoleId;
  succeeded: boolean;
  workPerformed: string;
  filesChanged: string[];
  testResults?: { command: string; passed: boolean; summary: string };
  decisionsAndAssumptions: string[];
  outstandingIssues: string[];
  evidenceRefs: string[];
  tokenUsage?: { inputTokens?: number; outputTokens?: number; costUsd?: number };
}

const SECRET_PATTERNS = [
  /(Bearer\s+)[A-Za-z0-9\-._~+/]+=*/gi,
  /(mongodb(?:\+srv)?:\/\/[^:]+:)[^@]+(@)/gi,
  /(redis:\/\/[^:]*:)[^@]+(@)/gi,
  /((?:JWT_SECRET|RATE_LIMIT_SECRET|API_KEY|SECRET|PASSWORD|TOKEN)\s*[:=]\s*["']?)[^\s"']+/gi,
];

export function redactSecrets(text: string): string {
  let out = text;
  for (const pat of SECRET_PATTERNS) {
    out = out.replace(pat, '$1[REDACTED]$2');
  }
  return out;
}

export class AgentExecutionAdapter {
  private db: Database.Database;
  private runner: TeamRunner;

  constructor(db?: Database.Database, runner?: TeamRunner) {
    this.db = db || getDatabase();
    this.runner = runner || new TeamRunner(this.db);
  }

  /**
   * Prepare and persist a dispatch packet with duplicate-execution protection.
   */
  public prepareDispatch(params: {
    taskId: string;
    roleId: RoleId;
    stage: LifecycleStage;
    workspacePath?: string | null;
    timeoutMs?: number;
  }): AgentDispatchPacket {
    const role = getRole(params.roleId);
    const roleCfg = this.db.prepare('SELECT enabled, custom_instructions, assigned_skills_json FROM role_configs WHERE role_id = ?').get(params.roleId) as any;
    if (roleCfg && roleCfg.enabled === 0) {
      throw new Error(`ROLE_DISABLED: Specialist role ${params.roleId} is currently disabled`);
    }

    const wfSettings = this.db.prepare('SELECT default_timeout_ms FROM workflow_settings WHERE id = 1').get() as { default_timeout_ms: number } | undefined;

    const assignedSkillIds: string[] = roleCfg ? JSON.parse(roleCfg.assigned_skills_json || '[]') : [];
    const approvedSkills: string[] = [];
    for (const sid of assignedSkillIds) {
      const sk = this.db.prepare("SELECT skill_id FROM skills_registry WHERE skill_id = ? AND enabled = 1 AND security_status = 'APPROVED'").get(sid) as { skill_id: string } | undefined;
      if (sk) approvedSkills.push(sk.skill_id);
    }

    const task = this.db.prepare('SELECT * FROM tasks WHERE id = ?').get(params.taskId) as any;
    if (!task) throw new Error(`Task not found: ${params.taskId}`);

    // Duplicate execution protection: reject if an active RUNNING execution already exists for same task+stage
    const active = this.db.prepare(
      "SELECT id, started_at FROM agent_executions WHERE task_id = ? AND stage = ? AND status = 'RUNNING'"
    ).get(params.taskId, params.stage) as { id: number; started_at: number } | undefined;
    if (active) {
      throw new Error(`DUPLICATE_EXECUTION_BLOCKED: ${params.taskId} already has RUNNING execution #${active.id} at stage ${params.stage}`);
    }

    const meta = this.db.prepare('SELECT * FROM task_metadata WHERE task_id = ?').get(params.taskId) as any;
    const deps = (this.db.prepare('SELECT depends_on_task_id FROM task_dependencies WHERE task_id = ?').all(params.taskId) as any[])
      .map((d) => d.depends_on_task_id);

    const dispatchNonce = crypto.randomUUID();
    const attemptNo = (task.retry_count || 0) + 1;
    const timeoutMs = params.timeoutMs || wfSettings?.default_timeout_ms || 120000;
    const combinedInstructions = roleCfg?.custom_instructions
      ? `${role.instructions}\n[Role Policy]: ${roleCfg.custom_instructions}`
      : role.instructions;

    let priorAttemptContext: AgentDispatchPacket['priorAttemptContext'] = undefined;
    if ((task.retry_count || 0) > 0) {
      const lastTest = this.db.prepare(
        'SELECT command, output_summary FROM test_reports WHERE task_id = ? AND passed = 0 ORDER BY id DESC LIMIT 1'
      ).get(params.taskId) as { command: string; output_summary: string } | undefined;
      const lastRev = this.db.prepare(
        "SELECT gate_type, findings_json FROM review_findings WHERE task_id = ? AND verdict = 'CHANGES_REQUESTED' ORDER BY id DESC LIMIT 1"
      ).get(params.taskId) as { gate_type: string; findings_json: string } | undefined;
      const lastCycle = this.db.prepare(
        "SELECT payload_json FROM governance_events WHERE task_id = ? AND event_type = 'CORRECTION_CYCLE' ORDER BY id DESC LIMIT 1"
      ).get(params.taskId) as { payload_json: string } | undefined;

      priorAttemptContext = {
        retryCount: task.retry_count,
        lastFailureReason: lastCycle ? JSON.parse(lastCycle.payload_json).reason : undefined,
        lastFailedTest: lastTest ? `${lastTest.command}: ${lastTest.output_summary}` : undefined,
        lastReviewFindings: lastRev ? JSON.parse(lastRev.findings_json || '[]') : undefined,
        noRepeatRule: 'Address the prior failure root cause directly; do not repeat the same failing edit or weaken assertions.',
      };
    }

    const packet: AgentDispatchPacket = {
      dispatchNonce,
      executionId: 0,
      taskId: params.taskId,
      attemptNo,
      roleId: params.roleId,
      roleTitle: role.title,
      roleInstructions: combinedInstructions,
      stage: params.stage,
      repoRoot: meta?.repo_root || process.cwd(),
      workspacePath: params.workspacePath ?? task.workspace_path ?? null,
      targetFiles: meta ? JSON.parse(meta.target_files_json || '[]') : [],
      dependencies: deps,
      acceptanceCriteria: meta ? JSON.parse(meta.acceptance_criteria_json || '[]') : [task.description],
      permissions: role.permissions,
      assignedSkills: approvedSkills,
      priorAttemptContext,
      expectedOutputFormat: [
        'workPerformed',
        'filesChanged',
        'testResults',
        'decisionsAndAssumptions',
        'outstandingIssues',
        'evidenceRefs',
      ],
      timeoutMs,
      createdAt: Date.now(),
    };

    const executionId = this.runner.recordExecution({
      taskId: params.taskId,
      attemptNo,
      roleId: params.roleId,
      executorType: 'subagent',
      stage: params.stage,
      input: JSON.parse(redactSecrets(JSON.stringify(packet))),
      output: {},
      status: 'RUNNING',
    });

    packet.executionId = executionId;
    const deadlineAt = packet.createdAt + timeoutMs;
    this.db.prepare("UPDATE agent_executions SET dispatch_state = 'AWAITING_HOST_DISPATCH', cancellation_state = 'NONE', deadline_at = ? WHERE id = ?")
      .run(deadlineAt, executionId);
    this.db.prepare('UPDATE tasks SET dispatch_nonce = ?, updated_at = ? WHERE id = ?')
      .run(dispatchNonce, Date.now(), params.taskId);

    return packet;
  }

  public recordHostLaunch(executionId: number, dispatchNonce: string): void {
    const execRow = this.db.prepare('SELECT id, task_id, stage, input_json FROM agent_executions WHERE id = ?').get(executionId) as any;
    if (!execRow) throw new Error(`Execution not found: ${executionId}`);
    const pkt = JSON.parse(execRow.input_json || '{}');
    if (pkt.dispatchNonce !== dispatchNonce) {
      throw new Error(`DISPATCH_NONCE_MISMATCH: Execution #${executionId} nonce mismatch`);
    }
    const now = Date.now();
    this.db.prepare(`
      INSERT INTO host_dispatch_journal (dispatch_nonce, execution_id, task_id, stage, status, launched_at, updated_at)
      VALUES (?, ?, ?, ?, 'LAUNCHED', ?, ?)
      ON CONFLICT(dispatch_nonce) DO UPDATE SET
        status = CASE WHEN host_dispatch_journal.status = 'ACKNOWLEDGED' THEN 'ACKNOWLEDGED' ELSE 'LAUNCHED' END,
        updated_at = excluded.updated_at
    `).run(dispatchNonce, executionId, execRow.task_id, execRow.stage, now, now);
  }

  public acknowledgeHostDispatch(
    executionId: number,
    agentConversationId: string,
    dispatchNonce?: string
  ): { acknowledged: boolean; idempotent: boolean; dispatchState: string } {
    if (!agentConversationId || agentConversationId.trim().length < 8) {
      throw new Error('INVALID_AGENT_IDENTITY: Real agentConversationId is required');
    }
    const row = this.db.prepare(
      'SELECT id, status, dispatch_state, host_conversation_id, input_json FROM agent_executions WHERE id = ?'
    ).get(executionId) as { id: number; status: string; dispatch_state: string | null; host_conversation_id: string | null; input_json: string } | undefined;
    if (!row) {
      throw new Error(`Execution not found: ${executionId}`);
    }
    const pkt = JSON.parse(row.input_json || '{}');
    if (dispatchNonce && pkt.dispatchNonce !== dispatchNonce) {
      throw new Error(`DISPATCH_NONCE_MISMATCH: Execution #${executionId} nonce mismatch`);
    }
    if (row.host_conversation_id) {
      if (row.host_conversation_id === agentConversationId) {
        return { acknowledged: true, idempotent: true, dispatchState: row.dispatch_state || 'CONFIRMED_RUNNING' };
      }
      throw new Error(`DISPATCH_CONFLICT: Execution #${executionId} already acknowledged by ${row.host_conversation_id}`);
    }

    const now = Date.now();
    this.db.prepare("UPDATE agent_executions SET dispatch_state = 'CONFIRMED_RUNNING', host_conversation_id = ?, cancellation_state = CASE WHEN cancellation_state = 'QUARANTINED' THEN 'NONE' ELSE cancellation_state END WHERE id = ?")
      .run(agentConversationId, executionId);
    if (pkt.dispatchNonce) {
      this.db.prepare(`
        INSERT INTO host_dispatch_journal (dispatch_nonce, execution_id, task_id, stage, status, host_conversation_id, launched_at, updated_at)
        VALUES (?, ?, ?, ?, 'ACKNOWLEDGED', ?, ?, ?)
        ON CONFLICT(dispatch_nonce) DO UPDATE SET
          status = 'ACKNOWLEDGED',
          host_conversation_id = excluded.host_conversation_id,
          updated_at = excluded.updated_at
      `).run(pkt.dispatchNonce, executionId, pkt.taskId, pkt.stage, agentConversationId, now, now);
    }
    return { acknowledged: true, idempotent: false, dispatchState: 'CONFIRMED_RUNNING' };
  }

  /**
   * Validate required fields on agent output so missing or malformed outputs are rejected.
   */
  public validateAgentOutput(result: AgentExecutionResult): void {
    if (!result || typeof result !== 'object') {
      throw new Error('MALFORMED_AGENT_OUTPUT: Result must be a non-null object');
    }
    if (!result.dispatchNonce || typeof result.dispatchNonce !== 'string') {
      throw new Error('MALFORMED_AGENT_OUTPUT: dispatchNonce is required');
    }
    if (!result.agentConversationId || result.agentConversationId.trim().length < 8) {
      throw new Error('INVALID_AGENT_IDENTITY: Real agentConversationId is required');
    }
    if (typeof result.succeeded !== 'boolean') {
      throw new Error('MALFORMED_AGENT_OUTPUT: succeeded boolean is required');
    }
    if (!result.workPerformed || typeof result.workPerformed !== 'string' || !result.workPerformed.trim()) {
      throw new Error('MALFORMED_AGENT_OUTPUT: workPerformed must be a non-empty string');
    }
    if (!Array.isArray(result.filesChanged)) {
      throw new Error('MALFORMED_AGENT_OUTPUT: filesChanged must be an array');
    }
    if (!Array.isArray(result.decisionsAndAssumptions)) {
      throw new Error('MALFORMED_AGENT_OUTPUT: decisionsAndAssumptions must be an array');
    }
    if (!Array.isArray(result.outstandingIssues)) {
      throw new Error('MALFORMED_AGENT_OUTPUT: outstandingIssues must be an array');
    }
    if (!Array.isArray(result.evidenceRefs)) {
      throw new Error('MALFORMED_AGENT_OUTPUT: evidenceRefs must be an array');
    }
  }

  /**
   * Complete a dispatched subagent execution after verifying dispatchNonce,
   * real agentConversationId, output schema, and timeout window.
   */
  public completeDispatch(result: AgentExecutionResult): { recorded: boolean; timedOut: boolean; taskId: string; stage: LifecycleStage } {
    this.validateAgentOutput(result);

    const execRow = this.db.prepare(
      "SELECT id, task_id, stage, started_at, input_json FROM agent_executions WHERE status = 'RUNNING' AND json_extract(input_json, '$.dispatchNonce') = ?"
    ).get(result.dispatchNonce) as { id: number; task_id: string; stage: LifecycleStage; started_at: number; input_json: string } | undefined;

    if (!execRow) {
      throw new Error(`DISPATCH_NONCE_MISMATCH: No active RUNNING execution for dispatchNonce ${result.dispatchNonce}`);
    }

    const inputPacket = JSON.parse(execRow.input_json);
    const elapsed = Date.now() - execRow.started_at;
    const timedOut = elapsed > (inputPacket.timeoutMs || 120000);
    const finalStatus = result.succeeded && !timedOut ? 'SUCCEEDED' : 'FAILED';

    const sanitizedOutput = JSON.parse(redactSecrets(JSON.stringify({
      agentConversationId: result.agentConversationId,
      workPerformed: result.workPerformed,
      filesChanged: result.filesChanged,
      testResults: result.testResults || null,
      decisionsAndAssumptions: result.decisionsAndAssumptions,
      outstandingIssues: timedOut ? [...result.outstandingIssues, `TIMED_OUT (${elapsed}ms)`] : result.outstandingIssues,
      evidenceRefs: result.evidenceRefs,
      tokenUsage: result.tokenUsage || null,
    })));

    const tx = this.db.transaction(() => {
      const dispatchState = finalStatus === 'SUCCEEDED' ? 'COMPLETED' : 'FAILED';
      this.db.prepare('UPDATE agent_executions SET output_json = ?, status = ?, dispatch_state = ?, host_conversation_id = ?, finished_at = ? WHERE id = ?')
        .run(JSON.stringify(sanitizedOutput), finalStatus, dispatchState, result.agentConversationId, Date.now(), execRow.id);

      this.db.prepare(
        "UPDATE tasks SET assigned_subagent_id = ?, dispatch_nonce = CASE WHEN dispatch_nonce = ? THEN NULL ELSE dispatch_nonce END, updated_at = ? WHERE id = ?"
      ).run(result.agentConversationId, result.dispatchNonce, Date.now(), execRow.task_id);
    });
    tx();

    return { recorded: true, timedOut, taskId: execRow.task_id, stage: execRow.stage };
  }

  /**
   * Timeout- and state-aware recovery for interrupted/stale RUNNING executions.
   * Preserves worktrees & file locks when host execution status is uncertain
   * (CONFIRMED_RUNNING or host_dispatch_journal PRE_LAUNCH/LAUNCHED).
   */
  public recoverInterruptedExecutions(maxAgeMs?: number): number {
    const now = Date.now();
    const running = this.db.prepare(`
      SELECT id, task_id, dispatch_state, cancellation_state, started_at, deadline_at, input_json
      FROM agent_executions
      WHERE status = 'RUNNING'
        AND COALESCE(cancellation_state, 'NONE') NOT IN ('CANCEL_REQUESTED', 'QUARANTINED')
    `).all() as {
      id: number;
      task_id: string;
      dispatch_state: string | null;
      cancellation_state: string | null;
      started_at: number;
      deadline_at: number | null;
      input_json: string;
    }[];

    let affected = 0;
    for (const row of running) {
      const pkt = JSON.parse(row.input_json || '{}');
      const effectiveDeadline = maxAgeMs !== undefined
        ? row.started_at + maxAgeMs
        : (row.deadline_at || (row.started_at + (pkt.timeoutMs || 300000)));
      if (now <= effectiveDeadline) continue;

      const journal = pkt.dispatchNonce
        ? (this.db.prepare('SELECT status FROM host_dispatch_journal WHERE dispatch_nonce = ?').get(pkt.dispatchNonce) as { status: string } | undefined)
        : undefined;
      const isUncertainHostLaunch =
        row.dispatch_state === 'CONFIRMED_RUNNING' ||
        journal?.status === 'PRE_LAUNCH' ||
        journal?.status === 'LAUNCHED';

      if (isUncertainHostLaunch) {
        const reason = row.dispatch_state === 'CONFIRMED_RUNNING'
          ? 'HOST_CONFIRMED_EXECUTION_TIMED_OUT_UNCERTAIN'
          : 'UNCONFIRMED_HOST_LAUNCH_AFTER_CRASH';
        this.db.prepare(`
          UPDATE agent_executions
          SET dispatch_state = 'UNCONFIRMED_HOST_LAUNCH',
              cancellation_state = 'QUARANTINED',
              recovery_reason = ?
          WHERE id = ?
        `).run(reason, row.id);
        this.db.prepare("UPDATE tasks SET state = 'SUSPENDED', updated_at = ? WHERE id = ?").run(now, row.task_id);
        if (pkt.dispatchNonce) {
          this.db.prepare("UPDATE host_dispatch_journal SET status = 'QUARANTINED', updated_at = ? WHERE dispatch_nonce = ?")
            .run(now, pkt.dispatchNonce);
        }
        this.db.prepare(`
          INSERT INTO orchestrator_decisions (task_id, decision_type, summary, reason, details_json, actor, created_at)
          VALUES (?, 'UNCONFIRMED_HOST_LAUNCH', ?, ?, ?, 'agent_adapter', ?)
        `).run(
          row.task_id,
          `Quarantined uncertain Exec #${row.id} (${row.task_id})`,
          `${reason}: preserving worktree and file_locks until host reconciliation`,
          JSON.stringify({ executionId: row.id, dispatchState: row.dispatch_state, journalStatus: journal?.status || null }),
          now
        );
      } else {
        this.db.prepare(`
          UPDATE agent_executions
          SET status = 'FAILED',
              dispatch_state = 'FAILED',
              recovery_reason = 'INTERRUPTED_OR_TIMED_OUT_RECOVERED',
              output_json = ?,
              finished_at = ?
          WHERE id = ?
        `).run(JSON.stringify({ error: 'INTERRUPTED_OR_TIMED_OUT_RECOVERED' }), now, row.id);
        this.db.prepare('UPDATE tasks SET dispatch_nonce = NULL, updated_at = ? WHERE id = ?').run(now, row.task_id);
        this.db.prepare(`
          INSERT INTO orchestrator_decisions (task_id, decision_type, summary, reason, details_json, actor, created_at)
          VALUES (?, 'STALE_RECOVERY', ?, 'Unlaunched dispatch exceeded deadline; marked FAILED for safe retry', ?, 'agent_adapter', ?)
        `).run(
          row.task_id,
          `Recovered unlaunched stale Exec #${row.id} (${row.task_id})`,
          JSON.stringify({ executionId: row.id, effectiveDeadline }),
          now
        );
      }
      affected += 1;
    }
    return affected;
  }

  /**
   * Idempotent restart reconciliation against live host conversation IDs.
   * Preserves worktrees and file_locks for any execution whose host state cannot be confirmed absent.
   */
  public reconcileHostRestart(activeConversationIds: string[]): { activeConfirmed: number; quarantined: number } {
    const activeSet = new Set(activeConversationIds);
    const now = Date.now();
    const rows = this.db.prepare(`
      SELECT id, task_id, dispatch_state, host_conversation_id, input_json
      FROM agent_executions
      WHERE status = 'RUNNING'
        AND dispatch_state IN ('CONFIRMED_RUNNING', 'UNCONFIRMED_HOST_LAUNCH')
    `).all() as { id: number; task_id: string; dispatch_state: string; host_conversation_id: string | null; input_json: string }[];

    let activeConfirmed = 0;
    let quarantined = 0;
    for (const r of rows) {
      if (r.host_conversation_id && activeSet.has(r.host_conversation_id)) {
        activeConfirmed += 1;
        continue;
      }
      this.db.prepare(`
        UPDATE agent_executions
        SET cancellation_state = 'QUARANTINED',
            dispatch_state = 'UNCONFIRMED_HOST_LAUNCH',
            recovery_reason = 'HOST_RESTART_CONVERSATION_ABSENT_UNCERTAIN'
        WHERE id = ?
      `).run(r.id);
      this.db.prepare("UPDATE tasks SET state = 'SUSPENDED', updated_at = ? WHERE id = ?").run(now, r.task_id);
      this.db.prepare(`
        INSERT INTO orchestrator_decisions (task_id, decision_type, summary, reason, details_json, actor, created_at)
        VALUES (?, 'STALE_RECOVERY', ?, 'Host restarted and conversation absent; quarantined with worktree & locks preserved', ?, 'host_reconciler', ?)
      `).run(
        r.task_id,
        `Restart reconciliation quarantined Exec #${r.id}`,
        JSON.stringify({ executionId: r.id, hostConversationId: r.host_conversation_id }),
        now
      );
      quarantined += 1;
    }
    return { activeConfirmed, quarantined };
  }

  private findTaskIdByNonce(nonce: string): string {
    const row = this.db.prepare('SELECT id FROM tasks WHERE dispatch_nonce = ?').get(nonce) as { id: string } | undefined;
    if (!row) throw new Error(`No task holds active dispatch_nonce ${nonce}`);
    return row.id;
  }
}

