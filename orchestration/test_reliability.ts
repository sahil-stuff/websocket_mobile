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

function setupTempEnv() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'astra-rel-'));
  const repoDir = path.join(tmpDir, 'repo');
  fs.mkdirSync(repoDir, { recursive: true });
  execSync('git init && git config user.email "test@example.com" && git config user.name "Test"', { cwd: repoDir, stdio: 'pipe' });
  fs.writeFileSync(path.join(repoDir, 'app.txt'), 'v1\n');
  execSync('git add app.txt && git commit -m "init"', { cwd: repoDir, stdio: 'pipe' });
  // Pre-existing untracked user file that must never be deleted
  fs.writeFileSync(path.join(repoDir, 'user_notes.txt'), 'do not delete me\n');

  const dbPath = path.join(tmpDir, 'test.db');
  const db = getDatabase(dbPath);
  const engine = new TaskEngine(db);
  const wsMgr = new WorkspaceManager(repoDir);
  const runner = new TeamRunner(db, wsMgr);
  const adapter = new AgentExecutionAdapter(db, runner);
  const conductor = new AutonomousConductor(db, wsMgr);

  engine.registerPhase('P-TEST', 'Reliability Test Phase');
  engine.registerBatch('B-TEST', 'P-TEST', 'Reliability Batch', 'APPROVED_EXECUTION');
  engine.registerTask({
    id: 'T-REL-1',
    batchId: 'B-TEST',
    title: 'Reliability Task 1',
    description: 'Test autonomous lifecycle',
    agentRole: 'frontend_developer',
  });
  db.prepare(`
    INSERT INTO task_metadata (task_id, milestone_id, source_doc, source_section, repo_root, lifecycle_stage, priority, target_files_json)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run('T-REL-1', 'T-REL-1', 'test.md', 'sec1', repoDir, 'IMPLEMENT', 80, JSON.stringify(['app.txt']));

  engine.registerTask({
    id: 'T-REL-2',
    batchId: 'B-TEST',
    title: 'Concurrent Task 2',
    description: 'Concurrent disjoint file',
    agentRole: 'backend_developer',
  });
  db.prepare(`
    INSERT INTO task_metadata (task_id, milestone_id, source_doc, source_section, repo_root, lifecycle_stage, priority, target_files_json)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run('T-REL-2', 'T-REL-2', 'test.md', 'sec2', repoDir, 'IMPLEMENT', 60, JSON.stringify(['other.txt']));

  return { tmpDir, repoDir, dbPath, db, engine, wsMgr, runner, adapter, conductor };
}

function runReliabilitySuite() {
  const env = setupTempEnv();
  const results: Record<string, string> = {};

  try {
    // 1. Duplicate dispatch prevention
    const p1 = env.adapter.prepareDispatch({ taskId: 'T-REL-1', roleId: 'frontend_developer', stage: 'IMPLEMENT', timeoutMs: 5000 });
    assert.throws(
      () => env.adapter.prepareDispatch({ taskId: 'T-REL-1', roleId: 'frontend_developer', stage: 'IMPLEMENT' }),
      /DUPLICATE_EXECUTION_BLOCKED/
    );
    results.duplicateDispatchPrevention = 'PASS';

    // 2. Missing or malformed agent output
    assert.throws(
      () => env.adapter.completeDispatch({
        dispatchNonce: p1.dispatchNonce,
        agentConversationId: 'bad',
        roleId: 'frontend_developer',
        succeeded: true,
        workPerformed: 'x',
        filesChanged: [],
        decisionsAndAssumptions: [],
        outstandingIssues: [],
        evidenceRefs: [],
      }),
      /INVALID_AGENT_IDENTITY/
    );
    assert.throws(
      () => env.adapter.completeDispatch({
        dispatchNonce: p1.dispatchNonce,
        agentConversationId: '11111111-2222-3333-4444-555555555555',
        roleId: 'frontend_developer',
        succeeded: true,
        workPerformed: '   ',
        filesChanged: [],
        decisionsAndAssumptions: [],
        outstandingIssues: [],
        evidenceRefs: [],
      }),
      /MALFORMED_AGENT_OUTPUT/
    );
    results.malformedOutputRejection = 'PASS';

    // 3. Interrupted execution & stale recovery
    env.db.prepare('UPDATE agent_executions SET started_at = ? WHERE id = ?').run(Date.now() - 400000, p1.executionId);
    const recovered = env.adapter.recoverInterruptedExecutions(300000);
    assert.strictEqual(recovered, 1);
    const execRow = env.db.prepare('SELECT status FROM agent_executions WHERE id = ?').get(p1.executionId) as any;
    assert.strictEqual(execRow.status, 'FAILED');
    results.interruptedAndStaleRecovery = 'PASS';

    // 4. Timeout and automatic retry/correction cycle
    const p2 = env.adapter.prepareDispatch({ taskId: 'T-REL-1', roleId: 'frontend_developer', stage: 'IMPLEMENT', timeoutMs: 10 });
    env.db.prepare('UPDATE agent_executions SET started_at = ? WHERE id = ?').run(Date.now() - 1000, p2.executionId);
    const stepAfterTimeout = env.conductor.submitResult({
      dispatchNonce: p2.dispatchNonce,
      agentConversationId: 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee',
      roleId: 'frontend_developer',
      succeeded: true,
      workPerformed: 'Timed out implementation',
      filesChanged: [],
      decisionsAndAssumptions: [],
      outstandingIssues: [],
      evidenceRefs: [],
    });
    const taskAfterTimeout = env.db.prepare('SELECT retry_count FROM tasks WHERE id = ?').get('T-REL-1') as any;
    assert.strictEqual(taskAfterTimeout.retry_count, 1);
    assert.strictEqual(stepAfterTimeout.action, 'INVOKE_SUBAGENT');
    assert.strictEqual(stepAfterTimeout.lifecycleStage, 'IMPLEMENT');
    results.timeoutAndRetry = 'PASS';

    // 5. Host restart and workflow recovery (new conductor instance on same SQLite DB)
    // First complete the active RUNNING execution from stepAfterTimeout
    env.conductor.submitResult({
      dispatchNonce: stepAfterTimeout.packet!.dispatchNonce,
      agentConversationId: 'bbbbbbbb-cccc-dddd-eeee-ffffffffffff',
      roleId: 'frontend_developer',
      succeeded: true,
      workPerformed: 'Implemented cleanly',
      filesChanged: ['app.txt'],
      decisionsAndAssumptions: [],
      outstandingIssues: [],
      evidenceRefs: ['app.txt'],
    });
    // Now simulate host restart before QA finishes
    const dbRestarted = getDatabase(env.dbPath);
    const conductorRestarted = new AutonomousConductor(dbRestarted, new WorkspaceManager(env.repoDir));
    const resumed = conductorRestarted.selectNextEligibleTask();
    assert.strictEqual(resumed?.id, 'T-REL-1');
    const stepResumed = conductorRestarted.stepTask('T-REL-1');
    assert.strictEqual(stepResumed.lifecycleStage, 'TEST');
    results.hostRestartRecovery = 'PASS';

    // 6. Concurrent task execution & file lock conflict detection
    const lockOk = env.runner.acquireFileLocks('T-REL-1', 'frontend_developer', ['app.txt']);
    const lockConflict = env.runner.acquireFileLocks('T-REL-2', 'backend_developer', ['app.txt']);
    const lockDisjoint = env.runner.acquireFileLocks('T-REL-2', 'backend_developer', ['other.txt']);
    assert.strictEqual(lockOk.acquired, true);
    assert.strictEqual(lockConflict.acquired, false);
    assert.strictEqual(lockDisjoint.acquired, true);
    results.concurrentTaskAndFileLocks = 'PASS';

    // 7. Failed database operation rolls back cleanly
    assert.throws(() => {
      env.db.prepare('INSERT INTO task_dependencies (task_id, depends_on_task_id) VALUES (?, ?)').run('NON_EXISTENT', 'T-REL-1');
    });
    results.failedDbOperation = 'PASS';

    // 8. Self-approval prevention & post-integration regression gate
    assert.throws(
      () => env.runner.recordReviewFinding({
        taskId: 'T-REL-1',
        attemptNo: 1,
        reviewerRole: 'frontend_developer',
        gateType: 'CODE',
        verdict: 'APPROVED',
        findings: ['self'],
      }),
      /SELF_APPROVAL_FORBIDDEN/
    );
    const gatesBeforeReg = env.runner.evaluateGates('T-REL-1');
    assert.strictEqual(gatesBeforeReg.readyForCompletion, false);
    results.independentGates = 'PASS';

    // 9. Workspace cleanup without deleting pre-existing user files
    const wsPath = env.wsMgr.createWorktree('T-REL-2', env.repoDir);
    assert.ok(fs.existsSync(wsPath));
    env.wsMgr.removeWorktree(wsPath, env.repoDir);
    assert.ok(!fs.existsSync(wsPath));
    assert.strictEqual(fs.readFileSync(path.join(env.repoDir, 'user_notes.txt'), 'utf8'), 'do not delete me\n');
    results.workspaceCleanupPreservesUserFiles = 'PASS';

    console.log(JSON.stringify({ status: 'RELIABILITY_SUITE_PASSED', checks: results }));
  } finally {
    env.db.close();
    fs.rmSync(env.tmpDir, { recursive: true, force: true });
  }
}

runReliabilitySuite();

