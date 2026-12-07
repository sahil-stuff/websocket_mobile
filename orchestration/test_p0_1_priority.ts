import assert from 'assert';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { execSync } from 'child_process';
import { getDatabase } from './db';
import { TaskEngine } from './taskEngine';
import { WorkspaceManager } from './workspaceManager';
import { TeamRunner } from './teamRunner';
import { AutonomousConductor } from './autonomousConductor';
import { PriorityEngine } from './priorityEngine';

function runP01PriorityTests() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'astra-p01-'));
  const repoDir = path.join(tmpDir, 'repo');
  fs.mkdirSync(repoDir, { recursive: true });
  execSync('git init && git config user.email "t@e.com" && git config user.name "T"', { cwd: repoDir, stdio: 'pipe' });
  for (const f of ['a.js', 'b.js', 'c.js', 'd.js', 'e.js', 'f.js', 'g.js']) {
    fs.writeFileSync(path.join(repoDir, f), `export const ${f[0]} = 1;\n`);
  }
  execSync('git add . && git commit -m "init"', { cwd: repoDir, stdio: 'pipe' });

  const dbPath = path.join(tmpDir, 'p01.db');
  const db = getDatabase(dbPath);
  const engine = new TaskEngine(db);
  const wsMgr = new WorkspaceManager(repoDir);
  const runner = new TeamRunner(db, wsMgr);
  const conductor = new AutonomousConductor(db, wsMgr);
  const pe = new PriorityEngine(db, wsMgr);

  try {
    db.prepare('UPDATE workflow_settings SET max_concurrent_tasks = 2 WHERE id = 1').run();
    engine.registerPhase('ASTRA-P1', 'Phase 1');
    engine.registerPhase('ASTRA-P2', 'Phase 2');
    engine.registerBatch('ASTRA-B1', 'ASTRA-P1', 'Batch 1', 'APPROVED_EXECUTION');
    engine.registerBatch('ASTRA-B2', 'ASTRA-P2', 'Batch 2', 'APPROVED_EXECUTION');

    // Critical task with 2 downstream dependents vs quick-win low-risk task
    engine.registerTask({ id: 'T-CRIT', batchId: 'ASTRA-B1', title: 'Critical Auth', description: 'Crit', agentRole: 'backend_developer' });
    engine.registerTask({ id: 'T-DEP1', batchId: 'ASTRA-B1', title: 'Downstream 1', description: 'D1', agentRole: 'backend_developer', dependencies: ['T-CRIT'] });
    engine.registerTask({ id: 'T-DEP2', batchId: 'ASTRA-B1', title: 'Downstream 2', description: 'D2', agentRole: 'backend_developer', dependencies: ['T-DEP1'] });
    engine.registerTask({ id: 'T-QUICK', batchId: 'ASTRA-B2', title: 'Quick Win', description: 'QW', agentRole: 'frontend_developer' });
    engine.registerTask({ id: 'T-INFLIGHT', batchId: 'ASTRA-B2', title: 'In Flight', description: 'IF', agentRole: 'frontend_developer' });
    engine.registerTask({ id: 'T-VERIF-DEP', batchId: 'ASTRA-B2', title: 'Verified Dep', description: 'VD', agentRole: 'frontend_developer' });
    engine.registerTask({ id: 'T-WAIT-VERIF', batchId: 'ASTRA-B2', title: 'Waits on Verified', description: 'WV', agentRole: 'frontend_developer', dependencies: ['T-VERIF-DEP'] });
    engine.registerTask({ id: 'T-MISSING-META', batchId: 'ASTRA-B2', title: 'Missing Meta', description: 'MM', agentRole: 'frontend_developer' });
    engine.registerTask({ id: 'P1.03', batchId: 'ASTRA-B1', title: 'Privacy Authority', description: 'Blocked', agentRole: 'backend_developer' });

    db.prepare('INSERT INTO task_metadata (task_id, milestone_id, source_doc, source_section, repo_root, lifecycle_stage, priority, risk_level, target_files_json, acceptance_criteria_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .run('T-CRIT', 'T-CRIT', 'doc.md', 'sec', repoDir, 'IMPLEMENT', 50, 'CRITICAL', JSON.stringify(['a.js', 'b.js', 'c.js', 'd.js', 'e.js', 'f.js']), JSON.stringify(['AC1']));
    db.prepare('INSERT INTO task_metadata (task_id, milestone_id, source_doc, source_section, repo_root, lifecycle_stage, priority, risk_level, target_files_json, acceptance_criteria_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .run('T-DEP1', 'T-DEP1', 'doc.md', 'sec', repoDir, 'DISCOVER', 50, 'MEDIUM', JSON.stringify(['g.js']), JSON.stringify(['AC']));
    db.prepare('INSERT INTO task_metadata (task_id, milestone_id, source_doc, source_section, repo_root, lifecycle_stage, priority, risk_level, target_files_json, acceptance_criteria_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .run('T-DEP2', 'T-DEP2', 'doc.md', 'sec', repoDir, 'DISCOVER', 50, 'LOW', JSON.stringify(['g.js']), JSON.stringify(['AC']));
    db.prepare('INSERT INTO task_metadata (task_id, milestone_id, source_doc, source_section, repo_root, lifecycle_stage, priority, risk_level, target_files_json, acceptance_criteria_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .run('T-QUICK', 'T-QUICK', 'doc.md', 'sec', repoDir, 'IMPLEMENT', 50, 'LOW', JSON.stringify(['g.js']), JSON.stringify(['AC']));
    db.prepare('INSERT INTO task_metadata (task_id, milestone_id, source_doc, source_section, repo_root, lifecycle_stage, priority, risk_level, target_files_json, acceptance_criteria_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .run('T-INFLIGHT', 'T-INFLIGHT', 'doc.md', 'sec', repoDir, 'IMPLEMENT', 95, 'CRITICAL', JSON.stringify(['b.js']), JSON.stringify(['AC']));
    db.prepare('INSERT INTO task_metadata (task_id, milestone_id, source_doc, source_section, repo_root, lifecycle_stage, priority, risk_level, target_files_json, acceptance_criteria_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .run('T-VERIF-DEP', 'T-VERIF-DEP', 'doc.md', 'sec', repoDir, 'REGRESSION_TEST', 50, 'MEDIUM', JSON.stringify(['c.js']), JSON.stringify(['AC']));
    db.prepare('INSERT INTO task_metadata (task_id, milestone_id, source_doc, source_section, repo_root, lifecycle_stage, priority, risk_level, target_files_json, acceptance_criteria_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .run('T-WAIT-VERIF', 'T-WAIT-VERIF', 'doc.md', 'sec', repoDir, 'DISCOVER', 50, 'MEDIUM', JSON.stringify(['d.js']), JSON.stringify(['AC']));
    db.prepare('INSERT INTO task_metadata (task_id, milestone_id, source_doc, source_section, repo_root, lifecycle_stage, priority, risk_level, target_files_json, acceptance_criteria_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .run('T-MISSING-META', 'T-MISSING-META', 'doc.md', 'sec', repoDir, 'IMPLEMENT', 50, '', JSON.stringify([]), JSON.stringify([]));
    db.prepare('INSERT INTO task_metadata (task_id, milestone_id, source_doc, source_section, repo_root, lifecycle_stage, priority, risk_level, target_files_json, acceptance_criteria_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .run('P1.03', 'P1.03', 'doc.md', 'sec', repoDir, 'DISCOVER', 100, 'CRITICAL', JSON.stringify(['e.js']), JSON.stringify(['AC']));
    runner.registerBlocker('P1.03', 'ADR-01..08', 'Awaiting sign-off');

    // Mark T-INFLIGHT as IN_PROGRESS and T-VERIF-DEP as VERIFIED
    db.prepare("UPDATE tasks SET state = 'IN_PROGRESS' WHERE id = 'T-INFLIGHT'").run();
    db.prepare("UPDATE tasks SET state = 'VERIFIED' WHERE id = 'T-VERIF-DEP'").run();
    conductor.refreshAllDependencies();

    // 1. evaluate() has zero execution side effects & ranks T-CRIT over T-QUICK (critical work not displaced by quick-win)
    const preExecCount = (db.prepare('SELECT COUNT(*) as c FROM agent_executions').get() as any).c;
    const eval1 = conductor.getPriorityEvaluation();
    const postExecCount = (db.prepare('SELECT COUNT(*) as c FROM agent_executions').get() as any).c;
    assert.strictEqual(preExecCount, postExecCount);
    assert.strictEqual(eval1.recommendedNext?.taskId, 'T-CRIT');
    assert(eval1.inFlight.some((x) => x.taskId === 'T-INFLIGHT'));
    assert(!eval1.rankedEligible.some((x) => x.taskId === 'T-INFLIGHT'), 'In-flight task must not appear as new work');

    // 2. COMPLETED vs VERIFIED dependency satisfaction (T-WAIT-VERIF stays blocked when T-VERIF-DEP is VERIFIED)
    assert(eval1.blockedAndDeferred.dependencies.some((x) => x.taskId === 'T-WAIT-VERIF'));
    assert(eval1.blockedAndDeferred.humanDecisions.some((x) => x.taskId === 'P1.03'));

    // 3. Missing metadata flagged explicitly in unknownInputs (never invented)
    const mm = eval1.rankedEligible.find((x) => x.taskId === 'T-MISSING-META')!;
    assert(mm.unknownInputs.includes('risk_level') && mm.unknownInputs.includes('target_files') && mm.unknownInputs.includes('acceptance_criteria'));

    // 4. Role unavailability excludes backend_developer tasks cleanly
    db.prepare("INSERT INTO role_configs (role_id, enabled, updated_at) VALUES ('backend_developer', 0, ?) ON CONFLICT(role_id) DO UPDATE SET enabled = 0").run(Date.now());
    const evalDisabled = conductor.getPriorityEvaluation();
    assert(evalDisabled.blockedAndDeferred.roleDisabled.some((x) => x.taskId === 'T-CRIT'));
    db.prepare("UPDATE role_configs SET enabled = 1 WHERE role_id = 'backend_developer'").run();

    // 5. Parallel opportunities & active file lock impact
    db.prepare("UPDATE tasks SET state = 'READY' WHERE id = 'T-INFLIGHT'").run(); // free both slots
    const evalPar1 = conductor.getPriorityEvaluation();
    assert(evalPar1.parallelOpportunities.safeNow.length > 0);
    runner.acquireFileLocks('T-INFLIGHT', 'frontend_developer', ['g.js']);
    const evalParLocked = conductor.getPriorityEvaluation();
    assert(evalParLocked.blockedAndDeferred.fileAndDirtyConflicts.some((x) => x.taskId === 'T-QUICK'));
    runner.releaseFileLocks('T-INFLIGHT');

    // 6. Newly unblocked task promotion using persisted evidence
    db.prepare("UPDATE tasks SET state = 'COMPLETED', updated_at = ? WHERE id = 'T-VERIF-DEP'").run(Date.now() + 50);
    const evalUnblocked = conductor.getPriorityEvaluation();
    const wv = evalUnblocked.rankedEligible.find((x) => x.taskId === 'T-WAIT-VERIF')!;
    assert.strictEqual(wv.score?.unblockedPromotion, 10);

    // 7. PAUSED and STOP_AFTER_CURRENT enforcement on startRecommended()
    conductor.setControlMode('PAUSED', 'test');
    const pausedStart = conductor.startRecommended('T-CRIT');
    assert.strictEqual(pausedStart.started, false);
    assert.strictEqual(pausedStart.action, 'PAUSED');
    conductor.setControlMode('STOP_AFTER_CURRENT', 'test');
    const stopAfterStart = conductor.startRecommended('T-CRIT');
    assert.strictEqual(stopAfterStart.started, false);
    assert.strictEqual(stopAfterStart.action, 'PAUSED');
    conductor.setControlMode('RUNNING', 'test');

    // 8. Recommendation invalidated between evaluation & dispatch returns clear reason without silently dispatching another
    runner.registerBlocker('T-CRIT', 'ADR-TEST', 'Blocked mid-flight');
    const invStart = conductor.startRecommended('T-CRIT');
    assert.strictEqual(invStart.started, false);
    assert.strictEqual(invStart.action, 'INVALIDATED');
    db.prepare("UPDATE blockers_decisions SET status = 'RESOLVED' WHERE task_id = 'T-CRIT'").run();
    db.prepare("UPDATE tasks SET state = 'READY' WHERE id = 'T-CRIT'").run();

    // 9. Simultaneous startRecommended() requests -> first succeeds, second rejected without duplicate dispatch
    const s1 = conductor.startRecommended('T-CRIT');
    assert.strictEqual(s1.started, true);
    const s2 = conductor.startRecommended('T-CRIT');
    assert.strictEqual(s2.started, false);

    // 10. Priority changes after task completion (completing T-CRIT unblocks T-DEP1) & persisted snapshot survives restart
    db.prepare("UPDATE tasks SET state = 'COMPLETED', updated_at = ? WHERE id = 'T-CRIT'").run(Date.now() + 100);
    runner.releaseFileLocks('T-CRIT');
    const evalAfter = conductor.evaluateAndRecordPriority('test');
    assert(evalAfter.rankedEligible.some((x) => x.taskId === 'T-DEP1'));

    const db2 = getDatabase(dbPath);
    const cond2 = new AutonomousConductor(db2, wsMgr);
    const evalCount = (db2.prepare('SELECT COUNT(*) as c FROM priority_evaluations').get() as any).c;
    assert(evalCount >= 2);
    assert.strictEqual((db2.prepare("SELECT state FROM tasks WHERE id = 'P1.03'").get() as any).state, 'BLOCKED');
    cond2.getPriorityEvaluation();

    console.log(JSON.stringify({
      status: 'P0_1_PRIORITY_TESTS_PASSED',
      checks: {
        evaluateNoSideEffects: 'PASS',
        criticalNotDisplacedByQuickWin: 'PASS',
        inFlightExcludedFromNewWork: 'PASS',
        completedVsVerifiedDeps: 'PASS',
        p103Protection: 'PASS',
        missingMetadataFlaggedUnknown: 'PASS',
        roleUnavailableExcluded: 'PASS',
        parallelOpportunitiesAndFileLockImpact: 'PASS',
        unblockedPromotionWithPersistedEvidence: 'PASS',
        pausedAndStopAfterCurrentEnforced: 'PASS',
        invalidatedRecommendationRejectedClearly: 'PASS',
        noDuplicateDispatchOnSimultaneousStart: 'PASS',
        priorityReEvaluatedAfterCompletionAndRestart: 'PASS',
      },
    }));
  } finally {
    db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

runP01PriorityTests();
