import assert from 'assert';
import fs from 'fs';
import os from 'os';
import path from 'path';
import http from 'http';
import { execSync } from 'child_process';
import { getDatabase } from './db';
import { TaskEngine } from './taskEngine';
import { WorkspaceManager } from './workspaceManager';
import { TeamRunner } from './teamRunner';
import { AgentExecutionAdapter } from './agentAdapter';
import { CommandCenterServer } from './commandCenterServer';

async function httpReq(port: number, method: string, urlPath: string, body?: unknown, headers?: Record<string, string>) {
  return new Promise<{ status: number; data: any }>((resolve, reject) => {
    const req = http.request(
      {
        hostname: '127.0.0.1',
        port,
        path: urlPath,
        method,
        headers: {
          ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
          ...(headers || {}),
        },
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          const text = Buffer.concat(chunks).toString('utf8');
          resolve({ status: res.statusCode || 0, data: text ? JSON.parse(text) : null });
        });
      }
    );
    req.on('error', reject);
    if (body !== undefined) req.write(JSON.stringify(body));
    req.end();
  });
}

async function runPhase3CServerTests() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'astra-p3c-'));
  const repoDir = path.join(tmpDir, 'repo');
  fs.mkdirSync(repoDir, { recursive: true });
  execSync('git init && git config user.email "t@e.com" && git config user.name "T"', { cwd: repoDir, stdio: 'pipe' });
  fs.writeFileSync(path.join(repoDir, 'x.js'), 'export const x = 1;\n');
  fs.writeFileSync(path.join(repoDir, 'y.js'), 'export const y = 1;\n');
  execSync('git add x.js y.js && git commit -m "init"', { cwd: repoDir, stdio: 'pipe' });

  const dbPath = path.join(tmpDir, 'p3c.db');
  const db = getDatabase(dbPath);
  const engine = new TaskEngine(db);
  const wsMgr = new WorkspaceManager(repoDir);
  const runner = new TeamRunner(db, wsMgr);
  const adapter = new AgentExecutionAdapter(db, runner);
  const server = new CommandCenterServer(db);
  const port = 4591;

  try {
    db.prepare('UPDATE workflow_settings SET max_concurrent_tasks = 2 WHERE id = 1').run();
    engine.registerPhase('ASTRA-P3', 'Phase 3');
    engine.registerBatch('ASTRA-B3', 'ASTRA-P3', 'Batch 3', 'APPROVED_EXECUTION');
    engine.registerTask({ id: 'T-X', batchId: 'ASTRA-B3', title: 'Task X', description: 'X', agentRole: 'frontend_developer' });
    engine.registerTask({ id: 'T-Y', batchId: 'ASTRA-B3', title: 'Task Y', description: 'Y', agentRole: 'backend_developer' });
    engine.registerTask({ id: 'P1.03', batchId: 'ASTRA-B3', title: 'Blocked Privacy', description: 'Blocked', agentRole: 'backend_developer' });
    db.prepare('INSERT INTO task_metadata (task_id, milestone_id, source_doc, source_section, repo_root, lifecycle_stage, priority, target_files_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .run('T-X', 'T-X', 'doc.md', 'sec', repoDir, 'IMPLEMENT', 90, JSON.stringify(['x.js']));
    db.prepare('INSERT INTO task_metadata (task_id, milestone_id, source_doc, source_section, repo_root, lifecycle_stage, priority, target_files_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .run('T-Y', 'T-Y', 'doc.md', 'sec', repoDir, 'IMPLEMENT', 80, JSON.stringify(['y.js']));
    db.prepare('INSERT INTO task_metadata (task_id, milestone_id, source_doc, source_section, repo_root, lifecycle_stage, priority, target_files_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .run('P1.03', 'P1.03', 'doc.md', 'sec', repoDir, 'DISCOVER', 100, JSON.stringify(['z.js']));
    runner.registerBlocker('P1.03', 'ADR-01..08', 'Awaiting sign-off');

    await server.start(port);

    // 1. Local-origin guard rejects non-local Origin
    const cross = await httpReq(port, 'POST', '/api/control/step-batch', {}, { Origin: 'https://evil.example.com' });
    assert.strictEqual(cross.status, 403);

    // 2. Payload validation on step-batch & heartbeat
    const badBatch = await httpReq(port, 'POST', '/api/control/step-batch', { maxSlots: 99 });
    assert.strictEqual(badBatch.status, 400);
    const badHb = await httpReq(port, 'POST', '/api/supervisor/heartbeat', { supervisorId: '' });
    assert.strictEqual(badHb.status, 400);

    // 3. POST /api/control/step-batch dispatches T-X and T-Y, keeps P1.03 BLOCKED
    const batchRes = await httpReq(port, 'POST', '/api/control/step-batch', { maxSlots: 2 });
    assert.strictEqual(batchRes.status, 200);
    assert.strictEqual(batchRes.data.directives.filter((d: any) => d.action === 'INVOKE_SUBAGENT').length, 2);
    assert.strictEqual((db.prepare("SELECT state FROM tasks WHERE id = 'P1.03'").get() as any).state, 'BLOCKED');

    // 4. Pending vs Active distinction
    const pendBefore = await httpReq(port, 'GET', '/api/dispatches/pending');
    assert.strictEqual(pendBefore.data.pending.length, 2);
    const actBefore = await httpReq(port, 'GET', '/api/dispatches/active');
    assert.strictEqual(actBefore.data.active.length, 0);

    const execX = pendBefore.data.pending.find((p: any) => p.taskId === 'T-X');
    const ackRes = await httpReq(port, 'POST', `/api/executions/${execX.executionId}/ack`, { agentConversationId: 'conv-phase3c-real-1234' });
    assert.strictEqual(ackRes.status, 200);

    const pendAfter = await httpReq(port, 'GET', '/api/dispatches/pending');
    assert.strictEqual(pendAfter.data.pending.length, 1);
    const actAfter = await httpReq(port, 'GET', '/api/dispatches/active');
    assert.strictEqual(actAfter.data.active.length, 1);
    assert.strictEqual(actAfter.data.active[0].hostConversationId, 'conv-phase3c-real-1234');

    // 5. Heartbeat + stale detection
    const hbRes = await httpReq(port, 'POST', '/api/supervisor/heartbeat', {
      supervisorId: 'host-sup-1',
      activeConversationIds: ['conv-phase3c-real-1234'],
      pid: 12345,
    });
    assert.strictEqual(hbRes.status, 200);
    assert.strictEqual(hbRes.data.status, 'ACTIVE');

    db.prepare('UPDATE supervisor_heartbeats SET last_heartbeat_at = ? WHERE supervisor_id = ?').run(Date.now() - 120000, 'host-sup-1');
    const staleHealth = await httpReq(port, 'GET', '/api/supervisor/health?staleMs=45000');
    assert.strictEqual(staleHealth.status, 200);
    assert.strictEqual(staleHealth.data.status, 'STALLED');
    assert.strictEqual(staleHealth.data.stalledCount, 1);

    // 6. POST /api/control/recover preserves uncertain worktree & file locks
    db.prepare('UPDATE agent_executions SET deadline_at = ?, started_at = ? WHERE id = ?').run(Date.now() - 1000, Date.now() - 5000, execX.executionId);
    const recRes = await httpReq(port, 'POST', '/api/control/recover', {});
    assert.strictEqual(recRes.status, 200);
    assert(recRes.data.quarantined.length >= 1);
    assert.strictEqual((db.prepare("SELECT COUNT(*) as c FROM file_locks WHERE task_id = 'T-X'").get() as any).c, 1);

    console.log(JSON.stringify({
      status: 'PHASE3C_SERVER_TESTS_PASSED',
      checks: {
        localOriginGuard: 'PASS',
        payloadValidation: 'PASS',
        stepBatchDispatchesNonConflicting: 'PASS',
        pendingVsActiveDistinction: 'PASS',
        heartbeatAndStaleDetection: 'PASS',
        recoveryPreservesUncertainLocks: 'PASS',
        p103RemainsBlocked: 'PASS',
      },
    }));
  } finally {
    await server.stop();
    db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

runPhase3CServerTests();

