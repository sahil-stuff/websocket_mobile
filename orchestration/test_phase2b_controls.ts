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

function runPhase2BControlsTests() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'astra-p2b-'));
  const repoDir = path.join(tmpDir, 'repo');
  fs.mkdirSync(repoDir, { recursive: true });
  execSync('git init && git config user.email "t@e.com" && git config user.name "T"', { cwd: repoDir, stdio: 'pipe' });
  fs.writeFileSync(path.join(repoDir, 'a.js'), 'export const a = 1;\n');
  fs.writeFileSync(path.join(repoDir, 'b.js'), 'export const b = 1;\n');
  execSync('git add a.js b.js && git commit -m "init"', { cwd: repoDir, stdio: 'pipe' });

  const dbPath = path.join(tmpDir, 'p2b.db');
  const db = getDatabase(dbPath);
  const engine = new TaskEngine(db);
  const wsMgr = new WorkspaceManager(repoDir);
  const runner = new TeamRunner(db, wsMgr);
  const adapter = new AgentExecutionAdapter(db, runner);
  const conductor = new AutonomousConductor(db, wsMgr);

  try {
    engine.registerPhase('ASTRA-P2', 'Phase 2');
    engine.registerBatch('ASTRA-B2', 'ASTRA-P2', 'Batch 2', 'APPROVED_EXECUTION');
    engine.registerTask({ id: 'T-A', batchId: 'ASTRA-B2', title: 'Task A', description: 'A', agentRole: 'frontend_developer' });
    engine.registerTask({ id: 'T-B', batchId: 'ASTRA-B2', title: 'Task B', description: 'B', agentRole: 'frontend_developer' });
    engine.registerTask({ id: 'T-C', batchId: 'ASTRA-B2', title: 'Task C (Conflict A)', description: 'C', agentRole: 'backend_developer' });

    db.prepare('INSERT INTO task_metadata (task_id, milestone_id, source_doc, source_section, repo_root, lifecycle_stage, priority, target_files_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .run('T-A', 'T-A', 'doc.md', 'sec', repoDir, 'IMPLEMENT', 50, JSON.stringify(['a.js']));
    db.prepare('INSERT INTO task_metadata (task_id, milestone_id, source_doc, source_section, repo_root, lifecycle_stage, priority, target_files_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .run('T-B', 'T-B', 'doc.md', 'sec', repoDir, 'IMPLEMENT', 40, JSON.stringify(['b.js']));
    db.prepare('INSERT INTO task_metadata (task_id, milestone_id, source_doc, source_section, repo_root, lifecycle_stage, priority, target_files_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .run('T-C', 'T-C', 'doc.md', 'sec', repoDir, 'IMPLEMENT', 30, JSON.stringify(['a.js']));

    // 1. Priority & Specialist Reassignment affect scheduling
    conductor.setTaskPriority('T-B', 95);
    conductor.reassignTaskSpecialist('T-B', 'backend_developer');
    assert.strictEqual(conductor.selectNextEligibleTask()?.id, 'T-B');
    const stepB = conductor.stepTask('T-B');
    assert.strictEqual(stepB.packet?.roleId, 'backend_developer');

    // 2. Acknowledge host dispatch -> requestCancelTask preserves worktree & locks until confirmed
    adapter.acknowledgeHostDispatch(stepB.packet!.executionId, 'conv-host-running-1234');
    const wsPathB = (db.prepare("SELECT workspace_path FROM tasks WHERE id = 'T-B'").get() as any).workspace_path;
    assert(wsPathB && fs.existsSync(wsPathB));

    const cancelReq = conductor.requestCancelTask('T-B', 'Stop B safely');
    assert.strictEqual(cancelReq.status, 'CANCEL_REQUESTED');
    assert.strictEqual(cancelReq.awaitingHostConfirmation, true);
    assert(fs.existsSync(wsPathB), 'Worktree MUST stay preserved while CANCEL_REQUESTED');
    assert.strictEqual((db.prepare("SELECT COUNT(*) as c FROM file_locks WHERE task_id = 'T-B'").get() as any).c, 1);

    // Host confirms termination -> worktree cleaned & locks released
    const confirmed = conductor.confirmHostTermination(stepB.packet!.executionId, 'Host killed subagent');
    assert.strictEqual(confirmed.workspaceCleaned, true);
    assert(!fs.existsSync(wsPathB), 'Worktree should be cleaned after host confirmation');
    assert.strictEqual((db.prepare("SELECT COUNT(*) as c FROM file_locks WHERE task_id = 'T-B'").get() as any).c, 0);

    // 3. Quarantine override preserves worktree & file_locks and blocks conflicting T-C
    const stepA = conductor.stepTask('T-A');
    adapter.acknowledgeHostDispatch(stepA.packet!.executionId, 'conv-host-running-5678');
    const wsPathA = (db.prepare("SELECT workspace_path FROM tasks WHERE id = 'T-A'").get() as any).workspace_path;
    const quar = conductor.quarantineExecutionOverride(stepA.packet!.executionId, 'Host unreachable during emergency stop');
    assert.strictEqual(quar.quarantined, true);
    assert.strictEqual(quar.workspacePreserved, true);
    assert.strictEqual(quar.locksPreserved, true);
    assert(fs.existsSync(wsPathA), 'Worktree MUST remain preserved under QUARANTINED');
    assert.strictEqual((db.prepare("SELECT COUNT(*) as c FROM file_locks WHERE task_id = 'T-A'").get() as any).c, 1);

    // Conflicting task T-C on a.js must be blocked by T-A's preserved lock
    const stepC = conductor.stepTask('T-C');
    assert.strictEqual(stepC.action, 'BLOCKED');
    assert(stepC.reason?.includes('File'));

    // Host restart recovery preserves SUSPENDED / QUARANTINED state
    const db2 = getDatabase(dbPath);
    const cond2 = new AutonomousConductor(db2, wsMgr);
    const qRow = cond2.getQueueStatus().find((q) => q.taskId === 'T-A');
    assert.strictEqual(qRow?.eligibilityStatus, 'QUARANTINED_WORKSPACE');

    // 4. Phase-level execution runs T-B (READY) in ASTRA-B2
    const phaseStep = cond2.runPhase('ASTRA-B2');
    assert.strictEqual(phaseStep.action, 'INVOKE_SUBAGENT');
    assert.strictEqual(phaseStep.taskId, 'T-B');

    console.log(JSON.stringify({
      status: 'PHASE2B_CONTROLS_PASSED',
      checks: {
        priorityAndReassign: 'PASS',
        safeCancellationHandshake: 'PASS',
        quarantinePreservesWorkspaceAndLocks: 'PASS',
        concurrentConflictBlockedByQuarantine: 'PASS',
        restartRecoveryPreservesQuarantine: 'PASS',
        phaseLevelRun: 'PASS',
      },
    }));
  } finally {
    db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

runPhase2BControlsTests();

