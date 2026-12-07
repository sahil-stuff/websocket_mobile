import assert from 'assert';
import fs from 'fs';
import os from 'os';
import path from 'path';
import Database from 'better-sqlite3';
import { getDatabase } from './db';

function runMigrationTest() {
  const backupsDir = path.resolve(process.cwd(), '.orchestrator/backups');
  const preV7Backups = fs.readdirSync(backupsDir).filter((f) => f.startsWith('orchestrator-pre-v7-')).sort();
  assert(preV7Backups.length > 0, 'Pre-v7 backup must exist before migration test');
  const latestBackup = path.join(backupsDir, preV7Backups[preV7Backups.length - 1]);

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'astra-mig-v7-'));
  const tmpDbPath = path.join(tmpDir, 'populated-v6.db');
  fs.copyFileSync(latestBackup, tmpDbPath);

  try {
    // Seed representative historical orchestrator_decisions into the v6 copy before migrating
    const preDb = new Database(tmpDbPath);
    const seedStmt = preDb.prepare(
      'INSERT INTO orchestrator_decisions (task_id, decision_type, summary, reason, details_json, actor, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
    );
    seedStmt.run('P2.06', 'TASK_SELECTED', 'Selected P2.06', 'Highest priority READY', '{}', 'autonomous_conductor', 1795772400000);
    seedStmt.run('P2.06', 'SPECIALIST_ASSIGNED', 'Assigned frontend_developer', 'IMPLEMENT stage', '{}', 'autonomous_conductor', 1795772500000);
    seedStmt.run('P1.03', 'PAUSED_OR_BLOCKED', 'Blocked P1.03', 'ADR-01..08 open', '{}', 'autonomous_conductor', 1795772600000);

    const preTasks = (preDb.prepare('SELECT COUNT(*) as c FROM tasks').get() as any).c;
    const preExecs = (preDb.prepare('SELECT COUNT(*) as c FROM agent_executions').get() as any).c;
    const preDecisions = (preDb.prepare('SELECT COUNT(*) as c FROM orchestrator_decisions').get() as any).c;
    assert(preDecisions >= 3);
    preDb.close();

    // Run Schema v7 migration via getDatabase()
    const migDb = getDatabase(tmpDbPath);
    const maxVer = (migDb.prepare('SELECT MAX(version) as v FROM schema_migrations').get() as any).v;
    assert(maxVer >= 7);

    // Verify row counts & historical contents preserved
    const postTasks = (migDb.prepare('SELECT COUNT(*) as c FROM tasks').get() as any).c;
    const postExecs = (migDb.prepare('SELECT COUNT(*) as c FROM agent_executions').get() as any).c;
    const postDecisions = (migDb.prepare('SELECT COUNT(*) as c FROM orchestrator_decisions').get() as any).c;
    assert.strictEqual(postTasks, preTasks);
    assert.strictEqual(postExecs, preExecs);
    assert.strictEqual(postDecisions, preDecisions);

    // Verify historical agent_executions are accurately backfilled (never mislabeled AWAITING_HOST_DISPATCH)
    const mislabeled = (migDb.prepare("SELECT COUNT(*) as c FROM agent_executions WHERE status IN ('SUCCEEDED', 'FAILED') AND dispatch_state = 'AWAITING_HOST_DISPATCH'").get() as any).c;
    assert.strictEqual(mislabeled, 0);
    const completedExecs = (migDb.prepare("SELECT COUNT(*) as c FROM agent_executions WHERE status = 'SUCCEEDED' AND dispatch_state = 'COMPLETED'").get() as any).c;
    assert.strictEqual(completedExecs, 19);

    // Verify expanded CHECK constraint & index exist
    const idx = migDb.prepare("SELECT name FROM sqlite_master WHERE type='index' AND name='idx_orch_decisions_task'").get();
    assert(idx, 'idx_orch_decisions_task must exist');
    migDb.prepare(
      'INSERT INTO orchestrator_decisions (task_id, decision_type, summary, reason, details_json, actor, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
    ).run('P2.06', 'CANCELLATION_QUARANTINED', 'Test quarantine', 'Host unreachable', '{}', 'operator', Date.now());

    // Verify integrity and foreign keys
    assert.deepStrictEqual(migDb.prepare('PRAGMA foreign_key_check').all(), []);
    assert.deepStrictEqual(migDb.prepare('PRAGMA integrity_check').all(), [{ integrity_check: 'ok' }]);

    migDb.close();
    console.log(JSON.stringify({
      status: 'POPULATED_V7_MIGRATION_PASSED',
      backupUsed: latestBackup,
      preTasks,
      postTasks,
      preExecs,
      postExecs,
      preDecisions,
      postDecisions,
      mislabeledHistorical: mislabeled,
      completedExecsAccurate: completedExecs,
    }));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

runMigrationTest();
