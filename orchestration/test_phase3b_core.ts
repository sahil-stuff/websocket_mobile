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
import { discoverPlans } from './plansDiscovery';

function runPhase3BTests() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'astra-p3b-'));
  const repoDir = path.join(tmpDir, 'repo');
  fs.mkdirSync(repoDir, { recursive: true });
  execSync('git init && git config user.email "t@e.com" && git config user.name "T"', { cwd: repoDir, stdio: 'pipe' });
  fs.writeFileSync(path.join(repoDir, 'a.js'), 'export const a = 1;\n');
  fs.writeFileSync(path.join(repoDir, 'b.js'), 'export const b = 1;\n');
  fs.writeFileSync(path.join(repoDir, 'c.js'), 'export const c = 1;\n');
  execSync('git add a.js b.js c.js && git commit -m "init"', { cwd: repoDir, stdio: 'pipe' });

  const dbPath = path.join(tmpDir, 'p3b.db');
  const db = getDatabase(dbPath);
  const engine = new TaskEngine(db);
  const wsMgr = new WorkspaceManager(repoDir);
  const runner = new TeamRunner(db, wsMgr);
  const adapter = new AgentExecutionAdapter(db, runner);
  const conductor = new AutonomousConductor(db, wsMgr);

  try {
    db.prepare('UPDATE workflow_settings SET max_concurrent_tasks = 2 WHERE id = 1').run();
    engine.registerPhase('ASTRA-P3', 'Phase 3');
    engine.registerBatch('ASTRA-B3', 'ASTRA-P3', 'Batch 3', 'APPROVED_EXECUTION');

    engine.registerTask({ id: 'T-1', batchId: 'ASTRA-B3', title: 'Task 1', description: 'T1', agentRole: 'frontend_developer' });
    engine.registerTask({ id: 'T-2', batchId: 'ASTRA-B3', title: 'Task 2', description: 'T2', agentRole: 'backend_developer' });
    engine.registerTask({ id: 'T-3', batchId: 'ASTRA-B3', title: 'Task 3 (Overlap T-1)', description: 'T3', agentRole: 'frontend_developer' });
    engine.registerTask({ id: 'P1.03', batchId: 'ASTRA-B3', title: 'Blocked Privacy', description: 'Blocked', agentRole: 'backend_developer' });

    db.prepare('INSERT INTO task_metadata (task_id, milestone_id, source_doc, source_section, repo_root, lifecycle_stage, priority, target_files_json, requires_physical_device) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .run('T-1', 'T-1', 'doc.md', 'sec', repoDir, 'IMPLEMENT', 90, JSON.stringify(['a.js']), 0);
    db.prepare('INSERT INTO task_metadata (task_id, milestone_id, source_doc, source_section, repo_root, lifecycle_stage, priority, target_files_json, requires_physical_device) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .run('T-2', 'T-2', 'doc.md', 'sec', repoDir, 'IMPLEMENT', 80, JSON.stringify(['b.js']), 1);
    db.prepare('INSERT INTO task_metadata (task_id, milestone_id, source_doc, source_section, repo_root, lifecycle_stage, priority, target_files_json, requires_physical_device) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .run('T-3', 'T-3', 'doc.md', 'sec', repoDir, 'IMPLEMENT', 85, JSON.stringify(['a.js']), 0);
    db.prepare('INSERT INTO task_metadata (task_id, milestone_id, source_doc, source_section, repo_root, lifecycle_stage, priority, target_files_json, requires_physical_device) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .run('P1.03', 'P1.03', 'doc.md', 'sec', repoDir, 'DISCOVER', 100, JSON.stringify(['c.js']), 0);
    runner.registerBlocker('P1.03', 'ADR-01..08', 'Awaiting sign-off');

    // 1 & 2 & 8: Concurrent non-conflicting slots (T-1 & T-2), T-3 skipped & READY with persisted reason, P1.03 stays BLOCKED
    const batch = conductor.stepAvailableSlots(2);
    const dispatchedIds = batch.directives.filter((d) => d.action === 'INVOKE_SUBAGENT').map((d) => d.taskId);
    assert.deepStrictEqual(dispatchedIds, ['T-1', 'T-2']);
    assert.strictEqual((db.prepare("SELECT state FROM tasks WHERE id = 'T-3'").get() as any).state, 'READY');
    assert.strictEqual((db.prepare("SELECT state FROM tasks WHERE id = 'P1.03'").get() as any).state, 'BLOCKED');
    assert(batch.skipped.some((s) => s.taskId === 'T-3' && s.reason.includes('a.js')));
    const skipDecision = db.prepare("SELECT * FROM orchestrator_decisions WHERE task_id = 'T-3' AND decision_type = 'ELIGIBILITY_EVALUATED'").get() as any;
    assert(skipDecision && skipDecision.reason.includes('a.js'));

    // 3: Idempotent dispatch acknowledgement
    const pkt1 = batch.directives.find((d) => d.taskId === 'T-1')!.packet!;
    const pkt2 = batch.directives.find((d) => d.taskId === 'T-2')!.packet!;
    const ack1 = adapter.acknowledgeHostDispatch(pkt1.executionId, 'conv-real-11111111', pkt1.dispatchNonce);
    assert.strictEqual(ack1.idempotent, false);
    const ack1Dup = adapter.acknowledgeHostDispatch(pkt1.executionId, 'conv-real-11111111', pkt1.dispatchNonce);
    assert.strictEqual(ack1Dup.idempotent, true);
    assert.throws(() => adapter.acknowledgeHostDispatch(pkt1.executionId, 'conv-other-99999999', pkt1.dispatchNonce), /DISPATCH_CONFLICT/);

    // 4: Simulated host crash after launch (journal = LAUNCHED) but before /ack preserves locks & worktree
    adapter.recordHostLaunch(pkt2.executionId, pkt2.dispatchNonce);
    db.prepare('UPDATE agent_executions SET deadline_at = ?, started_at = ? WHERE id = ?').run(Date.now() - 1000, Date.now() - 5000, pkt2.executionId);
    const recCount = adapter.recoverInterruptedExecutions();
    assert(recCount >= 1);
    const exec2 = db.prepare('SELECT dispatch_state, cancellation_state FROM agent_executions WHERE id = ?').get(pkt2.executionId) as any;
    assert.strictEqual(exec2.dispatch_state, 'UNCONFIRMED_HOST_LAUNCH');
    assert.strictEqual(exec2.cancellation_state, 'QUARANTINED');
    assert.strictEqual((db.prepare("SELECT state FROM tasks WHERE id = 'T-2'").get() as any).state, 'SUSPENDED');
    assert.strictEqual((db.prepare("SELECT COUNT(*) as c FROM file_locks WHERE task_id = 'T-2'").get() as any).c, 1);
    const wsT2 = (db.prepare("SELECT workspace_path FROM tasks WHERE id = 'T-2'").get() as any).workspace_path;
    assert(wsT2 && fs.existsSync(wsT2));

    // 5: Restart reconciliation preserves live conversation and quarantines absent ones
    const recHost = adapter.reconcileHostRestart(['conv-real-11111111']);
    assert.strictEqual(recHost.activeConfirmed, 1);
    assert.strictEqual(recHost.quarantined, 1);

    // 6: Stale QA evidence cannot pass verification
    const wsT1 = (db.prepare("SELECT workspace_path FROM tasks WHERE id = 'T-1'").get() as any).workspace_path;
    runner.recordTestReport({
      taskId: 'T-1',
      attemptNo: 1,
      command: 'npm test',
      passed: true,
      totalCases: 1,
      failedCases: 0,
      outputSummary: 'Initial pass',
    });
    assert.strictEqual(runner.evaluateGates('T-1').qaPassed, true);
    fs.writeFileSync(path.join(wsT1, 'a.js'), 'export const a = 2;\n');
    const staleGate = runner.evaluateGates('T-1');
    assert.strictEqual(staleGate.qaFresh, false);
    assert.strictEqual(staleGate.qaPassed, false);
    assert(staleGate.missingGates.includes('STALE_QA_EVIDENCE'));

    // 7: Physical-device gate: VERIFIED without device evidence, COMPLETED only with valid device evidence
    wsMgr.removeWorktree(wsT2, repoDir);
    db.prepare("UPDATE tasks SET state = 'TESTING', workspace_path = NULL WHERE id = 'T-2'").run();
    runner.releaseFileLocks('T-2');
    fs.writeFileSync(path.join(repoDir, 'b.js'), 'export const b = 2;\n');
    execSync('git add b.js && git commit -m "integrate b"', { cwd: repoDir, stdio: 'pipe' });
    runner.recordTestReport({ taskId: 'T-2', attemptNo: 1, command: 'jest', passed: true, totalCases: 2, failedCases: 0, outputSummary: 'QA pass' });
    runner.recordReviewFinding({ taskId: 'T-2', attemptNo: 1, reviewerRole: 'code_reviewer', gateType: 'CODE', verdict: 'APPROVED', findings: ['ok'] });
    db.prepare("INSERT INTO integration_history (task_id, repo_root, patch_path, files_changed_json, integrated_by, status, created_at) VALUES ('T-2', ?, 'p.patch', '[\"b.js\"]', 'integration_manager', 'APPLIED', ?)").run(repoDir, Date.now());
    runner.recordTestReport({ taskId: 'T-2', attemptNo: 1, command: 'jest reg', passed: true, totalCases: 2, failedCases: 0, outputSummary: 'Reg pass', reportKind: 'REGRESSION' });
    runner.setLifecycleStage('T-2', 'REGRESSION_TEST');

    const blockedDeviceStep = conductor.stepTask('T-2');
    assert.strictEqual(blockedDeviceStep.action, 'BLOCKED');
    assert.strictEqual((db.prepare("SELECT state FROM tasks WHERE id = 'T-2'").get() as any).state, 'VERIFIED');

    runner.recordTestReport({
      taskId: 'T-2',
      attemptNo: 1,
      command: 'adb-e2e',
      passed: true,
      totalCases: 1,
      failedCases: 0,
      outputSummary: 'Physical device verified',
      reportKind: 'PHYSICAL_DEVICE',
      deviceEvidence: { deviceId: 'emulator-or-usb-123', deviceModel: 'Pixel', buildCommitSha: runner.getHeadCommitSha(repoDir) || 'head' },
    });
    const completedT2 = conductor.stepTask('T-2');
    assert.strictEqual(completedT2.action, 'TASK_COMPLETED');
    assert.strictEqual((db.prepare("SELECT state FROM tasks WHERE id = 'T-2'").get() as any).state, 'COMPLETED');

    // Verify plansDiscovery derives requiresPhysicalDevice without defaulting mobile/device milestones to false
    const disc = discoverPlans({
      plansDir: path.resolve(process.cwd(), 'astra_plans'),
      syncToDb: false,
    });
    assert(disc.milestonesDiscovered.some((m) => m.requiresPhysicalDevice === true), 'Expected mobile/device milestones to require physical device');

    console.log(JSON.stringify({
      status: 'PHASE3B_CORE_TESTS_PASSED',
      checks: {
        concurrentNonConflictingSlots: 'PASS',
        overlappingTaskRemainsReadyWithReason: 'PASS',
        idempotentAckAndConflictGuard: 'PASS',
        crashBeforeAckPreservesLocksAndWorktree: 'PASS',
        restartReconciliationQuarantinesUncertain: 'PASS',
        staleQaEvidenceRejected: 'PASS',
        physicalDeviceGateVerifiedThenCompleted: 'PASS',
        p103RemainsBlocked: 'PASS',
        plansDiscoveryDerivesPhysicalDevice: 'PASS',
      },
    }));
  } finally {
    db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

runPhase3BTests();
