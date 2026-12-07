import assert from 'assert';
import fs from 'fs';
import os from 'os';
import path from 'path';
import Database from 'better-sqlite3';
import { getDatabase } from './db';

function runPopulatedV8MigrationTest() {
  const backupsDir = path.resolve(process.cwd(), '.orchestrator', 'backups');
  const v8Backups = fs
    .readdirSync(backupsDir)
    .filter((f) => f.startsWith('orchestrator-pre-v8-') && f.endsWith('.db'))
    .sort();
  assert(v8Backups.length > 0, 'Expected at least one pre-v8 backup in .orchestrator/backups');
  const backupPath = path.join(backupsDir, v8Backups[v8Backups.length - 1]);

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'astra-v8-mig-'));
  const copyPath = path.join(tmpDir, 'populated-copy.db');
  fs.copyFileSync(backupPath, copyPath);

  try {
    const preDb = new Database(copyPath, { readonly: true });
    const preTasks = (preDb.prepare('SELECT COUNT(*) as c FROM tasks').get() as { c: number }).c;
    const preExecs = (preDb.prepare('SELECT COUNT(*) as c FROM agent_executions').get() as { c: number }).c;
    const preDecisions = (preDb.prepare('SELECT COUNT(*) as c FROM orchestrator_decisions').get() as { c: number }).c;
    const preP103 = preDb.prepare('SELECT state FROM tasks WHERE id = ?').get('P1.03') as { state: string } | undefined;
    preDb.close();

    // Run Schema v8 migration on populated copy
    const db = getDatabase(copyPath);

    const postTasks = (db.prepare('SELECT COUNT(*) as c FROM tasks').get() as { c: number }).c;
    const postExecs = (db.prepare('SELECT COUNT(*) as c FROM agent_executions').get() as { c: number }).c;
    const postDecisions = (db.prepare('SELECT COUNT(*) as c FROM orchestrator_decisions').get() as { c: number }).c;
    const postP103 = db.prepare('SELECT state FROM tasks WHERE id = ?').get('P1.03') as { state: string } | undefined;
    assert.strictEqual(postTasks, preTasks);
    assert.strictEqual(postExecs, preExecs);
    assert.strictEqual(postDecisions, preDecisions);
    assert.strictEqual(postP103?.state, preP103?.state);

    // Verify historical rows were not mislabeled
    const mislabeledHistorical = (
      db.prepare("SELECT COUNT(*) as c FROM agent_executions WHERE dispatch_state = 'AWAITING_HOST_DISPATCH' AND status IN ('SUCCEEDED', 'FAILED')").get() as { c: number }
    ).c;
    assert.strictEqual(mislabeledHistorical, 0);

    // Verify new v8 columns & tables
    const metaCols = (db.prepare('PRAGMA table_info(task_metadata)').all() as { name: string }[]).map((c) => c.name);
    assert(metaCols.includes('requires_physical_device'), 'Missing task_metadata.requires_physical_device');

    const execCols = (db.prepare('PRAGMA table_info(agent_executions)').all() as { name: string }[]).map((c) => c.name);
    assert(execCols.includes('deadline_at') && execCols.includes('recovery_reason'), 'Missing agent_executions v8 columns');

    const testCols = (db.prepare('PRAGMA table_info(test_reports)').all() as { name: string }[]).map((c) => c.name);
    assert(testCols.includes('report_kind') && testCols.includes('device_evidence_json'), 'Missing test_reports v8 columns');

    const tables = (db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as { name: string }[]).map((t) => t.name);
    assert(tables.includes('supervisor_heartbeats'), 'Missing supervisor_heartbeats');
    assert(tables.includes('host_dispatch_journal'), 'Missing host_dispatch_journal');

    // Verify expanded CHECK constraint accepts new Phase 3 decision types
    db.prepare(`
      INSERT INTO orchestrator_decisions (task_id, decision_type, summary, reason, details_json, actor, created_at)
      VALUES (?, 'BATCH_DISPATCHED', 'Test batch', 'Populated v8 check', '{}', 'migration_test', ?)
    `).run('P1.03', Date.now());
    db.prepare("DELETE FROM orchestrator_decisions WHERE actor = 'migration_test'").run();

    // Integrity & FK checks
    const integrity = db.pragma('integrity_check') as { integrity_check: string }[];
    assert.strictEqual(integrity[0]?.integrity_check, 'ok');
    const fk = db.pragma('foreign_key_check') as any[];
    assert.strictEqual(fk.length, 0);

    const migRow = db.prepare('SELECT version FROM schema_migrations WHERE version = 8').get() as { version: number } | undefined;
    assert.strictEqual(migRow?.version, 8);

    console.log(JSON.stringify({
      status: 'POPULATED_V8_MIGRATION_PASSED',
      backupUsed: backupPath,
      preTasks,
      postTasks,
      preExecs,
      postExecs,
      preDecisions,
      postDecisions,
      mislabeledHistorical,
      p103State: postP103?.state,
      integrity: integrity[0]?.integrity_check,
      foreignKeyErrors: fk.length,
    }));
    db.close();
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

runPopulatedV8MigrationTest();

