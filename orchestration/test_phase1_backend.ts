import assert from 'assert';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { execSync } from 'child_process';
import { getDatabase } from './db';
import { TaskEngine } from './taskEngine';
import { WorkspaceManager } from './workspaceManager';
import { TeamRunner } from './teamRunner';
import { AgentExecutionAdapter } from './agentAdapter';
import { AutonomousConductor } from './autonomousConductor';
import { CommandCenterServer } from './commandCenterServer';

function runPhase1Tests() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'astra-p1-'));
  const repoDir = path.join(tmpDir, 'repo');
  fs.mkdirSync(repoDir, { recursive: true });
  execSync('git init && git config user.email "t@e.com" && git config user.name "T"', { cwd: repoDir, stdio: 'pipe' });
  fs.writeFileSync(path.join(repoDir, 'a.js'), 'export const a = 1;\n');
  fs.writeFileSync(path.join(repoDir, 'b.js'), 'export const b = 1;\n');
  execSync('git add a.js b.js && git commit -m "init"', { cwd: repoDir, stdio: 'pipe' });

  const dbPath = path.join(tmpDir, 'p1.db');
  const db = getDatabase(dbPath);
  const engine = new TaskEngine(db);
  const wsMgr = new WorkspaceManager(repoDir);
  const runner = new TeamRunner(db, wsMgr);
  const adapter = new AgentExecutionAdapter(db, runner);
  const conductor = new AutonomousConductor(db, wsMgr);

  try {
    // 1. Schema v6 check
    const maxVer = (db.prepare('SELECT MAX(version) as v FROM schema_migrations').get() as any).v;
    assert(maxVer >= 6);

    // 2. Explicit protected-file authorization (default deny, task-scoped allow, env-var no false positive)
    engine.registerPhase('ASTRA-P1', 'Phase 1');
    engine.registerBatch('ASTRA-B1', 'ASTRA-P1', 'Batch 1', 'APPROVED_EXECUTION');
    engine.registerTask({ id: 'T-1', batchId: 'ASTRA-B1', title: 'Frontend Task', description: 'Desc', agentRole: 'frontend_developer' });
    engine.registerTask({ id: 'T-2', batchId: 'ASTRA-B1', title: 'Backend Task', description: 'Desc', agentRole: 'backend_developer' });
    db.prepare('INSERT INTO task_metadata (task_id, milestone_id, source_doc, source_section, repo_root, lifecycle_stage, priority, target_files_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .run('T-1', 'T-1', 'doc.md', 'sec', repoDir, 'IMPLEMENT', 90, JSON.stringify(['a.js']));
    db.prepare('INSERT INTO task_metadata (task_id, milestone_id, source_doc, source_section, repo_root, lifecycle_stage, priority, target_files_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .run('T-2', 'T-2', 'doc.md', 'sec', repoDir, 'IMPLEMENT', 50, JSON.stringify(['b.js']));

    const lockPatch = path.join(tmpDir, 'lock.patch');
    fs.writeFileSync(lockPatch, [
      'diff --git a/package-lock.json b/package-lock.json',
      '--- a/package-lock.json',
      '+++ b/package-lock.json',
      '@@ -1 +1 @@',
      '+{"lockfileVersion":3}',
    ].join('\n'));
    assert.strictEqual(runner.enforceDiffPolicy(lockPatch, { taskId: 'T-1' }).allowed, false);
    runner.authorizeProtectedPath('T-1', 'package-lock.json', 'operator', 'Approved dependency update');
    assert.strictEqual(runner.enforceDiffPolicy(lockPatch, { taskId: 'T-1' }).allowed, true);
    assert.strictEqual(runner.enforceDiffPolicy(lockPatch, { taskId: 'T-2' }).allowed, false);

    const envSafePatch = path.join(tmpDir, 'envsafe.patch');
    fs.writeFileSync(envSafePatch, [
      'diff --git a/a.js b/a.js',
      '--- a/a.js',
      '+++ b/a.js',
      '@@ -1 +1 @@',
      '+const s = process.env.JWT_SECRET;',
    ].join('\n'));
    assert.strictEqual(runner.enforceDiffPolicy(envSafePatch).allowed, true);

    const badPatch = path.join(tmpDir, 'bad.patch');
    fs.writeFileSync(badPatch, [
      'diff --git a/.github/workflows/ci.yml b/.github/workflows/ci.yml',
      '--- a/.github/workflows/ci.yml',
      '+++ b/.github/workflows/ci.yml',
      '@@ -1 +1 @@',
      '+it.skip("x", () => {});',
      '+const JWT_SECRET = "supersecret12345";',
    ].join('\n'));
    const badCheck = runner.enforceDiffPolicy(badPatch, { taskId: 'T-1' });
    assert.strictEqual(badCheck.allowed, false);
    assert(badCheck.violations.some((v) => v.includes('PROTECTED_PATH_MODIFICATION')));
    assert(badCheck.violations.some((v) => v.includes('TEST_WEAKENING_FORBIDDEN')));
    assert(badCheck.violations.some((v) => v.includes('SECRET_EXPOSURE_DETECTED')));

    // 3. Disabled-role skipping: disabling frontend_developer lets backend_developer T-2 proceed
    db.prepare('INSERT INTO role_configs (role_id, enabled, updated_at) VALUES (?, 0, ?)').run('frontend_developer', Date.now());
    const nextWhenDisabled = conductor.selectNextEligibleTask();
    assert.strictEqual(nextWhenDisabled?.id, 'T-2');
    const explicitPaused = conductor.stepTask('T-1');
    assert.strictEqual(explicitPaused.action, 'PAUSED');
    assert(explicitPaused.reason?.includes('ROLE_DISABLED'));

    // Re-enable frontend_developer -> T-1 is eligible again
    db.prepare('UPDATE role_configs SET enabled = 1 WHERE role_id = ?').run('frontend_developer');
    assert.strictEqual(conductor.selectNextEligibleTask()?.id, 'T-1');

    // 4. Dirty-worktree blocking (unstaged, staged, untracked) before worktree creation
    db.prepare("UPDATE tasks SET workspace_path = NULL WHERE id = 'T-1'").run();
    fs.writeFileSync(path.join(repoDir, 'a.js'), 'export const a = 99;\n'); // unstaged
    const blockedDirty = conductor.stepTask('T-1');
    assert.strictEqual(blockedDirty.action, 'BLOCKED');
    assert(blockedDirty.reason?.includes('DIRTY_WORKTREE_OVERLAP'));
    assert.deepStrictEqual(blockedDirty.dirtyOverlapWarning, ['a.js']);
    const t1Row = db.prepare('SELECT workspace_path FROM tasks WHERE id = ?').get('T-1') as any;
    assert.strictEqual(t1Row.workspace_path, null);
    assert.strictEqual(fs.readFileSync(path.join(repoDir, 'a.js'), 'utf8'), 'export const a = 99;\n');

    // Also verify staged and untracked detection
    execSync('git add a.js', { cwd: repoDir, stdio: 'pipe' }); // staged
    assert.strictEqual(wsMgr.checkDirtyOverlap(['a.js'], repoDir).hasOverlap, true);
    fs.writeFileSync(path.join(repoDir, 'untracked.js'), 'const u = 1;\n'); // untracked
    assert.strictEqual(wsMgr.checkDirtyOverlap(['untracked.js'], repoDir).hasOverlap, true);

    // Clean repoDir a.js via commit in temp repo so T-1 can proceed
    execSync('git commit -m "clean test edit"', { cwd: repoDir, stdio: 'pipe' });
    const dirStep = conductor.stepTask('T-1');
    assert.strictEqual(dirStep.action, 'INVOKE_SUBAGENT');

    const pending = conductor.getPendingDispatches();
    assert.strictEqual(pending.length, 1);
    assert.strictEqual(pending[0].dispatchState, 'PENDING_HOST_DISPATCH');

    // 5. Prior-attempt context on retry
    db.prepare('UPDATE tasks SET retry_count = 1 WHERE id = ?').run('T-1');
    db.prepare("UPDATE agent_executions SET status = 'FAILED', finished_at = ? WHERE task_id = 'T-1'").run(Date.now());
    runner.recordTestReport({ taskId: 'T-1', attemptNo: 1, command: 'vitest', passed: false, totalCases: 2, failedCases: 1, outputSummary: 'Expected 2 got 1' });
    const retryPacket = adapter.prepareDispatch({ taskId: 'T-1', roleId: 'frontend_developer', stage: 'IMPLEMENT' });
    assert(retryPacket.priorAttemptContext);
    assert.strictEqual(retryPacket.priorAttemptContext?.retryCount, 2);

    // 6. ASTRA-only health metrics (legacy records excluded) + approval inbox separation
    engine.registerPhase('LEG-P', 'Legacy');
    engine.registerBatch('BATCH-LEG', 'LEG-P', 'Legacy Batch', 'APPROVED_EXECUTION');
    engine.registerTask({ id: 'LEG-1', batchId: 'BATCH-LEG', title: 'Legacy Task', description: 'Legacy', agentRole: 'frontend_developer' });
    runner.recordTestReport({ taskId: 'LEG-1', attemptNo: 1, command: 'legacy-test', passed: false, totalCases: 1, failedCases: 1, outputSummary: 'Legacy fail' });

    const srv = new CommandCenterServer(db);
    const hm = srv.getEngineeringHealth();
    assert.strictEqual(hm.qaFailures, 1); // Only T-1 failure, not LEG-1
    assert.strictEqual(hm.agentUtilization.enabledRolesCount, 14);
    assert.strictEqual(hm.agentUtilization.activeRolesCount, 1);
    const inbox = srv.getApprovalInbox();
    assert(inbox.humanApprovals && inbox.operationalRetries);

    console.log(JSON.stringify({
      status: 'PHASE1_BACKEND_TESTS_PASSED',
      checks: {
        schemaV6: 'PASS',
        explicitLockfileAuth: 'PASS',
        dirtyOverlapBlocking: 'PASS',
        disabledRoleSkipping: 'PASS',
        astraScopedHealthMetrics: 'PASS',
        approvalInboxSeparation: 'PASS',
        priorAttemptContext: 'PASS',
        pendingHostDispatches: 'PASS',
      },
    }));
  } finally {
    db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

runPhase1Tests();
