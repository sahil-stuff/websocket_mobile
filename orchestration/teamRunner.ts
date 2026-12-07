/**
 * Autonomous Multi-Role Lifecycle Runner & Quality Gate Enforcer
 *
 * Enforces:
 *   DISCOVER -> AUDIT -> PLAN -> DESIGN -> REVIEW_PLAN -> ASSIGN -> IMPLEMENT
 *   -> TEST -> INDEPENDENT_REVIEW -> INTEGRATE -> REGRESSION_TEST -> COMPLETED
 *
 * Prevents self-approval, tracks persistent agent executions/reports/findings in SQLite,
 * runs automatic correction cycles on failures up to max_retries, and locks target files.
 */

import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { execSync } from 'child_process';
import Database from 'better-sqlite3';
import { getDatabase } from './db';
import { TaskEngine, TaskEntity } from './taskEngine';
import { WorkspaceManager } from './workspaceManager';
import { RoleId, getRole, assertIndependentReviewer } from './roleRegistry';

export type LifecycleStage =
  | 'DISCOVER'
  | 'AUDIT'
  | 'PLAN'
  | 'DESIGN'
  | 'REVIEW_PLAN'
  | 'ASSIGN'
  | 'IMPLEMENT'
  | 'TEST'
  | 'INDEPENDENT_REVIEW'
  | 'INTEGRATE'
  | 'REGRESSION_TEST'
  | 'COMPLETED';

export interface GateCheckResult {
  readyForCompletion: boolean;
  missingGates: string[];
  qaPassed: boolean;
  qaFresh: boolean;
  codeReviewApproved: boolean;
  designReviewApproved: boolean;
  securityReviewApproved: boolean;
  integrated: boolean;
  regressionPassed: boolean;
  physicalDeviceRequired: boolean;
  physicalDevicePassed: boolean;
  openBlockers: number;
}

export class TeamRunner {
  private db: Database.Database;
  private engine: TaskEngine;
  private workspaceMgr: WorkspaceManager;

  constructor(db?: Database.Database, workspaceMgr?: WorkspaceManager) {
    this.db = db || getDatabase();
    this.engine = new TaskEngine(this.db);
    this.workspaceMgr = workspaceMgr || new WorkspaceManager();
  }

  public recordExecution(params: {
    taskId: string;
    attemptNo: number;
    roleId: RoleId;
    executorType?: 'role-isolated' | 'subagent';
    stage: LifecycleStage;
    input: unknown;
    output: unknown;
    status: 'RUNNING' | 'SUCCEEDED' | 'FAILED';
  }): number {
    getRole(params.roleId);
    const now = Date.now();
    const res = this.db.prepare(`
      INSERT INTO agent_executions (
        task_id, attempt_no, role_id, executor_type, stage, input_json, output_json, status, started_at, finished_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      params.taskId,
      params.attemptNo,
      params.roleId,
      params.executorType || 'role-isolated',
      params.stage,
      JSON.stringify(params.input),
      JSON.stringify(params.output),
      params.status,
      now,
      params.status === 'RUNNING' ? null : now
    );
    return Number(res.lastInsertRowid);
  }

  public setLifecycleStage(taskId: string, stage: LifecycleStage): void {
    this.db.prepare(`
      UPDATE task_metadata SET lifecycle_stage = ? WHERE task_id = ?
    `).run(stage, taskId);
  }

  public acquireFileLocks(taskId: string, roleId: RoleId, filePaths: string[]): { acquired: boolean; conflict?: string } {
    const now = Date.now();
    for (const fp of filePaths) {
      const existing = this.db.prepare('SELECT task_id FROM file_locks WHERE file_path = ?').get(fp) as { task_id: string } | undefined;
      if (existing && existing.task_id !== taskId) {
        return { acquired: false, conflict: `File ${fp} is locked by ${existing.task_id}` };
      }
    }
    const stmt = this.db.prepare(`
      INSERT INTO file_locks (file_path, task_id, agent_role, acquired_at, heartbeat_at)
      VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(file_path) DO UPDATE SET heartbeat_at = excluded.heartbeat_at
    `);
    for (const fp of filePaths) {
      stmt.run(fp, taskId, roleId, now, now);
    }
    return { acquired: true };
  }

  public releaseFileLocks(taskId: string): void {
    this.db.prepare('DELETE FROM file_locks WHERE task_id = ?').run(taskId);
  }

  private static integrationInProgress = false;

  public computeTargetFilesHash(repoRoot: string, targetFiles: string[]): string {
    const hash = crypto.createHash('sha256');
    for (const tf of [...targetFiles].sort()) {
      const abs = path.isAbsolute(tf) ? tf : path.resolve(repoRoot, tf);
      hash.update(tf);
      if (fs.existsSync(abs) && fs.statSync(abs).isFile()) {
        hash.update(fs.readFileSync(abs));
      } else {
        hash.update('MISSING');
      }
    }
    return hash.digest('hex');
  }

  public getHeadCommitSha(repoRoot: string): string | null {
    try {
      return execSync('git rev-parse HEAD', { cwd: repoRoot, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] }).trim();
    } catch {
      return null;
    }
  }

  public recordTestReport(params: {
    taskId: string;
    attemptNo: number;
    qaRole?: RoleId;
    command: string;
    passed: boolean;
    totalCases: number;
    failedCases: number;
    outputSummary: string;
    gitCommitSha?: string | null;
    targetFilesSha256?: string | null;
    reportKind?: 'QA' | 'REGRESSION' | 'PHYSICAL_DEVICE';
    deviceEvidence?: {
      deviceId: string;
      deviceModel?: string;
      buildCommitSha: string;
      verifiedAt?: number;
      evidenceRefs?: string[];
    } | null;
  }): void {
    const qaRole = params.qaRole || 'qa_engineer';
    const task = this.db.prepare('SELECT * FROM tasks WHERE id = ?').get(params.taskId) as TaskEntity | undefined;
    if (!task) throw new Error(`Task not found: ${params.taskId}`);

    const meta = this.db.prepare('SELECT repo_root, target_files_json FROM task_metadata WHERE task_id = ?').get(params.taskId) as {
      repo_root: string;
      target_files_json: string;
    } | undefined;
    const baseDir = task.workspace_path && fs.existsSync(task.workspace_path)
      ? task.workspace_path
      : (meta?.repo_root || process.cwd());
    const targetFiles: string[] = meta ? JSON.parse(meta.target_files_json || '[]') : [];
    const commitSha = params.gitCommitSha !== undefined ? params.gitCommitSha : this.getHeadCommitSha(baseDir);
    const filesHash = params.targetFilesSha256 !== undefined
      ? params.targetFilesSha256
      : (targetFiles.length > 0 ? this.computeTargetFilesHash(baseDir, targetFiles) : null);

    this.db.prepare(`
      INSERT INTO test_reports (
        task_id, attempt_no, qa_role, command, passed, total_cases, failed_cases, output_summary,
        git_commit_sha, target_files_sha256, report_kind, device_evidence_json, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      params.taskId,
      params.attemptNo,
      qaRole,
      params.command,
      params.passed ? 1 : 0,
      params.totalCases,
      params.failedCases,
      params.outputSummary,
      commitSha,
      filesHash,
      params.reportKind || 'QA',
      params.deviceEvidence ? JSON.stringify(params.deviceEvidence) : null,
      Date.now()
    );

    if (!params.passed) {
      this.triggerCorrectionCycle(params.taskId, `QA failed (${params.failedCases}/${params.totalCases}): ${params.outputSummary}`);
    }
  }

  public recordReviewFinding(params: {
    taskId: string;
    attemptNo: number;
    reviewerRole: RoleId;
    gateType: 'PLAN' | 'DESIGN' | 'CODE' | 'SECURITY';
    verdict: 'APPROVED' | 'CHANGES_REQUESTED';
    findings: string[];
  }): void {
    const task = this.db.prepare('SELECT agent_role FROM tasks WHERE id = ?').get(params.taskId) as { agent_role: string } | undefined;
    if (!task) throw new Error(`Task not found: ${params.taskId}`);

    // Enforce strict independent review (developer cannot approve own work)
    assertIndependentReviewer(task.agent_role as RoleId, params.reviewerRole);

    this.db.prepare(`
      INSERT INTO review_findings (
        task_id, attempt_no, reviewer_role, gate_type, verdict, findings_json, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(
      params.taskId,
      params.attemptNo,
      params.reviewerRole,
      params.gateType,
      params.verdict,
      JSON.stringify(params.findings),
      Date.now()
    );

    if (params.verdict === 'CHANGES_REQUESTED') {
      this.triggerCorrectionCycle(params.taskId, `${params.gateType} review requested changes: ${params.findings.join('; ')}`);
    }
  }

  public triggerCorrectionCycle(taskId: string, reason: string): { escalated: boolean; retryCount: number } {
    const task = this.db.prepare('SELECT retry_count, max_retries, batch_id FROM tasks WHERE id = ?').get(taskId) as {
      retry_count: number;
      max_retries: number;
      batch_id: string;
    };
    const nextRetry = task.retry_count + 1;
    const escalated = nextRetry > task.max_retries;

    if (escalated) {
      this.db.prepare('UPDATE tasks SET retry_count = ?, state = ?, updated_at = ? WHERE id = ?')
        .run(nextRetry, 'FAILED', Date.now(), taskId);
      this.logGovernanceEvent(task.batch_id, taskId, 'ESCALATED_FAILURE', 'engineering_manager', { reason, retryCount: nextRetry });
    } else {
      this.db.prepare('UPDATE tasks SET retry_count = ?, state = ?, updated_at = ? WHERE id = ?')
        .run(nextRetry, 'IN_PROGRESS', Date.now(), taskId);
      this.setLifecycleStage(taskId, 'IMPLEMENT');
      this.logGovernanceEvent(task.batch_id, taskId, 'CORRECTION_CYCLE', 'engineering_manager', { reason, retryCount: nextRetry });
    }

    return { escalated, retryCount: nextRetry };
  }

  public evaluateGates(taskId: string): GateCheckResult {
    const task = this.db.prepare('SELECT workspace_path FROM tasks WHERE id = ?').get(taskId) as { workspace_path: string | null } | undefined;
    const meta = this.db.prepare('SELECT repo_root, target_files_json, requires_design_review, requires_security_review, requires_physical_device FROM task_metadata WHERE task_id = ?').get(taskId) as {
      repo_root: string;
      target_files_json: string;
      requires_design_review: number;
      requires_security_review: number;
      requires_physical_device?: number;
    } | undefined;

    const latestQA = this.db.prepare(`
      SELECT passed, git_commit_sha, target_files_sha256, created_at
      FROM test_reports
      WHERE task_id = ? AND COALESCE(report_kind, 'QA') IN ('QA', 'REGRESSION')
      ORDER BY id DESC LIMIT 1
    `).get(taskId) as { passed: number; git_commit_sha: string | null; target_files_sha256: string | null; created_at: number } | undefined;
    const latestDevice = this.db.prepare(`
      SELECT passed, git_commit_sha, device_evidence_json, created_at
      FROM test_reports
      WHERE task_id = ? AND report_kind = 'PHYSICAL_DEVICE'
      ORDER BY id DESC LIMIT 1
    `).get(taskId) as { passed: number; git_commit_sha: string | null; device_evidence_json: string | null; created_at: number } | undefined;
    const latestCode = this.db.prepare("SELECT verdict FROM review_findings WHERE task_id = ? AND gate_type = 'CODE' ORDER BY id DESC LIMIT 1").get(taskId) as { verdict: string } | undefined;
    const latestDesign = this.db.prepare("SELECT verdict FROM review_findings WHERE task_id = ? AND gate_type = 'DESIGN' ORDER BY id DESC LIMIT 1").get(taskId) as { verdict: string } | undefined;
    const latestSecurity = this.db.prepare("SELECT verdict FROM review_findings WHERE task_id = ? AND gate_type = 'SECURITY' ORDER BY id DESC LIMIT 1").get(taskId) as { verdict: string } | undefined;
    const latestIntegration = this.db.prepare("SELECT status, created_at FROM integration_history WHERE task_id = ? ORDER BY id DESC LIMIT 1").get(taskId) as { status: string; created_at: number } | undefined;
    const openBlockersRow = this.db.prepare("SELECT COUNT(*) as cnt FROM blockers_decisions WHERE task_id = ? AND status = 'OPEN'").get(taskId) as { cnt: number };

    // Freshness check: if target_files_sha256 was recorded on latestQA, verify target files haven't changed since QA ran
    let qaFresh = true;
    const targetFiles: string[] = meta?.target_files_json ? JSON.parse(meta.target_files_json) : [];
    const baseDir = task?.workspace_path && fs.existsSync(task.workspace_path)
      ? task.workspace_path
      : (meta?.repo_root || process.cwd());
    if (latestQA?.target_files_sha256 && targetFiles.length > 0 && fs.existsSync(baseDir)) {
      const currentHash = this.computeTargetFilesHash(baseDir, targetFiles);
      if (currentHash !== latestQA.target_files_sha256) {
        qaFresh = false;
      }
    }

    const qaPassed = Boolean(latestQA && latestQA.passed === 1 && qaFresh);
    const codeReviewApproved = latestCode?.verdict === 'APPROVED';
    const designReviewApproved = !meta?.requires_design_review || latestDesign?.verdict === 'APPROVED';
    const securityReviewApproved = !meta?.requires_security_review || latestSecurity?.verdict === 'APPROVED';
    const integrated = latestIntegration?.status === 'APPLIED';
    const regressionPassed = Boolean(
      integrated &&
      latestQA &&
      latestQA.passed === 1 &&
      qaFresh &&
      latestIntegration &&
      latestQA.created_at >= latestIntegration.created_at
    );

    const physicalDeviceRequired = Boolean(meta?.requires_physical_device === 1);
    let physicalDevicePassed = !physicalDeviceRequired;
    if (physicalDeviceRequired && latestDevice && latestDevice.passed === 1 && latestDevice.device_evidence_json) {
      try {
        const ev = JSON.parse(latestDevice.device_evidence_json);
        const freshAfterIntegration = !integrated || !latestIntegration || latestDevice.created_at >= latestIntegration.created_at;
        physicalDevicePassed = Boolean(ev.deviceId && ev.buildCommitSha && freshAfterIntegration);
      } catch {
        physicalDevicePassed = false;
      }
    }
    const openBlockers = openBlockersRow.cnt;

    const missingGates: string[] = [];
    if (!qaPassed) missingGates.push(qaFresh ? 'QA_TEST_REPORT' : 'STALE_QA_EVIDENCE');
    if (!codeReviewApproved) missingGates.push('INDEPENDENT_CODE_REVIEW');
    if (!designReviewApproved) missingGates.push('INDEPENDENT_DESIGN_REVIEW');
    if (!securityReviewApproved) missingGates.push('INDEPENDENT_SECURITY_REVIEW');
    if (!integrated) missingGates.push('CONTROLLED_INTEGRATION');
    if (integrated && !regressionPassed) missingGates.push('POST_INTEGRATION_REGRESSION');
    if (physicalDeviceRequired && !physicalDevicePassed) missingGates.push('PHYSICAL_DEVICE_VERIFICATION');
    if (openBlockers > 0) missingGates.push('OPEN_DECISION_BLOCKERS');

    return {
      readyForCompletion: missingGates.length === 0,
      missingGates,
      qaPassed,
      qaFresh,
      codeReviewApproved,
      designReviewApproved,
      securityReviewApproved,
      integrated,
      regressionPassed,
      physicalDeviceRequired,
      physicalDevicePassed,
      openBlockers,
    };
  }

  public authorizeProtectedPath(taskId: string, allowedPath: string, authorizedBy: string, reason: string): void {
    const task = this.db.prepare('SELECT batch_id FROM tasks WHERE id = ?').get(taskId) as { batch_id: string } | undefined;
    if (!task) throw new Error(`Task not found: ${taskId}`);
    const normalized = allowedPath.replace(/\\/g, '/').replace(/^\.\//, '');
    this.db.prepare(`
      INSERT INTO protected_path_authorizations (task_id, allowed_path, authorized_by, reason, created_at)
      VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(task_id, allowed_path) DO UPDATE SET
        authorized_by = excluded.authorized_by,
        reason = excluded.reason,
        created_at = excluded.created_at
    `).run(taskId, normalized, authorizedBy, reason, Date.now());
    this.logGovernanceEvent(task.batch_id, taskId, 'PROTECTED_PATH_AUTHORIZED', authorizedBy, { allowedPath: normalized, reason });
  }

  public enforceDiffPolicy(
    patchPath: string,
    options?: { taskId?: string; maxChangedLines?: number }
  ): { allowed: boolean; violations: string[]; changedLines: number; touchedFiles: string[] } {
    if (!fs.existsSync(patchPath)) {
      return { allowed: false, violations: [`Patch file not found: ${patchPath}`], changedLines: 0, touchedFiles: [] };
    }
    const content = fs.readFileSync(patchPath, 'utf8');
    const violations: string[] = [];
    const touchedFiles: string[] = [];
    const protectedPrefixes = ['.github/', '.agents/rules/', '.orchestrator/'];
    const protectedLockfiles = ['package-lock.json', 'yarn.lock', 'pnpm-lock.yaml'];
    const authorizedPaths = new Set<string>(
      options?.taskId
        ? (this.db.prepare('SELECT allowed_path FROM protected_path_authorizations WHERE task_id = ?').all(options.taskId) as { allowed_path: string }[])
            .map((r) => r.allowed_path)
        : []
    );
    const maxLines = options?.maxChangedLines ?? 1200;
    let changedLines = 0;

    for (const line of content.split('\n')) {
      if (line.startsWith('diff --git ')) {
        const m = line.match(/^diff --git a\/(.+?) b\/(.+)$/);
        if (m) {
          const file = m[2];
          touchedFiles.push(file);
          if (protectedPrefixes.some((p) => file.startsWith(p))) {
            violations.push(`PROTECTED_PATH_MODIFICATION: ${file}`);
          } else if (protectedLockfiles.includes(file) && !authorizedPaths.has(file)) {
            violations.push(`PROTECTED_PATH_MODIFICATION: ${file}`);
          }
        }
        continue;
      }
      if ((line.startsWith('+') && !line.startsWith('+++')) || (line.startsWith('-') && !line.startsWith('---'))) {
        changedLines += 1;
        if (line.startsWith('+')) {
          if (/\b(?:it|test|describe)\.(?:skip|only|todo)\s*\(|\bxit\s*\(|\bxdescribe\s*\(/.test(line)) {
            violations.push('TEST_WEAKENING_FORBIDDEN: Added .skip/.only/.todo/xit/xdescribe');
          }
          if (!line.includes('process.env.') && /(?:JWT_SECRET|API_KEY|SECRET|PASSWORD)\s*[:=]\s*["'][^"']{6,}["']|-----BEGIN [A-Z ]*PRIVATE KEY-----/.test(line)) {
            violations.push('SECRET_EXPOSURE_DETECTED: Potential hardcoded secret in diff');
          }
        }
      }
    }

    if (changedLines > maxLines) {
      violations.push(`DIFF_TOO_LARGE: ${changedLines} changed lines exceeds limit ${maxLines}`);
    }

    return {
      allowed: violations.length === 0,
      violations: Array.from(new Set(violations)),
      changedLines,
      touchedFiles,
    };
  }

  public integratePatch(taskId: string, patchPath: string, filesChanged: string[], targetRepoRoot?: string): { integrated: boolean; error?: string } {
    if (TeamRunner.integrationInProgress) {
      return { integrated: false, error: 'INTEGRATION_SERIALIZED: Another integration is currently in progress' };
    }
    TeamRunner.integrationInProgress = true;
    try {
      const gates = this.evaluateGates(taskId);
      const preIntegrationMissing = gates.missingGates.filter(
        (g) => g !== 'CONTROLLED_INTEGRATION' && g !== 'POST_INTEGRATION_REGRESSION' && g !== 'PHYSICAL_DEVICE_VERIFICATION'
      );
      if (preIntegrationMissing.length > 0) {
        return { integrated: false, error: `Cannot integrate before gates pass: ${preIntegrationMissing.join(', ')}` };
      }

      const diffCheck = this.enforceDiffPolicy(patchPath, { taskId });
      if (!diffCheck.allowed) {
        return { integrated: false, error: `DIFF_POLICY_REJECTED: ${diffCheck.violations.join('; ')}` };
      }

      const meta = this.db.prepare('SELECT target_files_json, repo_root FROM task_metadata WHERE task_id = ?').get(taskId) as { target_files_json: string; repo_root: string } | undefined;
      const targetFiles: string[] = meta ? JSON.parse(meta.target_files_json || '[]') : filesChanged;
      const repoRoot = targetRepoRoot || meta?.repo_root || process.cwd();
      const dirtyCheck = this.workspaceMgr.checkDirtyOverlap(targetFiles.length > 0 ? targetFiles : diffCheck.touchedFiles, repoRoot);
      if (dirtyCheck.hasOverlap) {
        return { integrated: false, error: `DIRTY_WORKTREE_OVERLAP: Refusing to apply patch over dirty files: ${dirtyCheck.overlappingFiles.join(', ')}` };
      }

      const applyRes = this.workspaceMgr.applyPatch(patchPath, repoRoot);
      this.db.prepare(`
        INSERT INTO integration_history (task_id, repo_root, patch_path, files_changed_json, integrated_by, status, created_at)
        VALUES (?, ?, ?, ?, 'integration_manager', ?, ?)
      `).run(
        taskId,
        repoRoot,
        patchPath,
        JSON.stringify(filesChanged),
        applyRes.applied ? 'APPLIED' : 'FAILED',
        Date.now()
      );

      if (applyRes.applied) {
        this.engine.updateTaskState(taskId, 'INTEGRATED', { patchPath });
        this.setLifecycleStage(taskId, 'REGRESSION_TEST');
        this.releaseFileLocks(taskId);
        return { integrated: true };
      }
      return { integrated: false, error: applyRes.error };
    } finally {
      TeamRunner.integrationInProgress = false;
    }
  }

  public completeTaskWithGates(taskId: string): { completed: boolean; gates: GateCheckResult } {
    const gates = this.evaluateGates(taskId);
    if (!gates.readyForCompletion) {
      return { completed: false, gates };
    }
    this.engine.updateTaskState(taskId, 'COMPLETED');
    this.setLifecycleStage(taskId, 'COMPLETED');
    this.releaseFileLocks(taskId);
    return { completed: true, gates };
  }

  public registerBlocker(taskId: string, decisionId: string, question: string): void {
    const existing = this.db.prepare('SELECT id FROM blockers_decisions WHERE task_id = ? AND decision_id = ?').get(taskId, decisionId);
    if (!existing) {
      this.db.prepare(`
        INSERT INTO blockers_decisions (task_id, decision_id, question, status, created_at)
        VALUES (?, ?, ?, 'OPEN', ?)
      `).run(taskId, decisionId, question, Date.now());
    }
    this.engine.updateTaskState(taskId, 'BLOCKED');
  }

  public logGovernanceEvent(batchId: string, taskId: string | null, eventType: string, actor: string, payload: unknown): void {
    this.db.prepare(`
      INSERT INTO governance_events (batch_id, task_id, event_type, actor, payload_json, timestamp)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(batchId, taskId, eventType, actor, JSON.stringify(payload), Date.now());
  }
}

