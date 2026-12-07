/**
 * Autonomous Engineering Manager & Host-Side Dispatch Bridge
 *
 * Drives the full ASTRA task lifecycle without manual step-by-step coordination:
 *   selectNextEligibleTask -> createWorktree -> AUDIT -> IMPLEMENT -> exportPatch
 *   -> TEST -> INDEPENDENT_REVIEW (CODE / DESIGN / SECURITY) -> INTEGRATE (git apply --check + apply)
 *   -> REGRESSION_TEST -> completeTaskWithGates -> cleanupWorktree -> next task
 *
 * Platform Limitation Note:
 * Node.js CLI cannot directly invoke Antigravity's host-level `invoke_subagent` tool.
 * This bridge emits deterministic `INVOKE_SUBAGENT` directives with dispatchNonces and
 * automatically advances state, correction cycles, and gates when `submitResult()` is called.
 */

import Database from 'better-sqlite3';
import { getDatabase } from './db';
import { TaskEngine, TaskEntity } from './taskEngine';
import { WorkspaceManager } from './workspaceManager';
import { LifecycleStage, TeamRunner, GateCheckResult } from './teamRunner';
import { AgentDispatchPacket, AgentExecutionAdapter, AgentExecutionResult } from './agentAdapter';
import { PriorityEngine, PriorityEvaluationReport } from './priorityEngine';
import { RoleId, resolveDeveloperRole } from './roleRegistry';

export type AntigravitySubagentType =
  | 'research'
  | 'astra-developer'
  | 'astra-qa-engineer'
  | 'astra-code-reviewer'
  | 'astra-security-auditor';

export interface HostStepDirective {
  action: 'INVOKE_SUBAGENT' | 'TASK_COMPLETED' | 'TASK_FAILED' | 'BLOCKED' | 'PAUSED' | 'IDLE';
  taskId?: string;
  lifecycleStage?: LifecycleStage;
  subagentType?: AntigravitySubagentType;
  packet?: AgentDispatchPacket;
  gates?: GateCheckResult;
  nextEligibleTaskId?: string | null;
  dirtyOverlapWarning?: string[];
  reason?: string;
}

export type OrchestratorDecisionType =
  | 'TASK_SELECTED'
  | 'ELIGIBILITY_EVALUATED'
  | 'SPECIALIST_ASSIGNED'
  | 'RETRY_TRIGGERED'
  | 'PAUSED_OR_BLOCKED'
  | 'DIRTY_OVERLAP_DETECTED'
  | 'DIFF_POLICY_REJECTED'
  | 'ROLE_DISABLED_BLOCKED'
  | 'EXECUTION_COMPLETED'
  | 'TASK_CANCELLED'
  | 'CANCELLATION_CONFIRMED'
  | 'CANCELLATION_QUARANTINED'
  | 'PRIORITY_CHANGED'
  | 'SPECIALIST_REASSIGNED'
  | 'PHASE_EXECUTION_TRIGGERED'
  | 'BATCH_DISPATCHED'
  | 'UNCONFIRMED_HOST_LAUNCH'
  | 'STALE_RECOVERY'
  | 'PHYSICAL_DEVICE_GATE_BLOCKED'
  | 'EXECUTION_TIMED_OUT';

export type OrchestratorControlMode = 'RUNNING' | 'PAUSED' | 'STOP_AFTER_CURRENT';

export interface OrchestratorControlState {
  mode: OrchestratorControlMode;
  active_task_id: string | null;
  updated_at: number;
  updated_by: string;
}

export interface HostSubagentSubmission extends AgentExecutionResult {
  totalCases?: number;
  failedCases?: number;
  command?: string;
  gateType?: 'PLAN' | 'DESIGN' | 'CODE' | 'SECURITY';
  verdict?: 'APPROVED' | 'CHANGES_REQUESTED';
}

export class AutonomousConductor {
  private db: Database.Database;
  private engine: TaskEngine;
  private workspaceMgr: WorkspaceManager;
  private runner: TeamRunner;
  private adapter: AgentExecutionAdapter;
  private priorityEngine: PriorityEngine;

  constructor(db?: Database.Database, workspaceMgr?: WorkspaceManager) {
    this.db = db || getDatabase();
    this.engine = new TaskEngine(this.db);
    this.workspaceMgr = workspaceMgr || new WorkspaceManager();
    this.runner = new TeamRunner(this.db, this.workspaceMgr);
    this.adapter = new AgentExecutionAdapter(this.db, this.runner);
    this.priorityEngine = new PriorityEngine(this.db, this.workspaceMgr);
  }

  public getControlState(): OrchestratorControlState {
    return this.db.prepare('SELECT mode, active_task_id, updated_at, updated_by FROM orchestrator_control WHERE id = 1').get() as OrchestratorControlState;
  }

  public setControlMode(mode: OrchestratorControlMode, updatedBy = 'operator'): OrchestratorControlState {
    const now = Date.now();
    this.db.prepare('UPDATE orchestrator_control SET mode = ?, updated_at = ?, updated_by = ? WHERE id = 1')
      .run(mode, now, updatedBy);
    this.runner.logGovernanceEvent('SYSTEM', null, 'CONTROL_MODE_CHANGED', updatedBy, { mode });
    return this.getControlState();
  }

  public retryFailedTask(taskId: string, updatedBy = 'operator'): { retried: boolean; reason?: string } {
    const task = this.db.prepare('SELECT id, batch_id, state, retry_count, max_retries FROM tasks WHERE id = ?').get(taskId) as any;
    if (!task) return { retried: false, reason: `Task not found: ${taskId}` };
    if (task.state !== 'FAILED') return { retried: false, reason: `Task ${taskId} is ${task.state}, not FAILED` };
    const nextMax = Math.max(task.max_retries, task.retry_count + 1);
    this.db.prepare('UPDATE tasks SET state = ?, max_retries = ?, dispatch_nonce = NULL, updated_at = ? WHERE id = ?')
      .run('IN_PROGRESS', nextMax, Date.now(), taskId);
    this.runner.setLifecycleStage(taskId, 'IMPLEMENT');
    this.runner.logGovernanceEvent(task.batch_id, taskId, 'OPERATOR_RETRY_TASK', updatedBy, { retryCount: task.retry_count, maxRetries: nextMax });
    return { retried: true };
  }

  /**
   * Step 1 of safe cancellation: mark RUNNING executions CANCEL_REQUESTED without deleting worktree or locks.
   * Only if no host subagent was ever dispatched (AWAITING_HOST_DISPATCH) can cleanup run immediately.
   */
  public requestCancelTask(taskId: string, reason = 'Cancelled by operator', actor = 'dashboard_operator') {
    const task = this.db.prepare('SELECT id, batch_id, state, workspace_path FROM tasks WHERE id = ?').get(taskId) as any;
    if (!task) throw new Error(`Task not found: ${taskId}`);
    if (task.state === 'COMPLETED' || task.state === 'BLOCKED') {
      throw new Error(`CANNOT_CANCEL: Task ${taskId} is in terminal/blocked state ${task.state}`);
    }

    const running = this.db.prepare("SELECT id, dispatch_state, host_conversation_id FROM agent_executions WHERE task_id = ? AND status = 'RUNNING'").all(taskId) as any[];
    if (running.length === 0) {
      const meta = this.db.prepare('SELECT repo_root FROM task_metadata WHERE task_id = ?').get(taskId) as any;
      if (task.workspace_path) this.workspaceMgr.removeWorktree(task.workspace_path, meta?.repo_root);
      this.runner.releaseFileLocks(taskId);
      this.db.prepare("UPDATE tasks SET state = 'READY', workspace_path = NULL, dispatch_nonce = NULL, updated_at = ? WHERE id = ?").run(Date.now(), taskId);
      this.recordDecision({ taskId, decisionType: 'TASK_CANCELLED', summary: `Cancelled idle task ${taskId}`, reason, actor });
      return { status: 'CANCELLED', awaitingHostConfirmation: false, executionIds: [] };
    }

    const awaitingIds: number[] = [];
    for (const r of running) {
      if (r.dispatch_state === 'AWAITING_HOST_DISPATCH' && !r.host_conversation_id) {
        this.db.prepare("UPDATE agent_executions SET status = 'FAILED', dispatch_state = 'CANCELLED', cancellation_state = 'CANCELLATION_CONFIRMED', output_json = ?, finished_at = ? WHERE id = ?")
          .run(JSON.stringify({ note: 'Cancelled before host dispatch' }), Date.now(), r.id);
      } else {
        this.db.prepare("UPDATE agent_executions SET dispatch_state = 'CANCEL_REQUESTED', cancellation_state = 'CANCEL_REQUESTED' WHERE id = ?").run(r.id);
        awaitingIds.push(r.id);
      }
    }

    if (awaitingIds.length === 0) {
      const meta = this.db.prepare('SELECT repo_root FROM task_metadata WHERE task_id = ?').get(taskId) as any;
      if (task.workspace_path) this.workspaceMgr.removeWorktree(task.workspace_path, meta?.repo_root);
      this.runner.releaseFileLocks(taskId);
      this.db.prepare("UPDATE tasks SET state = 'READY', workspace_path = NULL, dispatch_nonce = NULL, updated_at = ? WHERE id = ?").run(Date.now(), taskId);
      this.recordDecision({ taskId, decisionType: 'TASK_CANCELLED', summary: `Cancelled pre-dispatch task ${taskId}`, reason, actor });
      return { status: 'CANCELLED', awaitingHostConfirmation: false, executionIds: [] };
    }

    // Preserve worktree and file_locks while host termination is uncertain!
    this.db.prepare("UPDATE tasks SET state = 'SUSPENDED', updated_at = ? WHERE id = ?").run(Date.now(), taskId);
    this.recordDecision({
      taskId,
      decisionType: 'PAUSED_OR_BLOCKED',
      summary: `Cancellation requested for ${taskId}; preserving worktree and locks`,
      reason: `Awaiting host termination confirmation for execution(s): ${awaitingIds.join(', ')}`,
      details: { executionIds: awaitingIds },
      actor,
    });
    return { status: 'CANCEL_REQUESTED', awaitingHostConfirmation: true, executionIds: awaitingIds };
  }

  public requestCancelExecution(executionId: number, reason = 'Execution cancel requested', actor = 'dashboard_operator') {
    const row = this.db.prepare('SELECT * FROM agent_executions WHERE id = ?').get(executionId) as any;
    if (!row) throw new Error(`Execution not found: ${executionId}`);
    if (row.status !== 'RUNNING') throw new Error(`Execution #${executionId} is ${row.status}, not RUNNING`);
    return this.requestCancelTask(row.task_id, reason, actor);
  }

  public confirmHostTermination(executionId: number, reason = 'Host confirmed subagent terminated', actor = 'host_bridge') {
    const row = this.db.prepare('SELECT * FROM agent_executions WHERE id = ?').get(executionId) as any;
    if (!row) throw new Error(`Execution not found: ${executionId}`);
    const now = Date.now();
    this.db.prepare("UPDATE agent_executions SET status = 'FAILED', dispatch_state = 'CANCELLED', cancellation_state = 'CANCELLATION_CONFIRMED', output_json = ?, finished_at = ? WHERE id = ?")
      .run(JSON.stringify({ error: 'HOST_TERMINATION_CONFIRMED', reason }), now, executionId);

    const stillActive = (this.db.prepare("SELECT COUNT(*) as cnt FROM agent_executions WHERE task_id = ? AND status = 'RUNNING'").get(row.task_id) as { cnt: number }).cnt;
    if (stillActive === 0) {
      const task = this.db.prepare('SELECT workspace_path FROM tasks WHERE id = ?').get(row.task_id) as any;
      const meta = this.db.prepare('SELECT repo_root FROM task_metadata WHERE task_id = ?').get(row.task_id) as any;
      if (task?.workspace_path) this.workspaceMgr.removeWorktree(task.workspace_path, meta?.repo_root);
      this.runner.releaseFileLocks(row.task_id);
      this.db.prepare("UPDATE tasks SET state = 'READY', workspace_path = NULL, dispatch_nonce = NULL, updated_at = ? WHERE id = ?").run(now, row.task_id);
    }

    this.recordDecision({
      taskId: row.task_id,
      decisionType: 'CANCELLATION_CONFIRMED',
      summary: `Host termination confirmed for Exec #${executionId}; workspace cleaned`,
      reason,
      details: { executionId },
      actor,
    });
    return { confirmed: true, executionId, taskId: row.task_id, workspaceCleaned: stillActive === 0 };
  }

  /**
   * Operator quarantine override: when host confirmation is unavailable, quarantine the execution
   * and PRESERVE its worktree and file_locks (never falsely marking the agent terminated).
   */
  public quarantineExecutionOverride(executionId: number, reason: string, actor = 'dashboard_operator') {
    if (!reason || reason.trim().length < 5) {
      throw new Error('QUARANTINE_REASON_REQUIRED: Explicit reason required for override');
    }
    const row = this.db.prepare('SELECT * FROM agent_executions WHERE id = ?').get(executionId) as any;
    if (!row) throw new Error(`Execution not found: ${executionId}`);
    const now = Date.now();

    this.db.prepare("UPDATE agent_executions SET status = 'FAILED', dispatch_state = 'QUARANTINED', cancellation_state = 'QUARANTINED', output_json = ?, finished_at = ? WHERE id = ?")
      .run(JSON.stringify({ error: 'QUARANTINED_BY_OPERATOR_OVERRIDE', reason, workspacePreserved: true, locksPreserved: true }), now, executionId);
    this.db.prepare("UPDATE tasks SET state = 'SUSPENDED', dispatch_nonce = NULL, updated_at = ? WHERE id = ?")
      .run(now, row.task_id);

    this.recordDecision({
      taskId: row.task_id,
      decisionType: 'CANCELLATION_QUARANTINED',
      summary: `Quarantined Exec #${executionId} (${row.task_id}); worktree & locks preserved`,
      reason,
      details: { executionId, hostTerminationConfirmed: false, workspacePreserved: true, locksPreserved: true },
      actor,
    });
    return { quarantined: true, executionId, taskId: row.task_id, workspacePreserved: true, locksPreserved: true };
  }

  public setTaskPriority(taskId: string, priority: number, actor = 'dashboard_operator') {
    const p = Math.round(Number(priority));
    if (Number.isNaN(p) || p < 1 || p > 100) throw new Error('Priority must be between 1 and 100');
    const task = this.db.prepare('SELECT id FROM tasks WHERE id = ?').get(taskId);
    if (!task) throw new Error(`Task not found: ${taskId}`);
    const meta = this.db.prepare('SELECT priority FROM task_metadata WHERE task_id = ?').get(taskId) as { priority: number } | undefined;
    if (!meta) throw new Error(`No task_metadata row for ${taskId}`);
    this.db.prepare('UPDATE task_metadata SET priority = ? WHERE task_id = ?').run(p, taskId);
    this.recordDecision({
      taskId,
      decisionType: 'PRIORITY_CHANGED',
      summary: `Priority for ${taskId} updated ${meta.priority} -> ${p}`,
      reason: 'Operator reprioritization',
      details: { previousPriority: meta.priority, newPriority: p },
      actor,
    });
    return { taskId, previousPriority: meta.priority, priority: p };
  }

  public reassignTaskSpecialist(taskId: string, roleId: RoleId, actor = 'dashboard_operator') {
    if (!['frontend_developer', 'backend_developer', 'mobile_developer', 'ui_ux_designer'].includes(roleId)) {
      throw new Error(`INVALID_DEVELOPER_ROLE: ${roleId} cannot be assigned as task implementer`);
    }
    const task = this.db.prepare('SELECT id, agent_role FROM tasks WHERE id = ?').get(taskId) as { id: string; agent_role: string } | undefined;
    if (!task) throw new Error(`Task not found: ${taskId}`);
    const running = (this.db.prepare("SELECT COUNT(*) as cnt FROM agent_executions WHERE task_id = ? AND status = 'RUNNING'").get(taskId) as { cnt: number }).cnt;
    if (running > 0) throw new Error(`CANNOT_REASSIGN: ${taskId} has an active RUNNING execution`);

    this.db.prepare('UPDATE tasks SET agent_role = ?, updated_at = ? WHERE id = ?').run(roleId, Date.now(), taskId);
    this.recordDecision({
      taskId,
      decisionType: 'SPECIALIST_REASSIGNED',
      summary: `Reassigned ${taskId} from ${task.agent_role} to ${roleId}`,
      reason: 'Operator specialist reassignment',
      details: { previousRole: task.agent_role, newRole: roleId },
      actor,
    });
    return { taskId, previousRole: task.agent_role, roleId };
  }

  public runPhase(phaseOrBatchId: string, actor = 'dashboard_operator') {
    const ctrl = this.getControlState();
    if (ctrl.mode === 'PAUSED') {
      return { action: 'PAUSED' as const, reason: 'Orchestrator is PAUSED; resume before running a phase' };
    }
    this.refreshAllDependencies();
    const disabledRows = this.db.prepare('SELECT role_id FROM role_configs WHERE enabled = 0').all() as { role_id: string }[];
    const disabledRoles = new Set(disabledRows.map((r) => r.role_id));

    const candidates = this.db.prepare(`
      SELECT t.* FROM tasks t
      JOIN batches b ON t.batch_id = b.id
      LEFT JOIN task_metadata m ON t.id = m.task_id
      WHERE (b.id = ? OR b.phase_id = ?)
        AND t.state IN ('IN_PROGRESS', 'TESTING', 'REVIEWING', 'INTEGRATED', 'READY')
        AND NOT EXISTS (SELECT 1 FROM blockers_decisions bd WHERE bd.task_id = t.id AND bd.status = 'OPEN')
      ORDER BY CASE WHEN t.state = 'READY' THEN 1 ELSE 0 END, COALESCE(m.priority, 50) DESC, t.created_at ASC
    `).all(phaseOrBatchId, phaseOrBatchId) as TaskEntity[];

    const eligible = candidates.find((t) => !disabledRoles.has(this.resolveDeveloperRole(t.agent_role)));
    if (!eligible) {
      return { action: 'IDLE' as const, reason: `No eligible tasks in ${phaseOrBatchId}` };
    }
    this.recordDecision({
      taskId: eligible.id,
      decisionType: 'PHASE_EXECUTION_TRIGGERED',
      summary: `Triggered phase execution for ${phaseOrBatchId} -> ${eligible.id}`,
      reason: 'Operator requested phase-level execution',
      details: { phaseOrBatchId },
      actor,
    });
    return this.stepTask(eligible.id);
  }

  public recordDecision(params: {
    taskId?: string | null;
    decisionType: OrchestratorDecisionType;
    summary: string;
    reason: string;
    details?: unknown;
    actor?: string;
  }): void {
    this.db.prepare(`
      INSERT INTO orchestrator_decisions (task_id, decision_type, summary, reason, details_json, actor, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(
      params.taskId ?? null,
      params.decisionType,
      params.summary,
      params.reason,
      JSON.stringify(params.details ?? {}),
      params.actor || 'autonomous_conductor',
      Date.now()
    );
  }

  public getQueueStatus() {
    this.refreshAllDependencies();
    const ctrl = this.getControlState();
    const wf = this.db.prepare('SELECT * FROM workflow_settings WHERE id = 1').get() as any;
    const inFlightCnt = (this.db.prepare("SELECT COUNT(*) as cnt FROM tasks WHERE state IN ('IN_PROGRESS', 'TESTING', 'REVIEWING', 'INTEGRATED')").get() as { cnt: number }).cnt;
    const locks = this.db.prepare('SELECT file_path, task_id FROM file_locks').all() as { file_path: string; task_id: string }[];
    const roleDisabledRows = this.db.prepare('SELECT role_id FROM role_configs WHERE enabled = 0').all() as { role_id: string }[];
    const disabledRoles = new Set(roleDisabledRows.map((r) => r.role_id));

    const tasks = this.db.prepare(`
      SELECT t.*, m.lifecycle_stage, m.priority, m.repo_root, m.target_files_json
      FROM tasks t
      LEFT JOIN task_metadata m ON t.id = m.task_id
      WHERE t.batch_id LIKE 'ASTRA-%' AND t.state != 'COMPLETED'
      ORDER BY COALESCE(m.priority, 50) DESC, t.created_at ASC
    `).all() as any[];

    return tasks.map((t) => {
      const targetFiles: string[] = t.target_files_json ? JSON.parse(t.target_files_json) : [];
      const openBlockers = (this.db.prepare("SELECT decision_id FROM blockers_decisions WHERE task_id = ? AND status = 'OPEN'").all(t.id) as { decision_id: string }[])
        .map((b) => b.decision_id);
      const unmetDeps = (this.db.prepare(`
        SELECT d.depends_on_task_id FROM task_dependencies d
        JOIN tasks ant ON d.depends_on_task_id = ant.id
        WHERE d.task_id = ? AND ant.state != 'COMPLETED'
      `).all(t.id) as { depends_on_task_id: string }[]).map((d) => d.depends_on_task_id);
      const fileConflicts = locks.filter((l) => l.task_id !== t.id && targetFiles.includes(l.file_path)).map((l) => `${l.file_path} (held by ${l.task_id})`);

      let eligibilityStatus = 'ELIGIBLE';
      let waitReason = 'Ready for specialist dispatch';

      if (t.state === 'SUSPENDED') {
        const quar = this.db.prepare("SELECT id FROM agent_executions WHERE task_id = ? AND cancellation_state = 'QUARANTINED' LIMIT 1").get(t.id);
        eligibilityStatus = quar ? 'QUARANTINED_WORKSPACE' : 'AWAITING_CANCELLATION';
        waitReason = quar
          ? 'Execution quarantined; worktree and file locks preserved until manual verification'
          : 'Cancellation requested; awaiting host termination confirmation';
      } else if (['IN_PROGRESS', 'TESTING', 'REVIEWING', 'INTEGRATED'].includes(t.state)) {
        eligibilityStatus = 'IN_FLIGHT';
        waitReason = `Currently executing at stage ${t.lifecycle_stage || t.state}`;
      } else if (t.state === 'FAILED') {
        eligibilityStatus = 'FAILED_MAX_RETRIES';
        waitReason = `Exceeded max_retries (${t.retry_count}/${t.max_retries})`;
      } else if (t.state === 'BLOCKED' || openBlockers.length > 0) {
        eligibilityStatus = 'BLOCKED_BY_DECISION';
        waitReason = openBlockers.length > 0 ? `Open decision(s): ${openBlockers.join(', ')}` : 'Task marked BLOCKED';
      } else if (unmetDeps.length > 0) {
        eligibilityStatus = 'BLOCKED_BY_DEPENDENCY';
        waitReason = `Waiting on dependencies: ${unmetDeps.join(', ')}`;
      } else if (fileConflicts.length > 0) {
        eligibilityStatus = 'BLOCKED_BY_FILE_LOCK';
        waitReason = `File lock conflict: ${fileConflicts.join('; ')}`;
      } else if (disabledRoles.has(this.resolveDeveloperRole(t.agent_role))) {
        eligibilityStatus = 'BLOCKED_BY_ROLE_DISABLED';
        waitReason = `Assigned specialist role (${this.resolveDeveloperRole(t.agent_role)}) is disabled`;
      } else if (ctrl.mode === 'PAUSED') {
        eligibilityStatus = 'BLOCKED_BY_PAUSED_MODE';
        waitReason = 'Orchestrator dispatches are PAUSED by operator';
      } else if (t.state === 'READY' && wf && inFlightCnt >= (wf.max_concurrent_tasks || 1)) {
        eligibilityStatus = 'BLOCKED_BY_CONCURRENCY_LIMIT';
        waitReason = `Waiting for concurrency slot (${inFlightCnt}/${wf.max_concurrent_tasks} in flight)`;
      } else if (t.state === 'VERIFIED') {
        eligibilityStatus = 'VERIFIED_AWAITING_GATES';
        waitReason = 'Verified; awaiting formal gate/integration pipeline';
      }

      return {
        taskId: t.id,
        title: t.title,
        batchId: t.batch_id,
        state: t.state,
        lifecycleStage: t.lifecycle_stage || 'DISCOVER',
        priority: t.priority ?? 50,
        eligibilityStatus,
        waitReason,
        unmetDeps,
        openBlockers,
        fileConflicts,
      };
    });
  }

  public getPendingDispatches() {
    const now = Date.now();
    const rows = this.db.prepare(`
      SELECT e.id as executionId, e.task_id as taskId, e.attempt_no as attemptNo, e.role_id as roleId,
             e.stage, e.started_at as startedAt, e.deadline_at as deadlineAt, e.dispatch_state as dispatchState,
             e.input_json as inputJson, t.title as taskTitle
      FROM agent_executions e
      LEFT JOIN tasks t ON e.task_id = t.id
      WHERE e.status = 'RUNNING'
        AND COALESCE(e.dispatch_state, 'AWAITING_HOST_DISPATCH') = 'AWAITING_HOST_DISPATCH'
        AND COALESCE(e.cancellation_state, 'NONE') = 'NONE'
      ORDER BY e.id DESC
    `).all() as any[];

    return rows.map((r) => {
      const inp = JSON.parse(r.inputJson || '{}');
      const timeoutMs = inp.timeoutMs || 120000;
      const deadlineAt = r.deadlineAt || (r.startedAt + timeoutMs);
      return {
        executionId: r.executionId,
        dispatchNonce: inp.dispatchNonce || null,
        taskId: r.taskId,
        taskTitle: r.taskTitle,
        attemptNo: r.attemptNo,
        roleId: r.roleId,
        stage: r.stage,
        workspacePath: inp.workspacePath || null,
        timeoutMs,
        startedAt: r.startedAt,
        deadlineAt,
        remainingMs: deadlineAt - now,
        dispatchState: 'PENDING_HOST_DISPATCH',
        rawDispatchState: r.dispatchState || 'AWAITING_HOST_DISPATCH',
      };
    });
  }

  public getActiveDispatches() {
    const now = Date.now();
    const rows = this.db.prepare(`
      SELECT e.id as executionId, e.task_id as taskId, e.attempt_no as attemptNo, e.role_id as roleId,
             e.stage, e.started_at as startedAt, e.deadline_at as deadlineAt, e.dispatch_state as dispatchState,
             e.host_conversation_id as hostConversationId, e.cancellation_state as cancellationState,
             e.recovery_reason as recoveryReason, e.input_json as inputJson, t.title as taskTitle
      FROM agent_executions e
      LEFT JOIN tasks t ON e.task_id = t.id
      WHERE e.status = 'RUNNING'
        AND e.dispatch_state = 'CONFIRMED_RUNNING'
        AND COALESCE(e.cancellation_state, 'NONE') != 'QUARANTINED'
      ORDER BY e.id DESC
    `).all() as any[];

    return rows.map((r) => {
      const inp = JSON.parse(r.inputJson || '{}');
      const timeoutMs = inp.timeoutMs || 120000;
      const deadlineAt = r.deadlineAt || (r.startedAt + timeoutMs);
      return {
        executionId: r.executionId,
        dispatchNonce: inp.dispatchNonce || null,
        taskId: r.taskId,
        taskTitle: r.taskTitle,
        attemptNo: r.attemptNo,
        roleId: r.roleId,
        stage: r.stage,
        workspacePath: inp.workspacePath || null,
        timeoutMs,
        startedAt: r.startedAt,
        deadlineAt,
        remainingMs: deadlineAt - now,
        timedOut: now > deadlineAt,
        dispatchState: r.dispatchState,
        hostConversationId: r.hostConversationId || null,
        cancellationState: r.cancellationState || 'NONE',
        recoveryReason: r.recoveryReason || null,
      };
    });
  }

  public getQuarantinedExecutions() {
    const rows = this.db.prepare(`
      SELECT e.id as executionId, e.task_id as taskId, e.attempt_no as attemptNo, e.role_id as roleId,
             e.stage, e.started_at as startedAt, e.deadline_at as deadlineAt, e.dispatch_state as dispatchState,
             e.host_conversation_id as hostConversationId, e.cancellation_state as cancellationState,
             e.recovery_reason as recoveryReason, t.title as taskTitle, t.workspace_path as workspacePath,
             (SELECT COUNT(*) FROM file_locks fl WHERE fl.task_id = e.task_id) as heldLocksCount
      FROM agent_executions e
      LEFT JOIN tasks t ON e.task_id = t.id
      WHERE e.cancellation_state = 'QUARANTINED'
         OR e.dispatch_state = 'UNCONFIRMED_HOST_LAUNCH'
         OR e.cancellation_state = 'CANCEL_REQUESTED'
      ORDER BY e.id DESC
    `).all() as any[];
    return rows;
  }

  public recordSupervisorHeartbeat(params: {
    supervisorId: string;
    activeConversationIds: string[];
    pid?: number | null;
    hostInfo?: Record<string, unknown>;
    status?: 'ACTIVE' | 'STOPPED';
  }) {
    const now = Date.now();
    const status = params.status === 'STOPPED' ? 'STOPPED' : 'ACTIVE';
    this.db.prepare(`
      INSERT INTO supervisor_heartbeats (
        supervisor_id, status, active_conversation_ids_json, pid, host_info_json, last_heartbeat_at, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(supervisor_id) DO UPDATE SET
        status = excluded.status,
        active_conversation_ids_json = excluded.active_conversation_ids_json,
        pid = excluded.pid,
        host_info_json = excluded.host_info_json,
        last_heartbeat_at = excluded.last_heartbeat_at
    `).run(
      params.supervisorId,
      status,
      JSON.stringify(params.activeConversationIds || []),
      params.pid ?? null,
      JSON.stringify(params.hostInfo || {}),
      now,
      now
    );
    return this.getSupervisorHealth();
  }

  public getSupervisorHealth(staleThresholdMs = 45000) {
    const now = Date.now();
    const rows = this.db.prepare('SELECT * FROM supervisor_heartbeats ORDER BY last_heartbeat_at DESC').all() as any[];
    const pendingCount = this.getPendingDispatches().length;
    const active = this.getActiveDispatches();
    const quarantined = this.getQuarantinedExecutions();
    const wf = this.db.prepare('SELECT max_concurrent_tasks FROM workflow_settings WHERE id = 1').get() as { max_concurrent_tasks: number } | undefined;

    const supervisors = rows.map((r) => {
      const ageMs = now - r.last_heartbeat_at;
      const isStale = r.status === 'ACTIVE' && ageMs > staleThresholdMs;
      return {
        supervisorId: r.supervisor_id,
        status: isStale ? 'STALLED' : r.status,
        rawStatus: r.status,
        stale: isStale,
        ageMs,
        lastHeartbeatAt: r.last_heartbeat_at,
        pid: r.pid,
        activeConversationIds: JSON.parse(r.active_conversation_ids_json || '[]') as string[],
        hostInfo: JSON.parse(r.host_info_json || '{}'),
      };
    });

    const activeSupervisors = supervisors.filter((s) => s.status === 'ACTIVE');
    const stalledSupervisors = supervisors.filter((s) => s.status === 'STALLED');
    let overallStatus: 'ACTIVE' | 'STALLED' | 'STOPPED' | 'NONE' = 'NONE';
    if (activeSupervisors.length > 0) overallStatus = 'ACTIVE';
    else if (stalledSupervisors.length > 0) overallStatus = 'STALLED';
    else if (supervisors.length > 0) overallStatus = 'STOPPED';

    const latest = supervisors[0] || null;
    return {
      status: overallStatus,
      staleThresholdMs,
      lastHeartbeatAt: latest?.lastHeartbeatAt || null,
      lastHeartbeatAgeMs: latest?.ageMs ?? null,
      stalledCount: stalledSupervisors.length,
      pendingCount,
      activeCount: active.length,
      quarantinedCount: quarantined.length,
      maxConcurrentTasks: wf?.max_concurrent_tasks || 1,
      supervisors,
    };
  }

  public refreshAllDependencies(): void {
    const batches = this.db.prepare('SELECT id FROM batches').all() as { id: string }[];
    for (const b of batches) {
      this.engine.refreshPendingTasks(b.id);
    }
  }

  /**
   * Read-only evaluation and ranking via the shared PriorityEngine.
   */
  public getPriorityEvaluation(): PriorityEvaluationReport {
    this.refreshAllDependencies();
    return this.priorityEngine.evaluate();
  }

  /**
   * Explicitly evaluate and append an auditable snapshot to priority_evaluations & orchestrator_decisions.
   */
  public evaluateAndRecordPriority(actor = 'dashboard_operator'): PriorityEvaluationReport {
    const report = this.getPriorityEvaluation();
    const evalId = this.priorityEngine.recordSnapshot(report, actor);
    this.recordDecision({
      taskId: report.recommendedNext?.taskId || null,
      decisionType: 'ELIGIBILITY_EVALUATED',
      summary: report.recommendedNext
        ? `Priority Engine recommended ${report.recommendedNext.taskId} (score ${report.recommendedNext.score?.totalScore ?? 0})`
        : 'Priority Engine found no eligible READY work',
      reason: report.recommendedNext
        ? report.recommendedNext.explanation.join('; ')
        : 'All remaining tasks are in-flight, blocked, completed, or verified',
      details: { evalId, changesSincePrevious: report.changesSincePrevious },
      actor,
    });
    return report;
  }

  /**
   * Revalidate eligibility atomically and dispatch the recommended milestone.
   * Respects PAUSED / STOP_AFTER_CURRENT, rejects stale/invalidated expectations,
   * and prevents concurrent duplicate dispatch.
   */
  public startRecommended(expectedTaskId?: string, actor = 'dashboard_operator'): {
    started: boolean;
    action: string;
    taskId?: string;
    reason?: string;
    directive?: HostStepDirective;
    evaluation?: PriorityEvaluationReport;
  } {
    const ctrl = this.getControlState();
    if (ctrl.mode === 'PAUSED' || ctrl.mode === 'STOP_AFTER_CURRENT') {
      return {
        started: false,
        action: 'PAUSED',
        reason: `Orchestrator control mode is ${ctrl.mode}; resume to RUNNING before starting recommended work`,
      };
    }

    this.adapter.recoverInterruptedExecutions();
    const report = this.getPriorityEvaluation();
    const candidate = expectedTaskId
      ? report.rankedEligible.find((c) => c.taskId === expectedTaskId) || null
      : report.recommendedNext;

    if (!candidate) {
      const blockedMatch = expectedTaskId
        ? [
            ...report.inFlight,
            ...report.blockedAndDeferred.humanDecisions,
            ...report.blockedAndDeferred.dependencies,
            ...report.blockedAndDeferred.roleDisabled,
            ...report.blockedAndDeferred.fileAndDirtyConflicts,
            ...report.blockedAndDeferred.quarantinedOrCancelling,
            ...report.blockedAndDeferred.failed,
            ...report.blockedAndDeferred.verifiedAwaitingGates,
          ].find((c) => c.taskId === expectedTaskId)
        : null;
      return {
        started: false,
        action: 'INVALIDATED',
        taskId: expectedTaskId,
        reason: blockedMatch
          ? `Expected recommendation ${expectedTaskId} is no longer eligible (${blockedMatch.eligibility}: ${blockedMatch.reason})`
          : expectedTaskId
            ? `Expected recommendation ${expectedTaskId} is not eligible for dispatch`
            : 'No eligible READY milestone available',
        evaluation: report,
      };
    }

    if (report.availableSlots <= 0) {
      return {
        started: false,
        action: 'CONCURRENCY_LIMIT',
        taskId: candidate.taskId,
        reason: `Concurrency limit (${report.maxConcurrentTasks}) reached with ${report.inFlightCount} in-flight task(s)`,
        evaluation: report,
      };
    }

    // Atomic SQLite claim check to prevent duplicate dispatch under simultaneous requests
    const claimTx = this.db.transaction(() => {
      const row = this.db.prepare('SELECT state, dispatch_nonce FROM tasks WHERE id = ?').get(candidate.taskId) as {
        state: string;
        dispatch_nonce: string | null;
      } | undefined;
      if (!row || row.state !== 'READY' || row.dispatch_nonce) {
        return { claimed: false, reason: `Task ${candidate.taskId} already claimed or no longer READY (state=${row?.state})` };
      }
      const running = this.db.prepare("SELECT id FROM agent_executions WHERE task_id = ? AND status = 'RUNNING' LIMIT 1").get(candidate.taskId);
      if (running) {
        return { claimed: false, reason: `Task ${candidate.taskId} already has a RUNNING execution` };
      }
      return { claimed: true };
    });

    const claim = claimTx.immediate();
    if (!claim.claimed) {
      return { started: false, action: 'ALREADY_CLAIMED', taskId: candidate.taskId, reason: claim.reason, evaluation: report };
    }

    this.priorityEngine.recordSnapshot(report, actor);
    this.recordDecision({
      taskId: candidate.taskId,
      decisionType: 'TASK_SELECTED',
      summary: `Selected recommended task ${candidate.taskId} (score ${candidate.score?.totalScore ?? 0})`,
      reason: candidate.explanation.join('; '),
      details: { score: candidate.score, unknownInputs: candidate.unknownInputs },
      actor,
    });

    const directive = this.stepTask(candidate.taskId);
    return {
      started: directive.action === 'INVOKE_SUBAGENT',
      action: directive.action,
      taskId: candidate.taskId,
      reason: directive.reason,
      directive,
      evaluation: report,
    };
  }

  /**
   * Select the next eligible task across all active batches using PriorityEngine.
   * Prioritizes in-flight tasks first unless preferNewReady is true.
   */
  public selectNextEligibleTask(preferNewReady = false): TaskEntity | null {
    this.adapter.recoverInterruptedExecutions();
    this.refreshAllDependencies();
    const disabledRows = this.db.prepare('SELECT role_id FROM role_configs WHERE enabled = 0').all() as { role_id: string }[];
    const disabledRoles = new Set(disabledRows.map((r) => r.role_id));

    if (!preferNewReady) {
      const inFlightList = this.db.prepare(`
        SELECT t.* FROM tasks t
        LEFT JOIN task_metadata m ON t.id = m.task_id
        WHERE t.state IN ('IN_PROGRESS', 'TESTING', 'REVIEWING', 'INTEGRATED')
          AND NOT EXISTS (SELECT 1 FROM blockers_decisions b WHERE b.task_id = t.id AND b.status = 'OPEN')
        ORDER BY COALESCE(m.priority, 50) DESC, t.updated_at ASC
      `).all() as TaskEntity[];
      const eligibleInFlight = inFlightList.find((t) => !disabledRoles.has(this.resolveDeveloperRole(t.agent_role)));
      if (eligibleInFlight) return eligibleInFlight;
    }

    const report = this.priorityEngine.evaluate();
    if (!report.recommendedNext) return null;
    return this.db.prepare('SELECT * FROM tasks WHERE id = ?').get(report.recommendedNext.taskId) as TaskEntity | null;
  }

  /**
   * Multi-slot dependency-, lock-, and dirty-aware scheduler.
   * Dispatches up to max_concurrent_tasks non-conflicting tasks without mutating skipped tasks.
   */
  public stepAvailableSlots(maxSlotsOverride?: number): {
    directives: HostStepDirective[];
    skipped: { taskId: string; reason: string }[];
  } {
    this.adapter.recoverInterruptedExecutions();
    const ctrl = this.getControlState();
    if (ctrl.mode === 'PAUSED') {
      return { directives: [{ action: 'PAUSED', reason: 'Orchestrator dispatches are PAUSED by operator' }], skipped: [] };
    }
    this.refreshAllDependencies();

    const wf = this.db.prepare('SELECT max_concurrent_tasks, autonomy_mode FROM workflow_settings WHERE id = 1').get() as {
      max_concurrent_tasks: number;
      autonomy_mode: string;
    } | undefined;
    const maxSlots = Math.max(1, maxSlotsOverride ?? wf?.max_concurrent_tasks ?? 1);

    const inFlightRows = this.db.prepare(
      "SELECT id FROM tasks WHERE state IN ('IN_PROGRESS', 'TESTING', 'REVIEWING', 'INTEGRATED')"
    ).all() as { id: string }[];
    const runningExecTasks = new Set(
      (this.db.prepare("SELECT DISTINCT task_id FROM agent_executions WHERE status = 'RUNNING'").all() as { task_id: string }[]).map((r) => r.task_id)
    );
    const activeLocks = new Set(
      (this.db.prepare('SELECT file_path FROM file_locks').all() as { file_path: string }[]).map((l) => l.file_path)
    );
    const disabledRoles = new Set(
      (this.db.prepare('SELECT role_id FROM role_configs WHERE enabled = 0').all() as { role_id: string }[]).map((r) => r.role_id)
    );

    const directives: HostStepDirective[] = [];
    const skipped: { taskId: string; reason: string }[] = [];
    let availableSlots = Math.max(0, maxSlots - inFlightRows.length);

    // 1. Advance any in-flight task that does not currently have a RUNNING execution
    for (const row of inFlightRows) {
      if (runningExecTasks.has(row.id)) continue;
      const d = this.stepTask(row.id);
      directives.push(d);
    }

    if (availableSlots <= 0) {
      return { directives, skipped };
    }

    // 2. Schedule non-conflicting READY tasks ordered by shared PriorityEngine
    const evalReport = this.priorityEngine.evaluate();
    for (const c of [
      ...evalReport.blockedAndDeferred.humanDecisions,
      ...evalReport.blockedAndDeferred.dependencies,
      ...evalReport.blockedAndDeferred.roleDisabled,
      ...evalReport.blockedAndDeferred.fileAndDirtyConflicts,
    ]) {
      skipped.push({ taskId: c.taskId, reason: c.reason });
    }

    for (const cand of evalReport.rankedEligible) {
      if (availableSlots <= 0) break;

      const conflictingFile = cand.targetFiles.find((tf) => activeLocks.has(tf));
      if (conflictingFile) {
        const reason = `File lock / target overlap on ${conflictingFile}`;
        skipped.push({ taskId: cand.taskId, reason });
        this.recordDecision({
          taskId: cand.taskId,
          decisionType: 'ELIGIBILITY_EVALUATED',
          summary: `Skipped ${cand.taskId} in batch scheduling due to file overlap`,
          reason,
          details: { conflictingFile },
        });
        continue;
      }

      const d = this.stepTask(cand.taskId);
      directives.push(d);
      if (d.action === 'INVOKE_SUBAGENT') {
        for (const tf of cand.targetFiles) activeLocks.add(tf);
        availableSlots -= 1;
      }
    }

    if (directives.length > 0) {
      this.recordDecision({
        decisionType: 'BATCH_DISPATCHED',
        summary: `Scheduled ${directives.filter((d) => d.action === 'INVOKE_SUBAGENT').length} concurrent slot(s)`,
        reason: `max_concurrent_tasks=${maxSlots}, skipped=${skipped.length}`,
        details: { taskIds: directives.map((d) => d.taskId).filter(Boolean), skipped },
      });
    }

    return { directives, skipped };
  }

  private prepareOrResumeDispatch(
    taskId: string,
    roleId: RoleId,
    stage: LifecycleStage,
    workspacePath: string | null
  ): AgentDispatchPacket {
    const active = this.db.prepare(
      "SELECT input_json FROM agent_executions WHERE task_id = ? AND stage = ? AND status = 'RUNNING' ORDER BY id DESC LIMIT 1"
    ).get(taskId, stage) as { input_json: string } | undefined;
    if (active) {
      return JSON.parse(active.input_json) as AgentDispatchPacket;
    }
    return this.adapter.prepareDispatch({ taskId, roleId, stage, workspacePath });
  }

  /**
   * Advance a task (or the next eligible task) by one autonomous orchestrator step.
   */
  public stepTask(requestedTaskId?: string): HostStepDirective {
    this.adapter.recoverInterruptedExecutions();
    const ctrl = this.getControlState();
    if (ctrl.mode === 'PAUSED') {
      return { action: 'PAUSED', reason: 'Orchestrator dispatches are PAUSED by operator' };
    }

    const wf = this.db.prepare('SELECT * FROM workflow_settings WHERE id = 1').get() as any;

    const task = requestedTaskId
      ? (this.db.prepare('SELECT * FROM tasks WHERE id = ?').get(requestedTaskId) as TaskEntity | undefined)
      : this.selectNextEligibleTask();

    if (!task) {
      return { action: 'IDLE', reason: 'No eligible READY or IN_PROGRESS tasks available' };
    }

    if (wf?.autonomy_mode === 'SUPERVISED' && !requestedTaskId && task.state === 'READY') {
      this.recordDecision({
        taskId: task.id,
        decisionType: 'PAUSED_OR_BLOCKED',
        summary: `Paused before starting ${task.id} (SUPERVISED mode)`,
        reason: 'SUPERVISED autonomy mode requires explicit operator task start',
      });
      return { action: 'PAUSED', taskId: task.id, reason: 'SUPERVISED mode requires explicit operator task start' };
    }

    if (wf && task.state === 'READY') {
      const inFlightCnt = (this.db.prepare("SELECT COUNT(*) as cnt FROM tasks WHERE state IN ('IN_PROGRESS', 'TESTING', 'REVIEWING', 'INTEGRATED')").get() as { cnt: number }).cnt;
      if (inFlightCnt >= (wf.max_concurrent_tasks || 1)) {
        return { action: 'PAUSED', taskId: task.id, reason: `Concurrency limit (${wf.max_concurrent_tasks}) reached` };
      }
      if (task.max_retries !== wf.max_retries) {
        this.db.prepare('UPDATE tasks SET max_retries = ?, updated_at = ? WHERE id = ?').run(wf.max_retries, Date.now(), task.id);
      }
    }

    if (ctrl.mode === 'STOP_AFTER_CURRENT' && ctrl.active_task_id && ctrl.active_task_id !== task.id && task.state === 'READY') {
      this.setControlMode('PAUSED', 'stop_after_current_guard');
      this.recordDecision({
        taskId: task.id,
        decisionType: 'PAUSED_OR_BLOCKED',
        summary: `Stopped after ${ctrl.active_task_id}`,
        reason: 'STOP_AFTER_CURRENT policy triggered before starting next task',
      });
      return { action: 'PAUSED', reason: `Stopped after completing ${ctrl.active_task_id}` };
    }

    this.db.prepare('UPDATE orchestrator_control SET active_task_id = ?, updated_at = ? WHERE id = 1')
      .run(task.id, Date.now());

    if (task.state === 'BLOCKED') {
      return { action: 'BLOCKED', taskId: task.id, reason: 'Task is BLOCKED pending governance/ADR resolution' };
    }
    if (task.state === 'FAILED') {
      return { action: 'TASK_FAILED', taskId: task.id, reason: 'Task exceeded max_retries and is FAILED' };
    }
    if (task.state === 'COMPLETED') {
      const next = this.selectNextEligibleTask(true);
      return { action: 'TASK_COMPLETED', taskId: task.id, gates: this.runner.evaluateGates(task.id), nextEligibleTaskId: next?.id || null };
    }

    const openBlockers = this.db.prepare("SELECT COUNT(*) as cnt FROM blockers_decisions WHERE task_id = ? AND status = 'OPEN'").get(task.id) as { cnt: number };
    if (openBlockers.cnt > 0) {
      this.engine.updateTaskState(task.id, 'BLOCKED');
      this.recordDecision({
        taskId: task.id,
        decisionType: 'PAUSED_OR_BLOCKED',
        summary: `Blocked ${task.id} due to ${openBlockers.cnt} open decision(s)`,
        reason: 'Open entries in blockers_decisions prevent dispatch',
      });
      return { action: 'BLOCKED', taskId: task.id, reason: `${openBlockers.cnt} open decision blocker(s)` };
    }

    const meta = this.db.prepare('SELECT * FROM task_metadata WHERE task_id = ?').get(task.id) as any;
    const repoRoot: string = meta?.repo_root || process.cwd();
    let stage: LifecycleStage = (meta?.lifecycle_stage as LifecycleStage) || 'DISCOVER';
    const targetFiles: string[] = meta ? JSON.parse(meta.target_files_json || '[]') : [];

    // Dirty-file overlap check: block execution before worktree creation or dispatch
    const dirtyCheck = this.workspaceMgr.checkDirtyOverlap(targetFiles, repoRoot);
    if (dirtyCheck.hasOverlap) {
      const sortedFiles = [...dirtyCheck.overlappingFiles].sort();
      const reason = `DIRTY_WORKTREE_OVERLAP: Target file(s) have uncommitted/untracked changes in ${repoRoot}: ${sortedFiles.join(', ')}`;
      const lastDecision = this.db.prepare(
        'SELECT decision_type, reason FROM orchestrator_decisions WHERE task_id = ? ORDER BY id DESC LIMIT 1'
      ).get(task.id) as { decision_type: string; reason: string } | undefined;
      if (!(lastDecision && lastDecision.decision_type === 'DIRTY_OVERLAP_DETECTED' && lastDecision.reason === reason)) {
        this.recordDecision({
          taskId: task.id,
          decisionType: 'DIRTY_OVERLAP_DETECTED',
          summary: `Blocked ${task.id} due to dirty-file overlap in ${repoRoot}`,
          reason,
          details: { overlappingFiles: sortedFiles },
        });
      }
      return {
        action: 'BLOCKED',
        taskId: task.id,
        dirtyOverlapWarning: sortedFiles,
        reason,
      };
    }

    if (targetFiles.length > 0) {
      const lockRes = this.runner.acquireFileLocks(task.id, (task.agent_role as RoleId) || 'frontend_developer', targetFiles);
      if (!lockRes.acquired) {
        this.recordDecision({
          taskId: task.id,
          decisionType: 'PAUSED_OR_BLOCKED',
          summary: `Blocked ${task.id} on file lock conflict`,
          reason: lockRes.conflict || 'File lock conflict',
        });
        return { action: 'BLOCKED', taskId: task.id, reason: lockRes.conflict || 'File lock conflict' };
      }
    }

    // Ensure isolated worktree exists for implementation/testing
    let workspacePath = task.workspace_path;
    if (!workspacePath) {
      try {
        workspacePath = this.workspaceMgr.createWorktree(task.id, repoRoot);
      } catch (err) {
        this.runner.releaseFileLocks(task.id);
        throw err;
      }
      this.engine.updateTaskState(task.id, task.state === 'READY' ? 'IN_PROGRESS' : task.state, { workspacePath });
      this.recordDecision({
        taskId: task.id,
        decisionType: 'TASK_SELECTED',
        summary: `Selected ${task.id} and created isolated worktree`,
        reason: requestedTaskId ? 'Explicitly requested by operator' : 'Highest-priority eligible task in DAG',
        details: { workspacePath, stage },
      });
    }

    const safeDispatch = (roleId: RoleId, dispatchStage: LifecycleStage, subagentType: AntigravitySubagentType, wsPath: string | null): HostStepDirective => {
      try {
        const packet = this.prepareOrResumeDispatch(task.id, roleId, dispatchStage, wsPath);
        this.recordDecision({
          taskId: task.id,
          decisionType: 'SPECIALIST_ASSIGNED',
          summary: `Assigned ${roleId} for ${task.id} (${dispatchStage})`,
          reason: `Lifecycle stage ${dispatchStage} requires ${roleId}`,
          details: { dispatchNonce: packet.dispatchNonce, attemptNo: packet.attemptNo },
        });
        return {
          action: 'INVOKE_SUBAGENT',
          taskId: task.id,
          lifecycleStage: dispatchStage,
          subagentType,
          packet,
          ...(dirtyCheck.hasOverlap ? { dirtyOverlapWarning: dirtyCheck.overlappingFiles } : {}),
        };
      } catch (err: any) {
        if (err.message && err.message.startsWith('ROLE_DISABLED:')) {
          this.recordDecision({
            taskId: task.id,
            decisionType: 'ROLE_DISABLED_BLOCKED',
            summary: `Paused ${task.id}: role ${roleId} is disabled`,
            reason: err.message,
          });
          return { action: 'PAUSED', taskId: task.id, reason: err.message };
        }
        throw err;
      }
    };

    if (stage === 'DISCOVER' || stage === 'AUDIT') {
      this.runner.setLifecycleStage(task.id, 'AUDIT');
      return safeDispatch('codebase_auditor', 'AUDIT', 'research', workspacePath);
    }

    if (stage === 'PLAN' || stage === 'DESIGN' || stage === 'REVIEW_PLAN' || stage === 'ASSIGN' || stage === 'IMPLEMENT') {
      this.runner.setLifecycleStage(task.id, 'IMPLEMENT');
      this.engine.updateTaskState(task.id, 'IN_PROGRESS');
      const devRole = this.resolveDeveloperRole(task.agent_role);
      return safeDispatch(devRole, 'IMPLEMENT', 'astra-developer', workspacePath);
    }

    if (stage === 'TEST') {
      this.engine.updateTaskState(task.id, 'TESTING');
      return safeDispatch('qa_engineer', 'TEST', 'astra-qa-engineer', workspacePath);
    }

    if (stage === 'INDEPENDENT_REVIEW') {
      this.engine.updateTaskState(task.id, 'REVIEWING');
      const gates = this.runner.evaluateGates(task.id);
      if (!gates.codeReviewApproved) {
        return safeDispatch('code_reviewer', 'INDEPENDENT_REVIEW', 'astra-code-reviewer', workspacePath);
      }
      if (!gates.designReviewApproved) {
        return safeDispatch('design_reviewer', 'INDEPENDENT_REVIEW', 'astra-code-reviewer', workspacePath);
      }
      if (!gates.securityReviewApproved) {
        return safeDispatch('security_auditor', 'INDEPENDENT_REVIEW', 'astra-security-auditor', workspacePath);
      }
      this.runner.setLifecycleStage(task.id, 'INTEGRATE');
      stage = 'INTEGRATE';
    }

    if (stage === 'INTEGRATE') {
      const exported = this.workspaceMgr.exportPatch(task.id, workspacePath);
      const intRes = this.runner.integratePatch(task.id, exported.patchPath, exported.filesChanged, repoRoot);
      if (!intRes.integrated) {
        const cycle = this.runner.triggerCorrectionCycle(task.id, `Integration failed: ${intRes.error}`);
        if (cycle.escalated) {
          return { action: 'TASK_FAILED', taskId: task.id, reason: intRes.error };
        }
        return this.stepTask(task.id);
      }
      stage = 'REGRESSION_TEST';
    }

    if (stage === 'REGRESSION_TEST') {
      const gates = this.runner.evaluateGates(task.id);
      if (gates.readyForCompletion) {
        const completed = this.runner.completeTaskWithGates(task.id);
        if (completed.completed) {
          this.workspaceMgr.removeWorktree(workspacePath, repoRoot);
          this.runner.logGovernanceEvent(task.batch_id, task.id, 'MILESTONE_COMPLETED', 'engineering_manager', { gates: completed.gates });
          const ctrlAfter = this.getControlState();
          if (ctrlAfter.mode === 'STOP_AFTER_CURRENT') {
            this.setControlMode('PAUSED', 'stop_after_current');
            this.db.prepare('UPDATE orchestrator_control SET active_task_id = NULL, updated_at = ? WHERE id = 1').run(Date.now());
            return { action: 'TASK_COMPLETED', taskId: task.id, lifecycleStage: 'COMPLETED', gates: completed.gates, nextEligibleTaskId: null };
          }
          const next = this.selectNextEligibleTask(true);
          this.db.prepare('UPDATE orchestrator_control SET active_task_id = ?, updated_at = ? WHERE id = 1').run(next?.id || null, Date.now());
          return { action: 'TASK_COMPLETED', taskId: task.id, lifecycleStage: 'COMPLETED', gates: completed.gates, nextEligibleTaskId: next?.id || null };
        }
      }
      if (
        gates.integrated &&
        gates.regressionPassed &&
        gates.physicalDeviceRequired &&
        !gates.physicalDevicePassed &&
        gates.missingGates.length === 1
      ) {
        this.engine.updateTaskState(task.id, 'VERIFIED');
        this.recordDecision({
          taskId: task.id,
          decisionType: 'PHYSICAL_DEVICE_GATE_BLOCKED',
          summary: `Task ${task.id} VERIFIED; awaiting physical-device verification before COMPLETED`,
          reason: 'Authoritative ASTRA Plan requires physical-device verification evidence',
          details: { missingGates: gates.missingGates },
        });
        return {
          action: 'BLOCKED',
          taskId: task.id,
          lifecycleStage: 'REGRESSION_TEST',
          gates,
          reason: 'PHYSICAL_DEVICE_VERIFICATION required before COMPLETED',
        };
      }
      const packet = this.prepareOrResumeDispatch(task.id, 'qa_engineer', 'REGRESSION_TEST', repoRoot);
      return { action: 'INVOKE_SUBAGENT', taskId: task.id, lifecycleStage: 'REGRESSION_TEST', subagentType: 'astra-qa-engineer', packet };
    }

    return { action: 'IDLE', taskId: task.id, reason: `Unhandled stage ${stage}` };
  }

  /**
   * Process a real subagent result, update QA/Review/Correction state, and return the next autonomous directive.
   */
  public submitResult(submission: HostSubagentSubmission): HostStepDirective {
    const completion = this.adapter.completeDispatch(submission);
    const { taskId, stage, timedOut } = completion;
    const task = this.db.prepare('SELECT * FROM tasks WHERE id = ?').get(taskId) as TaskEntity;
    const meta = this.db.prepare('SELECT * FROM task_metadata WHERE task_id = ?').get(taskId) as any;
    const repoRoot: string = meta?.repo_root || process.cwd();
    const attemptNo = (task.retry_count || 0) + 1;

    if (timedOut || !submission.succeeded) {
      if (stage === 'TEST' || stage === 'REGRESSION_TEST') {
        this.runner.recordTestReport({
          taskId,
          attemptNo,
          qaRole: 'qa_engineer',
          command: submission.command || submission.testResults?.command || 'qa_execution',
          passed: false,
          totalCases: submission.totalCases ?? 1,
          failedCases: submission.failedCases ?? 1,
          outputSummary: submission.testResults?.summary || submission.workPerformed,
        });
      } else {
        this.runner.triggerCorrectionCycle(taskId, `${stage} failed/timedOut: ${submission.outstandingIssues.join('; ') || submission.workPerformed}`);
      }
      return this.stepTask(taskId);
    }

    switch (stage) {
      case 'AUDIT': {
        this.runner.setLifecycleStage(taskId, 'IMPLEMENT');
        this.engine.updateTaskState(taskId, 'IN_PROGRESS');
        break;
      }
      case 'IMPLEMENT': {
        if (task.workspace_path) {
          const exported = this.workspaceMgr.exportPatch(taskId, task.workspace_path);
          this.engine.updateTaskState(taskId, 'TESTING', { patchPath: exported.patchPath });
        } else {
          this.engine.updateTaskState(taskId, 'TESTING');
        }
        this.runner.setLifecycleStage(taskId, 'TEST');
        break;
      }
      case 'TEST': {
        const qaPassed = submission.testResults ? Boolean(submission.testResults.passed) : true;
        this.runner.recordTestReport({
          taskId,
          attemptNo,
          qaRole: 'qa_engineer',
          command: submission.command || submission.testResults?.command || 'vitest/build',
          passed: qaPassed,
          totalCases: submission.totalCases ?? (qaPassed ? 1 : 1),
          failedCases: submission.failedCases ?? (qaPassed ? 0 : 1),
          outputSummary: submission.testResults?.summary || submission.workPerformed,
        });
        if (qaPassed) {
          this.runner.setLifecycleStage(taskId, 'INDEPENDENT_REVIEW');
          this.engine.updateTaskState(taskId, 'REVIEWING');
        }
        break;
      }
      case 'INDEPENDENT_REVIEW': {
        const gateType = submission.gateType || (
          submission.roleId === 'security_auditor' ? 'SECURITY' :
          submission.roleId === 'design_reviewer' ? 'DESIGN' : 'CODE'
        );
        const verdict = submission.verdict || (submission.succeeded ? 'APPROVED' : 'CHANGES_REQUESTED');
        this.runner.recordReviewFinding({
          taskId,
          attemptNo,
          reviewerRole: submission.roleId,
          gateType,
          verdict,
          findings: submission.outstandingIssues.length > 0 ? submission.outstandingIssues : [submission.workPerformed],
        });
        if (verdict === 'APPROVED') {
          const gates = this.runner.evaluateGates(taskId);
          if (gates.codeReviewApproved && gates.designReviewApproved && gates.securityReviewApproved) {
            this.runner.setLifecycleStage(taskId, 'INTEGRATE');
          }
        }
        break;
      }
      case 'REGRESSION_TEST': {
        const regPassed = submission.testResults ? Boolean(submission.testResults.passed) : true;
        this.runner.recordTestReport({
          taskId,
          attemptNo,
          qaRole: 'qa_engineer',
          command: submission.command || submission.testResults?.command || 'post_integration_regression',
          passed: regPassed,
          totalCases: submission.totalCases ?? 1,
          failedCases: submission.failedCases ?? (regPassed ? 0 : 1),
          outputSummary: submission.testResults?.summary || submission.workPerformed,
        });
        if (regPassed) {
          const comp = this.runner.completeTaskWithGates(taskId);
          if (comp.completed && task.workspace_path) {
            this.workspaceMgr.removeWorktree(task.workspace_path, repoRoot);
          }
        }
        break;
      }
      default:
        break;
    }

    return this.stepTask(taskId);
  }

  private resolveDeveloperRole(role?: string): RoleId {
    return resolveDeveloperRole(role);
  }
}
