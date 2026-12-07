import assert from 'assert';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { execSync } from 'child_process';
import { getDatabase } from './db';
import { TaskEngine } from './taskEngine';
import { WorkspaceManager } from './workspaceManager';
import { TeamRunner } from './teamRunner';
import { CommandCenterServer } from './commandCenterServer';
import { AntigravityHostSupervisor, HostConversationInfo, HostTransport } from './hostSupervisor';

class ControlledHostTransport implements HostTransport {
  public available = true;
  public createCalls = 0;
  public conversations = new Map<string, HostConversationInfo>();
  public results = new Map<string, any>();

  async isAvailable(): Promise<boolean> {
    return this.available;
  }

  async createConversation(params: { title: string; prompt: string }): Promise<HostConversationInfo> {
    this.createCalls += 1;
    const id = `conv-host-real-${this.createCalls}-${Date.now()}`;
    const info: HostConversationInfo = { id, runState: 'RUN_STATE_RUNNING', summary: params.title };
    this.conversations.set(id, info);
    return info;
  }

  async getConversation(conversationId: string): Promise<HostConversationInfo | null> {
    return this.conversations.get(conversationId) || null;
  }

  async extractResult(conversationId: string, dispatchNonce: string): Promise<any | null> {
    const r = this.results.get(dispatchNonce);
    if (!r) return null;
    return { ...r, dispatchNonce, agentConversationId: conversationId };
  }
}

async function runPhase3DSupervisorTests() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'astra-p3d-'));
  const repoDir = path.join(tmpDir, 'repo');
  fs.mkdirSync(repoDir, { recursive: true });
  execSync('git init && git config user.email "t@e.com" && git config user.name "T"', { cwd: repoDir, stdio: 'pipe' });
  fs.writeFileSync(path.join(repoDir, 'm1.js'), 'export const m1 = 1;\n');
  fs.writeFileSync(path.join(repoDir, 'm2.js'), 'export const m2 = 1;\n');
  execSync('git add m1.js m2.js && git commit -m "init"', { cwd: repoDir, stdio: 'pipe' });

  const m1Id = `M3D-1-${Date.now()}`;
  const m2Id = `M3D-2-${Date.now()}`;
  const dbPath = path.join(tmpDir, 'p3d.db');
  const journalPath = path.join(tmpDir, 'supervisor-journal.json');
  const db = getDatabase(dbPath);
  const engine = new TaskEngine(db);
  const wsMgr = new WorkspaceManager(repoDir);
  const runner = new TeamRunner(db, wsMgr);
  const server = new CommandCenterServer(db);
  const port = 4592;
  const transport = new ControlledHostTransport();

  try {
    db.prepare('UPDATE workflow_settings SET max_concurrent_tasks = 2 WHERE id = 1').run();
    engine.registerPhase('ASTRA-P3', 'Phase 3');
    engine.registerBatch('ASTRA-B3', 'ASTRA-P3', 'Batch 3', 'APPROVED_EXECUTION');
    engine.registerTask({ id: m1Id, batchId: 'ASTRA-B3', title: 'Milestone 1', description: 'M1', agentRole: 'frontend_developer' });
    engine.registerTask({ id: m2Id, batchId: 'ASTRA-B3', title: 'Milestone 2', description: 'M2', agentRole: 'backend_developer' });
    engine.registerTask({ id: 'P1.03', batchId: 'ASTRA-B3', title: 'Privacy Authority', description: 'Blocked', agentRole: 'backend_developer' });
    db.prepare('INSERT INTO task_metadata (task_id, milestone_id, source_doc, source_section, repo_root, lifecycle_stage, priority, target_files_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .run(m1Id, m1Id, 'doc.md', 'sec', repoDir, 'IMPLEMENT', 90, JSON.stringify(['m1.js']));
    db.prepare('INSERT INTO task_metadata (task_id, milestone_id, source_doc, source_section, repo_root, lifecycle_stage, priority, target_files_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .run(m2Id, m2Id, 'doc.md', 'sec', repoDir, 'IMPLEMENT', 80, JSON.stringify(['m2.js']));
    db.prepare('INSERT INTO task_metadata (task_id, milestone_id, source_doc, source_section, repo_root, lifecycle_stage, priority, target_files_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .run('P1.03', 'P1.03', 'doc.md', 'sec', repoDir, 'DISCOVER', 100, JSON.stringify(['p.js']));
    runner.registerBlocker('P1.03', 'ADR-01..08', 'Awaiting sign-off');

    await server.start(port);
    const serverUrl = `http://127.0.0.1:${port}`;

    // 1. Host unavailable: graceful handling without fabricated conversation IDs
    transport.available = false;
    const sup1 = new AntigravityHostSupervisor({ serverUrl, supervisorId: 'sup-test', journalPath, transport });
    const unavail = await sup1.runOnce();
    assert.strictEqual(unavail.hostAvailable, false);
    assert.strictEqual(transport.createCalls, 0);

    // 2. Host available: launches M-1 & M-2 concurrently, preserves P1.03 BLOCKED
    transport.available = true;
    const t1 = await sup1.runOnce();
    assert.strictEqual(t1.launched, 2);
    assert.strictEqual(t1.acknowledged, 2);
    assert.strictEqual((db.prepare("SELECT state FROM tasks WHERE id = 'P1.03'").get() as any).state, 'BLOCKED');

    // 3. Duplicate prevention on subsequent tick while both are RUNNING
    const t2 = await sup1.runOnce();
    assert.strictEqual(t2.launched, 0);
    assert.strictEqual(transport.createCalls, 2);

    // 4. Simulate crash after launch before ack + completion during restart
    const execM1 = db.prepare('SELECT id, host_conversation_id, input_json FROM agent_executions WHERE task_id = ? AND status = ?').get(m1Id, 'RUNNING') as any;
    const pktM1 = JSON.parse(execM1.input_json);
    const convM1 = execM1.host_conversation_id;
    // Revert DB row to AWAITING_HOST_DISPATCH as if crash occurred right before /ack HTTP call
    db.prepare("UPDATE agent_executions SET dispatch_state = 'AWAITING_HOST_DISPATCH', host_conversation_id = NULL WHERE id = ?").run(execM1.id);
    // Update journal to LAUNCHED (not ACKNOWLEDGED) & mark conversation IDLE with result ready
    const jArr = JSON.parse(fs.readFileSync(journalPath, 'utf8'));
    const jM1 = jArr.find((x: any) => x.dispatchNonce === pktM1.dispatchNonce);
    jM1.status = 'LAUNCHED';
    fs.writeFileSync(journalPath, JSON.stringify(jArr, null, 2));
    transport.conversations.get(convM1)!.runState = 'RUN_STATE_IDLE';
    transport.results.set(pktM1.dispatchNonce, {
      roleId: 'frontend_developer',
      succeeded: true,
      workPerformed: 'Implemented M-1',
      filesChanged: ['m1.js'],
      decisionsAndAssumptions: ['Used isolated worktree'],
      outstandingIssues: [],
      evidenceRefs: ['m1.js'],
    });

    // Restart new supervisor instance: must retroactively ack convM1 without duplicate launch, then submit result -> TEST
    const sup2 = new AntigravityHostSupervisor({ serverUrl, supervisorId: 'sup-test', journalPath, transport });
    const rec = await sup2.reconcileOnStartup();
    assert(rec.activeConversations.includes(convM1));
    assert.strictEqual(transport.createCalls, 2);
    const t3 = await sup2.runOnce();
    assert.strictEqual(t3.submitted, 1);
    assert.strictEqual((db.prepare('SELECT state FROM tasks WHERE id = ?').get(m1Id) as any).state, 'TESTING');

    // 5. Uncertain conversation absent from host on restart -> quarantined with locks & worktree preserved
    const execM2 = db.prepare('SELECT id, host_conversation_id FROM agent_executions WHERE task_id = ? AND status = ?').get(m2Id, 'RUNNING') as any;
    transport.conversations.delete(execM2.host_conversation_id);
    const sup3 = new AntigravityHostSupervisor({ serverUrl, supervisorId: 'sup-test', journalPath, transport });
    await sup3.reconcileOnStartup();
    const m2ExecAfter = db.prepare('SELECT cancellation_state, dispatch_state FROM agent_executions WHERE id = ?').get(execM2.id) as any;
    assert.strictEqual(m2ExecAfter.cancellation_state, 'QUARANTINED');
    assert.strictEqual((db.prepare('SELECT COUNT(*) as c FROM file_locks WHERE task_id = ?').get(m2Id) as any).c, 1);

    // 6. Pause dispatches does not terminate active agents; graceful stop sends STOPPED heartbeat
    db.prepare("UPDATE orchestrator_control SET mode = 'PAUSED' WHERE id = 1").run();
    const tPaused = await sup3.runOnce();
    assert.strictEqual(tPaused.launched, 0);
    await sup3.stop();
    const supRow = db.prepare("SELECT status FROM supervisor_heartbeats WHERE supervisor_id = 'sup-test'").get() as any;
    assert.strictEqual(supRow.status, 'STOPPED');

    console.log(JSON.stringify({
      status: 'PHASE3D_SUPERVISOR_TESTS_PASSED',
      checks: {
        hostUnavailableGraceful: 'PASS',
        concurrentDispatchAndAck: 'PASS',
        duplicateLaunchPrevention: 'PASS',
        crashBeforeAckReconciliation: 'PASS',
        completionDuringRestartSubmitted: 'PASS',
        absentConversationQuarantinedWithLocks: 'PASS',
        pauseAndGracefulShutdown: 'PASS',
        p103RemainsBlocked: 'PASS',
      },
    }));
  } finally {
    await server.stop();
    db.close();
    fs.rmSync(path.resolve(process.cwd(), '.orchestrator', 'worktrees', m1Id.toLowerCase()), { recursive: true, force: true });
    fs.rmSync(path.resolve(process.cwd(), '.orchestrator', 'worktrees', m2Id.toLowerCase()), { recursive: true, force: true });
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

runPhase3DSupervisorTests();
