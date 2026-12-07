import assert from 'assert';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { execSync } from 'child_process';
import { getDatabase } from './db';
import { TaskEngine } from './taskEngine';
import { WorkspaceManager } from './workspaceManager';
import { AutonomousConductor } from './autonomousConductor';
import { CommandCenterServer } from './commandCenterServer';
import { resolveDeveloperRole } from './roleRegistry';
import { discoverPlans } from './plansDiscovery';

function runP02RemediationTests() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'astra-p02-'));
  const repoDir = path.join(tmpDir, 'repo');
  fs.mkdirSync(repoDir, { recursive: true });
  execSync('git init && git config user.email "t@e.com" && git config user.name "T"', { cwd: repoDir, stdio: 'pipe' });
  fs.writeFileSync(path.join(repoDir, 'be.js'), 'export const be = 1;\n');
  fs.writeFileSync(path.join(repoDir, 'be2.js'), 'export const be2 = 1;\n');
  fs.writeFileSync(path.join(repoDir, 'fe.js'), 'export const fe = 1;\n');
  execSync('git add . && git commit -m "init"', { cwd: repoDir, stdio: 'pipe' });

  const dbPath = path.join(tmpDir, 'p02.db');
  const db = getDatabase(dbPath);
  const engine = new TaskEngine(db);
  const wsMgr = new WorkspaceManager(repoDir);
  const conductor = new AutonomousConductor(db, wsMgr);
  const server = new CommandCenterServer(db);

  try {
    // 1. Role resolution mappings
    assert.strictEqual(resolveDeveloperRole('orchestrator-backend'), 'backend_developer');
    assert.strictEqual(resolveDeveloperRole('backend_developer'), 'backend_developer');
    assert.strictEqual(resolveDeveloperRole('orchestrator-react-native'), 'mobile_developer');
    assert.strictEqual(resolveDeveloperRole('mobile_developer'), 'mobile_developer');
    assert.strictEqual(resolveDeveloperRole('frontend_developer'), 'frontend_developer');
    assert.strictEqual(resolveDeveloperRole('unknown-role'), 'frontend_developer');

    engine.registerPhase('ASTRA-P1', 'Phase 1');
    engine.registerBatch('ASTRA-B1', 'ASTRA-P1', 'Batch 1', 'APPROVED_EXECUTION');
    engine.registerTask({ id: 'P1.01', batchId: 'ASTRA-B1', title: 'Backend 1', description: 'B1', agentRole: 'orchestrator-backend' });
    engine.registerTask({ id: 'P1.02', batchId: 'ASTRA-B1', title: 'Backend 2', description: 'B2', agentRole: 'orchestrator-backend' });
    engine.registerTask({ id: 'FE-1', batchId: 'ASTRA-B1', title: 'Frontend 1', description: 'F1', agentRole: 'frontend_developer' });
    engine.registerTask({ id: 'P-PEND', batchId: 'ASTRA-B1', title: 'Pending Dep', description: 'PD', agentRole: 'orchestrator-react-native', dependencies: ['P1.01'] });

    db.prepare('INSERT INTO task_metadata (task_id, milestone_id, source_doc, source_section, repo_root, lifecycle_stage, target_files_json) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run('P1.01', 'P1.01', 'doc.md', 'sec', repoDir, 'AUDIT', JSON.stringify(['be.js', 'be2.js']));
    db.prepare('INSERT INTO task_metadata (task_id, milestone_id, source_doc, source_section, repo_root, lifecycle_stage, target_files_json) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run('P1.02', 'P1.02', 'doc.md', 'sec', repoDir, 'DISCOVER', JSON.stringify(['be2.js']));
    db.prepare('INSERT INTO task_metadata (task_id, milestone_id, source_doc, source_section, repo_root, lifecycle_stage, target_files_json) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run('FE-1', 'FE-1', 'doc.md', 'sec', repoDir, 'DISCOVER', JSON.stringify(['fe.js']));
    db.prepare('INSERT INTO task_metadata (task_id, milestone_id, source_doc, source_section, repo_root, lifecycle_stage, target_files_json) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run('P-PEND', 'P-PEND', 'doc.md', 'sec', repoDir, 'DISCOVER', JSON.stringify(['fe.js']));

    // 2. Dirty-overlap deduplication (unchanged conflict does not spam; changed conflict records new row)
    fs.writeFileSync(path.join(repoDir, 'be.js'), 'export const be = 2; // dirty\n');
    const d1 = conductor.stepTask('P1.01');
    const d2 = conductor.stepTask('P1.01');
    const d3 = conductor.stepTask('P1.01');
    assert.strictEqual(d1.action, 'BLOCKED');
    assert.strictEqual(d2.action, 'BLOCKED');
    assert.strictEqual(d3.action, 'BLOCKED');
    const countAfter3 = (db.prepare("SELECT COUNT(*) as c FROM orchestrator_decisions WHERE task_id = 'P1.01' AND decision_type = 'DIRTY_OVERLAP_DETECTED'").get() as any).c;
    assert.strictEqual(countAfter3, 1, 'Identical unchanged dirty conflict must not record duplicate decisions');

    // Change conflicting file set -> new DIRTY_OVERLAP_DETECTED decision IS recorded
    fs.writeFileSync(path.join(repoDir, 'be2.js'), 'export const be2 = 2; // dirty\n');
    const d4 = conductor.stepTask('P1.01');
    assert.strictEqual(d4.action, 'BLOCKED');
    const countAfterChange = (db.prepare("SELECT COUNT(*) as c FROM orchestrator_decisions WHERE task_id = 'P1.01' AND decision_type = 'DIRTY_OVERLAP_DETECTED'").get() as any).c;
    assert.strictEqual(countAfterChange, 2, 'Changed dirty conflict must record a new decision');

    // Clean dirty files -> disabled backend_developer blocks P1.02 while FE-1 remains eligible
    execSync('git checkout -- be.js be2.js', { cwd: repoDir, stdio: 'pipe' });
    db.prepare("INSERT INTO role_configs (role_id, enabled, updated_at) VALUES ('backend_developer', 0, ?) ON CONFLICT(role_id) DO UPDATE SET enabled = 0").run(Date.now());
    const evalDisabled = conductor.getPriorityEvaluation();
    assert(evalDisabled.blockedAndDeferred.roleDisabled.some((x) => x.taskId === 'P1.01' && x.resolvedRole === 'backend_developer'));
    assert(evalDisabled.blockedAndDeferred.roleDisabled.some((x) => x.taskId === 'P1.02' && x.resolvedRole === 'backend_developer'));
    assert(evalDisabled.rankedEligible.some((x) => x.taskId === 'FE-1' && x.resolvedRole === 'frontend_developer'));
    db.prepare("UPDATE role_configs SET enabled = 1 WHERE role_id = 'backend_developer'").run();

    // 3. Mutually exclusive overview counts
    const ov = server.getOverview();
    const sum =
      ov.completedMilestones +
      ov.verifiedMilestones +
      ov.inProgressTasks +
      ov.awaitingReviewTasks +
      ov.pendingTasks +
      ov.readyTasks +
      ov.blockedTasks +
      ov.failedTasks;
    assert.strictEqual(sum, ov.astraTotalTasks, `Expected mutually exclusive sum ${sum} === ${ov.astraTotalTasks}`);

    // 4. Physical-device derivation on ASTRA Plans
    const disc = discoverPlans({ plansDir: path.resolve(process.cwd(), 'astra_plans'), syncToDb: false });
    const byId = new Map(disc.milestonesDiscovered.map((m) => [m.id, m]));
    assert.strictEqual(byId.get('P2.05')?.requiresPhysicalDevice, true);
    assert.strictEqual(byId.get('P4.06')?.requiresPhysicalDevice, true);
    assert.strictEqual(byId.get('P4.01')?.requiresPhysicalDevice, false);
    assert.strictEqual(byId.get('P1.01')?.requiresPhysicalDevice, false);
    assert.strictEqual(byId.get('P1.02')?.requiresPhysicalDevice, false);

    console.log(JSON.stringify({
      status: 'P0_2_REMEDIATION_TESTS_PASSED',
      checks: {
        roleResolutionMappings: 'PASS',
        dirtyOverlapDeduplicatedAndReEvaluatedOnChange: 'PASS',
        disabledBackendBlocksP101P102NotFrontend: 'PASS',
        overviewCountsMutuallyExclusive: 'PASS',
        physicalDeviceDerivationAccurate: 'PASS',
      },
    }));
  } finally {
    db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

runP02RemediationTests();

