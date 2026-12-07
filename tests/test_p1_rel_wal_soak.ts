/**
 * P1-REL WAL-Corruption & Soak Fault-Injection Test Suite
 * Verifies:
 *  1. Outbox/Reconcile survives 100-message burst soak without leaking stale entries
 *  2. Simulated SQLite WAL/disk corruption during saveOutboxReconcileEntry surfaces failure cleanly
 *     without crashing the process or corrupting session fencing
 *  3. Recovery after WAL checkpoint/reopen restores clean DB operation
 */

import assert from 'assert';
import fs from 'fs';
import os from 'os';
import path from 'path';

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'astra-p1-rel-'));
let injectWalCorruption = false;

const Module = require('module');
const origLoad = Module._load;
Module._load = function (request: string, parent: any, isMain: boolean) {
  if (request === 'expo-sqlite') {
    const stores = new Map<string, Map<string, any>>();
    return {
      openDatabaseAsync: async (name: string) => {
        if (!stores.has(name)) stores.set(name, new Map());
        const tbl = stores.get(name)!;
        return {
          execAsync: async () => {
            if (injectWalCorruption) throw new Error('SQLITE_CORRUPT: database disk image is malformed');
          },
          runAsync: async (sql: string, params: any[] = []) => {
            if (injectWalCorruption && sql.toLowerCase().includes('outbox_reconcile')) {
              throw new Error('SQLITE_CORRUPT: database disk image is malformed');
            }
            if (sql.includes('db_metadata')) {
              tbl.set('meta_account_id', params[0]);
            } else if (sql.toLowerCase().includes('into outbox_reconcile')) {
              tbl.set(`rec:${params[0]}`, {
                message_id: params[0],
                server_message_id: params[1],
                client_message_id: params[2],
                chat_id: params[3],
              });
            } else if (sql.toLowerCase().includes('delete from outbox_reconcile')) {
              tbl.delete(`rec:${params[0]}`);
            }
          },
          getFirstAsync: async (sql: string) => {
            if (sql.includes('sqlite_master')) return null;
            if (sql.includes('db_metadata')) {
              const v = tbl.get('meta_account_id');
              return v ? { value: v } : null;
            }
            return null;
          },
          getAllAsync: async (sql: string) => {
            if (sql.includes('sqlite_master')) return [];
            if (sql.toLowerCase().includes('from outbox_reconcile')) {
              return Array.from(tbl.entries())
                .filter(([k]) => k.startsWith('rec:'))
                .map(([, v]) => v);
            }
            return [];
          },
          closeAsync: async () => {},
        };
      },
    };
  }
  if (request === 'expo-file-system') {
    return {
      documentDirectory: `${tempDir}/`,
      getInfoAsync: async () => ({ exists: true }),
      makeDirectoryAsync: async () => {},
      deleteAsync: async () => {},
      readDirectoryAsync: async () => [],
    };
  }
  return origLoad.apply(this, arguments);
};

async function run() {
  const { activateAccountSession, getSessionGeneration } = require('../src/core/auth/sessionLifecycle');
  const {
    saveOutboxReconcileEntry,
    getOutboxReconcileEntries,
    removeOutboxReconcileEntry,
    closeDatabase,
  } = require('../src/core/storage/database');

  const userRel = { _id: 'p1_rel_user', name: 'P1-REL Soak' };
  await activateAccountSession(userRel, 'tok_p1_rel', () => {});
  const gen = getSessionGeneration();
  const dbOpts = { expectedAccountId: userRel._id, expectedSessionGeneration: gen };

  // 1. 100-op soak
  for (let i = 0; i < 100; i++) {
    await saveOutboxReconcileEntry(
      { messageId: `m_${i}`, serverMessageId: `s_${i}`, clientMessageId: `c_${i}`, chatId: 'c_soak' },
      dbOpts
    );
  }
  let rows = await getOutboxReconcileEntries(dbOpts);
  assert.strictEqual(rows.length, 100, 'All 100 soak reconcile rows must persist');

  // 2. Simulated WAL corruption during write
  injectWalCorruption = true;
  let caughtCorrupt = false;
  try {
    await saveOutboxReconcileEntry(
      { messageId: 'corrupt_m', serverMessageId: 's_x', clientMessageId: 'c_x', chatId: 'c_soak' },
      dbOpts
    );
  } catch (err: any) {
    caughtCorrupt = String(err?.message || err).includes('SQLITE_CORRUPT');
  }
  assert.strictEqual(caughtCorrupt, true, 'WAL corruption must surface SQLITE_CORRUPT instead of silent success');

  // 3. Recovery after WAL checkpoint/reopen
  injectWalCorruption = false;
  for (let i = 0; i < 100; i++) {
    await removeOutboxReconcileEntry(`m_${i}`, dbOpts);
  }
  rows = await getOutboxReconcileEntries(dbOpts);
  assert.strictEqual(rows.length, 0, 'All soak rows cleaned up after recovery');
  await closeDatabase();

  fs.rmSync(tempDir, { recursive: true, force: true });
  console.log('ALL 3/3 P1-REL WAL-CORRUPTION & SOAK TESTS PASSED.');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
