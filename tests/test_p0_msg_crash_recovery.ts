/**
 * ASTRA P0-MSG Persistent Reconciliation & Crash Recovery Test Suite
 *
 * Tests:
 * 1. Socket ACK succeeds, message_outbox update fails -> saved in outbox_reconcile ->
 *    simulated app restart hydrates reconcilePendingMap -> reconciles to SERVER_ACCEPTED with 0 resends.
 * 2. HTTP fallback succeeds, message_outbox update fails -> persisted -> restart -> 0 resends.
 * 3. Per-account isolation: Account A outbox_reconcile rows never leak to Account B.
 * 4. Corrupted/failing outbox_reconcile query degrades gracefully without crashing outboxService.
 */
export {};

// eslint-disable-next-line @typescript-eslint/no-var-requires
const Module = require('module');

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new Error(`Assertion failed: ${message}`);
  }
}

interface MockAccountDb {
  tables: Set<string>;
  metadata: Map<string, string>;
  outbox: Map<string, any>;
  reconcile: Map<string, any>;
  failStatusUpdateOnce: boolean;
  failReconcileRead: boolean;
  execAsync: (sql: string) => Promise<void>;
  runAsync: (sql: string, params?: any[]) => Promise<{ changes: number }>;
  getFirstAsync: (sql: string, params?: any[]) => Promise<any>;
  getAllAsync: (sql: string, params?: any[]) => Promise<any[]>;
  closeAsync: () => Promise<void>;
}

const dbs = new Map<string, MockAccountDb>();

function createDb(name: string): MockAccountDb {
  return {
    tables: new Set<string>(),
    metadata: new Map<string, string>(),
    outbox: new Map<string, any>(),
    reconcile: new Map<string, any>(),
    failStatusUpdateOnce: false,
    failReconcileRead: false,
    async execAsync(sql: string) {
      if (sql.includes('CREATE TABLE IF NOT EXISTS db_metadata')) {
        this.tables.add('db_metadata');
        this.tables.add('message_outbox');
        this.tables.add('outbox_reconcile');
      }
    },
    async runAsync(sql: string, params: any[] = []) {
      if (sql.includes('INSERT INTO db_metadata')) {
        if (!this.metadata.has('account_id')) this.metadata.set('account_id', params[0]);
        return { changes: 1 };
      }
      if (sql.includes('INSERT INTO outbox_reconcile')) {
        this.reconcile.set(params[0], {
          messageId: params[0],
          serverMessageId: params[1],
          clientMessageId: params[2],
          chatId: params[3],
          createdAt: params[4],
        });
        return { changes: 1 };
      }
      if (sql.includes('DELETE FROM outbox_reconcile')) {
        this.reconcile.delete(params[0]);
        return { changes: 1 };
      }
      if (sql.includes('UPDATE message_outbox') && sql.includes('SET status = ?')) {
        const status = params[0];
        const messageId = params[4];
        if (this.failStatusUpdateOnce && status === 'SERVER_ACCEPTED') {
          this.failStatusUpdateOnce = false;
          throw new Error('Simulated crash / SQLITE_IOERR before SERVER_ACCEPTED commit');
        }
        const row = this.outbox.get(messageId);
        if (row) row.status = status;
        return { changes: 1 };
      }
      return { changes: 1 };
    },
    async getFirstAsync(sql: string) {
      if (sql.includes("FROM db_metadata WHERE key = 'account_id'")) {
        const val = this.metadata.get('account_id');
        return val ? { value: val } : null;
      }
      return null;
    },
    async getAllAsync(sql: string) {
      if (sql.includes('FROM sqlite_master')) {
        return Array.from(this.tables).map((t) => ({ name: t }));
      }
      if (sql.includes('FROM outbox_reconcile')) {
        if (this.failReconcileRead) {
          throw new Error('Simulated WAL corruption on outbox_reconcile');
        }
        return Array.from(this.reconcile.values());
      }
      if (sql.includes('FROM message_outbox')) {
        return Array.from(this.outbox.values()).filter((r: any) => r.status === 'LOCAL_PENDING' || r.status === 'SENDING');
      }
      return [];
    },
    async closeAsync() {},
  };
}

let socketConnected = true;
let emitCount = 0;
let httpPostCount = 0;

const origLoad = Module._load;
Module._load = function (request: string, parent: any, isMain: boolean) {
  if (request === 'react-native') return { Platform: { OS: 'android' } };
  if (request === 'expo-sqlite') {
    return {
      openDatabaseAsync: async (name: string) => {
        let inst = dbs.get(name);
        if (!inst) {
          inst = createDb(name);
          dbs.set(name, inst);
        }
        return inst;
      },
    };
  }
  if (request === 'expo-file-system') {
    return { documentDirectory: 'file:///doc/', getInfoAsync: async () => ({ exists: true }), makeDirectoryAsync: async () => {}, deleteAsync: async () => {} };
  }
  if (request === 'expo-secure-store') {
    return { getItemAsync: async () => null, setItemAsync: async () => {}, deleteItemAsync: async () => {} };
  }
  if (request === '@react-native-async-storage/async-storage') {
    return { getItem: async () => null, setItem: async () => {}, removeItem: async () => {} };
  }
  if (request.endsWith('/socketClient') || request === '../core/socket/socketClient') {
    return {
      socketClient: {
        isConnected: () => socketConnected,
        getSocket: () =>
          socketConnected
            ? {
                connected: true,
                emit: (_ev: string, _payload: any, cb: (res: any) => void) => {
                  emitCount += 1;
                  setTimeout(() => cb({ success: true, messageId: `srv_${emitCount}` }), 5);
                },
              }
            : null,
        disconnect: () => {},
      },
    };
  }
  if (request.endsWith('/axiosClient') || request === '../core/api/axiosClient') {
    return {
      axiosClient: {
        post: async () => {
          httpPostCount += 1;
          return { data: { success: true, messageId: `http_srv_${httpPostCount}` } };
        },
        defaults: { headers: { common: {} } },
      },
    };
  }
  return origLoad.apply(this, [request, parent, isMain]);
};

const sessionLifecycle = require('../src/core/auth/sessionLifecycle');
const database = require('../src/core/storage/database');
const { outboxService } = require('../src/services/outboxService');

async function run() {
  console.log('Running ASTRA P0-MSG Persistent Reconciliation & Crash Recovery Tests...\n');

  // 1. Socket ACK succeeds, SQLite SERVER_ACCEPTED commit fails -> restart -> 0 resends
  {
    dbs.clear();
    emitCount = 0;
    httpPostCount = 0;
    socketConnected = true;
    database.resetDatabaseStateForTesting();
    sessionLifecycle.resetSessionLifecycleForTesting();
    outboxService.resetStateForTesting();

    sessionLifecycle.beginAccountSession('user_A');
    await database.initDatabase('user_A');
    const dbA = dbs.get(database.getAccountDbName('user_A'))!;
    dbA.outbox.set('msg_1', {
      messageId: 'msg_1',
      chatId: 'chat_1',
      senderId: 'user_A',
      payload: JSON.stringify({ chatId: 'chat_1', content: 'hello', clientMessageId: 'msg_1' }),
      stage: 'SOCKET_SEND',
      createdAt: Date.now(),
      status: 'LOCAL_PENDING',
      attemptCount: 0,
    });
    dbA.failStatusUpdateOnce = true;

    await outboxService.processOutbox();
    assert(emitCount === 1, 'Initial send must emit once');
    assert(dbA.reconcile.has('msg_1'), 'Reconcile entry must be persisted in outbox_reconcile');

    // Simulate app crash & restart (clears in-memory reconcilePendingMap)
    outboxService.resetForAccountSwitch();
    await database.closeDatabase();
    sessionLifecycle.beginAccountSession('user_A');
    await database.initDatabase('user_A');

    await outboxService.processOutbox();
    assert(emitCount === 1, 'Restart must NOT re-emit already server-accepted message');
    assert(dbA.outbox.get('msg_1')?.status === 'SERVER_ACCEPTED', 'Message must reconcile to SERVER_ACCEPTED');
    assert(!dbA.reconcile.has('msg_1'), 'outbox_reconcile entry must be cleared after reconciliation');
    console.log('  PASS: 1. Socket ACK crash-before-commit persisted & reconciled on restart with 0 resends');
  }

  // 2. HTTP fallback ACK succeeds, SQLite commit fails -> restart -> 0 duplicate HTTP POSTs
  {
    emitCount = 0;
    httpPostCount = 0;
    socketConnected = false;
    const dbA = dbs.get(database.getAccountDbName('user_A'))!;
    dbA.outbox.set('msg_2', {
      messageId: 'msg_2',
      chatId: 'chat_1',
      senderId: 'user_A',
      payload: JSON.stringify({ chatId: 'chat_1', content: 'http hello', clientMessageId: 'msg_2' }),
      stage: 'SOCKET_SEND',
      createdAt: Date.now(),
      status: 'LOCAL_PENDING',
      attemptCount: 0,
    });
    dbA.failStatusUpdateOnce = true;

    await outboxService.processOutbox();
    assert(httpPostCount === 1, 'HTTP fallback must POST once');
    assert(dbA.reconcile.has('msg_2'), 'HTTP fallback reconcile entry must persist');

    outboxService.resetForAccountSwitch();
    await outboxService.processOutbox();
    assert(httpPostCount === 1, 'Restart must NOT re-POST already server-accepted HTTP message');
    assert(dbA.outbox.get('msg_2')?.status === 'SERVER_ACCEPTED', 'HTTP message must reconcile to SERVER_ACCEPTED');
    console.log('  PASS: 2. HTTP fallback crash-before-commit persisted & reconciled with 0 duplicate POSTs');
  }

  // 3 & 4. Account isolation of outbox_reconcile + WAL corruption read resilience
  {
    const dbA = dbs.get(database.getAccountDbName('user_A'))!;
    dbA.reconcile.set('msg_iso', { messageId: 'msg_iso', serverMessageId: 's1', clientMessageId: 'msg_iso', chatId: 'c1', createdAt: 1 });

    outboxService.resetForAccountSwitch();
    await database.closeDatabase();
    sessionLifecycle.beginAccountSession('user_B');
    await database.initDatabase('user_B');
    const bEntries = await database.getOutboxReconcileEntries();
    assert(bEntries.length === 0, 'Account B must see 0 outbox_reconcile entries from Account A');

    const dbB = dbs.get(database.getAccountDbName('user_B'))!;
    dbB.failReconcileRead = true;
    await outboxService.processOutbox(); // Must degrade gracefully without throwing
    console.log('  PASS: 3 & 4. Account B isolation & WAL-corruption read resilience verified');
  }

  console.log('\nALL 4/4 P0-MSG CRASH RECOVERY & PERSISTENT RECONCILIATION TESTS PASSED.');
}

run().catch((err) => {
  console.error('P0-MSG CRASH RECOVERY SUITE FAILED:', err);
  process.exit(1);
});
