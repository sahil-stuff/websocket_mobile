import path from 'path';
import Database from 'better-sqlite3';
import { getDatabase } from './db';
import { WorkspaceManager } from './workspaceManager';
import { resolveDeveloperRole } from './roleRegistry';

export type EligibilityCategory =
  | 'ELIGIBLE'
  | 'IN_FLIGHT'
  | 'BLOCKED_BY_DECISION'
  | 'BLOCKED_BY_DEPENDENCY'
  | 'BLOCKED_BY_ROLE_DISABLED'
  | 'BLOCKED_BY_FILE_LOCK'
  | 'BLOCKED_BY_DIRTY_OVERLAP'
  | 'QUARANTINED_WORKSPACE'
  | 'AWAITING_CANCELLATION'
  | 'FAILED_MAX_RETRIES'
  | 'VERIFIED_AWAITING_GATES'
  | 'COMPLETED';

export interface ScoreBreakdown {
  phaseImpact: number;
  criticalPathFanOut: number;
  severityRisk: number;
  normalizedOperatorPriority: number;
  unblockedPromotion: number;
  complexityAdjustment: number;
  totalScore: number;
}

export interface RankedCandidate {
  taskId: string;
  batchId: string;
  phaseId: string;
  title: string;
  state: string;
  lifecycleStage: string;
  agentRole: string;
  resolvedRole: string;
  riskLevel: string | null;
  operatorPriority: number;
  targetFiles: string[];
  normalizedTargetFiles: string[];
  repoRoot: string;
  dependencies: string[];
  transitiveDependentsCount: number;
  requiresPhysicalDevice: boolean;
  eligibility: EligibilityCategory;
  reason: string;
  score: ScoreBreakdown | null;
  unknownInputs: string[];
  explanation: string[];
}

export interface ParallelOpportunity {
  taskIds: string[];
  safeToDispatchNow: boolean;
  reason: string;
}

export interface PriorityEvaluationReport {
  evaluatedAt: number;
  controlMode: string;
  maxConcurrentTasks: number;
  inFlightCount: number;
  availableSlots: number;
  recommendedNext: RankedCandidate | null;
  rankedEligible: RankedCandidate[];
  inFlight: RankedCandidate[];
  blockedAndDeferred: {
    humanDecisions: RankedCandidate[];
    dependencies: RankedCandidate[];
    roleDisabled: RankedCandidate[];
    fileAndDirtyConflicts: RankedCandidate[];
    quarantinedOrCancelling: RankedCandidate[];
    failed: RankedCandidate[];
    verifiedAwaitingGates: RankedCandidate[];
  };
  parallelOpportunities: {
    theoretical: ParallelOpportunity[];
    safeNow: ParallelOpportunity[];
  };
  changesSincePrevious: string[];
  previousEvaluationAt: number | null;
  previousRecommendedTaskId: string | null;
}

export interface PriorityEngineConfig {
  phaseWeights?: Record<string, number>;
}

const DEFAULT_PHASE_WEIGHTS: Record<string, number> = {
  'ASTRA-P1': 20,
  'ASTRA-P2': 16,
  'ASTRA-P3': 12,
  'ASTRA-P4': 8,
  'ASTRA-P5': 6,
  LEGACY: 2,
};

export class PriorityEngine {
  private db: Database.Database;
  private workspaceMgr: WorkspaceManager;
  private phaseWeights: Record<string, number>;

  constructor(db?: Database.Database, workspaceMgr?: WorkspaceManager, config?: PriorityEngineConfig) {
    this.db = db || getDatabase();
    this.workspaceMgr = workspaceMgr || new WorkspaceManager();
    this.phaseWeights = { ...DEFAULT_PHASE_WEIGHTS, ...(config?.phaseWeights || {}) };
  }

  private normalizeTargetFiles(targetFiles: string[], repoRoot: string): string[] {
    return targetFiles.map((tf) => {
      const abs = path.isAbsolute(tf) ? tf : path.resolve(repoRoot, tf);
      return path.relative(repoRoot, abs).replace(/\\/g, '/');
    });
  }

  private computeTransitiveDependents(
    allTaskIds: string[],
    depsByTask: Map<string, string[]>
  ): Map<string, number> {
    const revAdj = new Map<string, string[]>();
    for (const id of allTaskIds) revAdj.set(id, []);
    for (const [taskId, deps] of depsByTask.entries()) {
      for (const dep of deps) {
        if (!revAdj.has(dep)) revAdj.set(dep, []);
        revAdj.get(dep)!.push(taskId);
      }
    }

    const counts = new Map<string, number>();
    for (const id of allTaskIds) {
      const visited = new Set<string>();
      const stack = [...(revAdj.get(id) || [])];
      while (stack.length > 0) {
        const cur = stack.pop()!;
        if (visited.has(cur)) continue;
        visited.add(cur);
        for (const nxt of revAdj.get(cur) || []) {
          if (!visited.has(nxt)) stack.push(nxt);
        }
      }
      counts.set(id, visited.size);
    }
    return counts;
  }

  private hasPersistedUnblockEvidence(taskId: string): boolean {
    const resolvedBlocker = this.db.prepare(
      "SELECT 1 FROM blockers_decisions WHERE task_id = ? AND status = 'RESOLVED' LIMIT 1"
    ).get(taskId);
    if (resolvedBlocker) return true;

    const priorBlockedDecision = this.db.prepare(
      "SELECT 1 FROM orchestrator_decisions WHERE task_id = ? AND decision_type IN ('PAUSED_OR_BLOCKED', 'DIRTY_OVERLAP_DETECTED') LIMIT 1"
    ).get(taskId);
    if (priorBlockedDecision) return true;

    // Or all dependencies exist and at least one dependency completed after this task was created
    const completedDepAfterCreate = this.db.prepare(`
      SELECT 1 FROM task_dependencies d
      JOIN tasks ant ON d.depends_on_task_id = ant.id
      JOIN tasks cur ON d.task_id = cur.id
      WHERE d.task_id = ? AND ant.state = 'COMPLETED' AND ant.updated_at > cur.created_at
      LIMIT 1
    `).get(taskId);
    return Boolean(completedDepAfterCreate);
  }

  /**
   * Read-only evaluation and ranking of all roadmap tasks.
   * Never dispatches, modifies milestone states, or alters control mode.
   */
  public evaluate(): PriorityEvaluationReport {
    const evaluatedAt = Date.now();
    const ctrl = this.db.prepare('SELECT mode FROM orchestrator_control WHERE id = 1').get() as { mode: string } | undefined;
    const wf = this.db.prepare('SELECT max_concurrent_tasks FROM workflow_settings WHERE id = 1').get() as { max_concurrent_tasks: number } | undefined;
    const controlMode = ctrl?.mode || 'RUNNING';
    const maxConcurrentTasks = wf?.max_concurrent_tasks || 1;

    const tasks = this.db.prepare(`
      SELECT t.*, b.phase_id,
             m.lifecycle_stage, m.priority, m.risk_level, m.target_files_json,
             m.acceptance_criteria_json, m.repo_root, m.requires_physical_device
      FROM tasks t
      JOIN batches b ON t.batch_id = b.id
      LEFT JOIN task_metadata m ON t.id = m.task_id
      ORDER BY t.created_at ASC, t.id ASC
    `).all() as any[];

    const taskStateMap = new Map<string, string>();
    for (const t of tasks) taskStateMap.set(t.id, t.state);

    const depRows = this.db.prepare('SELECT task_id, depends_on_task_id FROM task_dependencies').all() as {
      task_id: string;
      depends_on_task_id: string;
    }[];
    const depsByTask = new Map<string, string[]>();
    for (const r of depRows) {
      if (!depsByTask.has(r.task_id)) depsByTask.set(r.task_id, []);
      depsByTask.get(r.task_id)!.push(r.depends_on_task_id);
    }
    const transitiveMap = this.computeTransitiveDependents(tasks.map((t) => t.id), depsByTask);

    const disabledRoles = new Set(
      (this.db.prepare('SELECT role_id FROM role_configs WHERE enabled = 0').all() as { role_id: string }[]).map((r) => r.role_id)
    );
    const activeLocks = this.db.prepare('SELECT file_path, task_id FROM file_locks').all() as {
      file_path: string;
      task_id: string;
    }[];
    const dirtyCache = new Map<string, Set<string>>();

    const inFlight: RankedCandidate[] = [];
    const rankedEligible: RankedCandidate[] = [];
    const humanDecisions: RankedCandidate[] = [];
    const dependencies: RankedCandidate[] = [];
    const roleDisabled: RankedCandidate[] = [];
    const fileAndDirtyConflicts: RankedCandidate[] = [];
    const quarantinedOrCancelling: RankedCandidate[] = [];
    const failed: RankedCandidate[] = [];
    const verifiedAwaitingGates: RankedCandidate[] = [];
    const theoreticalEligiblePool: RankedCandidate[] = [];

    for (const t of tasks) {
      const repoRoot: string = t.repo_root || process.cwd();
      const targetFiles: string[] = t.target_files_json ? JSON.parse(t.target_files_json) : [];
      const normalizedTargets = this.normalizeTargetFiles(targetFiles, repoRoot);
      const acceptanceCriteria: string[] = t.acceptance_criteria_json ? JSON.parse(t.acceptance_criteria_json) : [];
      const deps = depsByTask.get(t.id) || [];
      const resolvedRole = resolveDeveloperRole(t.agent_role);
      const operatorPriority = typeof t.priority === 'number' ? t.priority : 50;
      const riskRaw = typeof t.risk_level === 'string' && t.risk_level.trim() ? t.risk_level.trim().toUpperCase() : null;

      const unknownInputs: string[] = [];
      if (!riskRaw) unknownInputs.push('risk_level');
      if (targetFiles.length === 0) unknownInputs.push('target_files');
      if (acceptanceCriteria.length === 0) unknownInputs.push('acceptance_criteria');

      const openBlockers = (this.db.prepare(
        "SELECT decision_id FROM blockers_decisions WHERE task_id = ? AND status = 'OPEN'"
      ).all(t.id) as { decision_id: string }[]).map((b) => b.decision_id);

      const unmetDeps = deps.filter((d) => taskStateMap.get(d) !== 'COMPLETED');
      const lockConflicts = activeLocks.filter(
        (l) => l.task_id !== t.id && (targetFiles.includes(l.file_path) || normalizedTargets.includes(l.file_path))
      );

      if (!dirtyCache.has(repoRoot)) {
        const dc = this.workspaceMgr.checkDirtyOverlap([], repoRoot);
        dirtyCache.set(repoRoot, new Set(dc.dirtyFiles));
      }
      const repoDirty = dirtyCache.get(repoRoot)!;
      const dirtyOverlaps = normalizedTargets.filter((nt) => repoDirty.has(nt));

      let eligibility: EligibilityCategory = 'ELIGIBLE';
      let reason = 'All hard eligibility gates passed';

      if (t.state === 'COMPLETED') {
        eligibility = 'COMPLETED';
        reason = 'Milestone completed';
      } else if (t.state === 'VERIFIED') {
        eligibility = 'VERIFIED_AWAITING_GATES';
        reason = 'Verified; awaiting remaining release/device gates before COMPLETED';
      } else if (t.state === 'SUSPENDED') {
        const quar = this.db.prepare(
          "SELECT id FROM agent_executions WHERE task_id = ? AND (cancellation_state = 'QUARANTINED' OR dispatch_state = 'UNCONFIRMED_HOST_LAUNCH') LIMIT 1"
        ).get(t.id);
        eligibility = quar ? 'QUARANTINED_WORKSPACE' : 'AWAITING_CANCELLATION';
        reason = quar
          ? 'Execution quarantined; worktree and file locks preserved'
          : 'Cancellation requested; awaiting host termination confirmation';
      } else if (['IN_PROGRESS', 'TESTING', 'REVIEWING', 'INTEGRATED'].includes(t.state)) {
        eligibility = 'IN_FLIGHT';
        reason = `Already executing at stage ${t.lifecycle_stage || t.state}`;
      } else if (t.state === 'FAILED') {
        eligibility = 'FAILED_MAX_RETRIES';
        reason = `Exceeded max_retries (${t.retry_count}/${t.max_retries})`;
      } else if (t.state === 'BLOCKED' || openBlockers.length > 0) {
        eligibility = 'BLOCKED_BY_DECISION';
        reason = openBlockers.length > 0 ? `Open decision(s): ${openBlockers.join(', ')}` : 'Task state is BLOCKED';
      } else if (unmetDeps.length > 0) {
        eligibility = 'BLOCKED_BY_DEPENDENCY';
        reason = `Waiting on non-COMPLETED dependencies: ${unmetDeps.join(', ')}`;
      } else if (disabledRoles.has(resolvedRole)) {
        eligibility = 'BLOCKED_BY_ROLE_DISABLED';
        reason = `Specialist role ${resolvedRole} is disabled`;
      } else if (lockConflicts.length > 0) {
        eligibility = 'BLOCKED_BY_FILE_LOCK';
        reason = `Active file lock(s): ${lockConflicts.map((l) => `${l.file_path} (${l.task_id})`).join(', ')}`;
      } else if (dirtyOverlaps.length > 0) {
        eligibility = 'BLOCKED_BY_DIRTY_OVERLAP';
        reason = `Dirty worktree overlap in ${repoRoot}: ${dirtyOverlaps.join(', ')}`;
      }

      const candidate: RankedCandidate = {
        taskId: t.id,
        batchId: t.batch_id,
        phaseId: t.phase_id,
        title: t.title,
        state: t.state,
        lifecycleStage: t.lifecycle_stage || 'DISCOVER',
        agentRole: t.agent_role,
        resolvedRole,
        riskLevel: riskRaw,
        operatorPriority,
        targetFiles,
        normalizedTargetFiles: normalizedTargets,
        repoRoot,
        dependencies: deps,
        transitiveDependentsCount: transitiveMap.get(t.id) || 0,
        requiresPhysicalDevice: Boolean(t.requires_physical_device === 1),
        eligibility,
        reason,
        score: null,
        unknownInputs,
        explanation: [],
      };

      if (eligibility === 'COMPLETED') continue;

      if (eligibility === 'ELIGIBLE' || (t.state === 'READY' && (eligibility === 'BLOCKED_BY_FILE_LOCK' || eligibility === 'BLOCKED_BY_DIRTY_OVERLAP'))) {
        if (t.state === 'READY' && unmetDeps.length === 0 && openBlockers.length === 0 && !disabledRoles.has(resolvedRole)) {
          theoreticalEligiblePool.push(candidate);
        }
      }

      if (eligibility === 'ELIGIBLE') {
        const phaseWeightKey = this.phaseWeights[t.phase_id] !== undefined ? t.phase_id : 'LEGACY';
        const phaseImpact = this.phaseWeights[phaseWeightKey] ?? 2;
        const criticalPathFanOut = Math.min(35, candidate.transitiveDependentsCount * 7);
        const riskMap: Record<string, number> = { CRITICAL: 25, HIGH: 18, MEDIUM: 10, LOW: 4 };
        const severityRisk = riskRaw && riskMap[riskRaw] !== undefined ? riskMap[riskRaw] : 0;
        const clampedOp = Math.max(0, Math.min(100, operatorPriority));
        const normalizedOperatorPriority = Math.round((clampedOp / 100) * 15);
        const unblockedPromotion = this.hasPersistedUnblockEvidence(t.id) ? 10 : 0;
        const complexityAdjustment =
          targetFiles.length === 0 ? 0 : targetFiles.length <= 2 ? 2 : targetFiles.length > 5 ? -3 : 0;

        const totalScore =
          phaseImpact +
          criticalPathFanOut +
          severityRisk +
          normalizedOperatorPriority +
          unblockedPromotion +
          complexityAdjustment;

        candidate.score = {
          phaseImpact,
          criticalPathFanOut,
          severityRisk,
          normalizedOperatorPriority,
          unblockedPromotion,
          complexityAdjustment,
          totalScore,
        };
        candidate.explanation = [
          `Phase impact (${t.phase_id}): +${phaseImpact}`,
          `Critical-path unblock fan-out (${candidate.transitiveDependentsCount} downstream): +${criticalPathFanOut}`,
          riskRaw ? `Severity (${riskRaw}): +${severityRisk}` : 'Severity: +0 (unknown risk_level)',
          `Operator priority (${clampedOp}/100): +${normalizedOperatorPriority}`,
          ...(unblockedPromotion > 0 ? [`Newly unblocked promotion (persisted evidence): +${unblockedPromotion}`] : []),
          ...(complexityAdjustment !== 0 ? [`Scope size (${targetFiles.length} file(s)): ${complexityAdjustment > 0 ? '+' : ''}${complexityAdjustment}`] : []),
          ...(unknownInputs.length > 0 ? [`Unknown inputs: ${unknownInputs.join(', ')}`] : []),
        ];
        rankedEligible.push(candidate);
      } else if (eligibility === 'IN_FLIGHT') {
        inFlight.push(candidate);
      } else if (eligibility === 'BLOCKED_BY_DECISION') {
        humanDecisions.push(candidate);
      } else if (eligibility === 'BLOCKED_BY_DEPENDENCY') {
        dependencies.push(candidate);
      } else if (eligibility === 'BLOCKED_BY_ROLE_DISABLED') {
        roleDisabled.push(candidate);
      } else if (eligibility === 'BLOCKED_BY_FILE_LOCK' || eligibility === 'BLOCKED_BY_DIRTY_OVERLAP') {
        fileAndDirtyConflicts.push(candidate);
      } else if (eligibility === 'QUARANTINED_WORKSPACE' || eligibility === 'AWAITING_CANCELLATION') {
        quarantinedOrCancelling.push(candidate);
      } else if (eligibility === 'FAILED_MAX_RETRIES') {
        failed.push(candidate);
      } else if (eligibility === 'VERIFIED_AWAITING_GATES') {
        verifiedAwaitingGates.push(candidate);
      }
    }

    rankedEligible.sort((a, b) => {
      const sDiff = (b.score?.totalScore || 0) - (a.score?.totalScore || 0);
      if (sDiff !== 0) return sDiff;
      const pDiff = b.operatorPriority - a.operatorPriority;
      if (pDiff !== 0) return pDiff;
      const fDiff = a.targetFiles.length - b.targetFiles.length;
      if (fDiff !== 0) return fDiff;
      return a.taskId.localeCompare(b.taskId);
    });

    const availableSlots = Math.max(0, maxConcurrentTasks - inFlight.length);
    const recommendedNext = rankedEligible[0] || null;

    // Parallel opportunity analysis: disjoint normalized target files
    const safeNowList: RankedCandidate[] = [];
    const usedFilesNow = new Set<string>();
    for (const c of rankedEligible) {
      if (safeNowList.length >= Math.max(1, availableSlots)) break;
      const overlaps = c.normalizedTargetFiles.some((f) => usedFilesNow.has(f));
      if (!overlaps) {
        safeNowList.push(c);
        for (const f of c.normalizedTargetFiles) usedFilesNow.add(f);
      }
    }

    const theoreticalDisjoint: RankedCandidate[] = [];
    const usedFilesTheoretical = new Set<string>();
    for (const c of theoreticalEligiblePool) {
      const overlaps = c.normalizedTargetFiles.some((f) => usedFilesTheoretical.has(f));
      if (!overlaps) {
        theoreticalDisjoint.push(c);
        for (const f of c.normalizedTargetFiles) usedFilesTheoretical.add(f);
      }
    }

    const safeNow: ParallelOpportunity[] = safeNowList.length > 1 && availableSlots > 1
      ? [{
          taskIds: safeNowList.map((c) => c.taskId),
          safeToDispatchNow: true,
          reason: `Disjoint target files, zero lock/dirty conflicts, fits ${availableSlots} available concurrency slot(s)`,
        }]
      : [];

    const theoretical: ParallelOpportunity[] = theoreticalDisjoint.length > 1
      ? [{
          taskIds: theoreticalDisjoint.map((c) => c.taskId),
          safeToDispatchNow: safeNow.length > 0 && theoreticalDisjoint.every((t) => safeNowList.some((s) => s.taskId === t.taskId)),
          reason: availableSlots <= 1
            ? `Disjoint target files exist, but concurrency limit (${maxConcurrentTasks}) / in-flight (${inFlight.length}) restricts parallel dispatch`
            : 'Disjoint dependency-ready tasks (subject to live lock/dirty checks)',
        }]
      : [];

    const prev = this.db.prepare('SELECT * FROM priority_evaluations ORDER BY id DESC LIMIT 1').get() as any;
    const changesSincePrevious: string[] = [];
    if (prev) {
      if (prev.recommended_task_id !== (recommendedNext?.taskId || null)) {
        changesSincePrevious.push(
          `Recommended changed: ${prev.recommended_task_id || 'NONE'} -> ${recommendedNext?.taskId || 'NONE'}`
        );
      }
      const prevRanked = JSON.parse(prev.ranked_candidates_json || '[]') as { taskId: string }[];
      if (prevRanked.length !== rankedEligible.length) {
        changesSincePrevious.push(`Eligible count changed: ${prevRanked.length} -> ${rankedEligible.length}`);
      }
      if (changesSincePrevious.length === 0) {
        changesSincePrevious.push('No ranking changes since previous persisted evaluation');
      }
    } else {
      changesSincePrevious.push('Initial evaluation (no prior snapshot)');
    }

    return {
      evaluatedAt,
      controlMode,
      maxConcurrentTasks,
      inFlightCount: inFlight.length,
      availableSlots,
      recommendedNext,
      rankedEligible,
      inFlight,
      blockedAndDeferred: {
        humanDecisions,
        dependencies,
        roleDisabled,
        fileAndDirtyConflicts,
        quarantinedOrCancelling,
        failed,
        verifiedAwaitingGates,
      },
      parallelOpportunities: {
        theoretical,
        safeNow,
      },
      changesSincePrevious,
      previousEvaluationAt: prev?.evaluated_at || null,
      previousRecommendedTaskId: prev?.recommended_task_id || null,
    };
  }

  /**
   * Append-only persistence of an evaluation snapshot (never overwrites history).
   */
  public recordSnapshot(report: PriorityEvaluationReport, actor = 'priority_engine'): number {
    const res = this.db.prepare(`
      INSERT INTO priority_evaluations (
        evaluated_at, recommended_task_id, ranked_candidates_json, in_flight_json,
        blocked_and_deferred_json, parallel_opportunities_json, changes_since_previous_json, actor
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      report.evaluatedAt,
      report.recommendedNext?.taskId || null,
      JSON.stringify(report.rankedEligible.map((c) => ({
        taskId: c.taskId,
        score: c.score,
        unknownInputs: c.unknownInputs,
        explanation: c.explanation,
      }))),
      JSON.stringify(report.inFlight.map((c) => ({ taskId: c.taskId, state: c.state, stage: c.lifecycleStage }))),
      JSON.stringify(report.blockedAndDeferred),
      JSON.stringify(report.parallelOpportunities),
      JSON.stringify(report.changesSincePrevious),
      actor
    );
    return Number(res.lastInsertRowid);
  }
}

