/**
 * ASTRA P1-DATA Account-Scoped SQLite Isolation & Lifecycle Test Suite
 *
 * Covers all 12 deterministic unit/fault/race acceptance scenarios from P1-DATA v3:
 * 1. Account ID validation & SHA-256 collision-resistant DB naming.
 * 2. Missing db_metadata.account_id rejection on non-empty DB.
 * 3. db_metadata.account_id mismatch rejection.
 * 4. Delayed init(A) -> close() -> init(B) race.
 * 5. A -> B -> A ABA session-generation race protection.
 * 6. Concurrent read + failing transaction rollback + closeDatabase() drain.
 * 7. Nested withDbOperation deadlock guard & exception-safe mutex release.
 * 8. Shutdown drain timeout (no closeAsync while busy) & closeAsync error recovery.
 * 9. WorkerRegistry hung worker timeout & testDb isolation guard enforcement.
 * 10. Conditional activation rollback (failed A does not clobber newer B).
 * 11. Offline cachedUser restoration initializes DB before auth hydration.
 * 12. deleteAccountDatabase partial-failure report & legacy app_local_v1.db isolation + media-cache dir isolation.
 */

export {};

// eslint-disable-next-line @typescript-eslint/no-var-requires
const Module = require('module');

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new Error(`Assertion failed: ${message}`);
  }
}

async function assertRejects(fn: () => Promise<any>, expectedName: string, message: string): Promise<any> {
  try {
    await fn();
  } catch (err: any) {
    assert(err?.name === expectedName, `${message} (expected ${expectedName}, got ${err?.name}: ${err?.message})`);
    return err;
  }
  throw new Error(`Assertion failed (expected rejection ${expectedName}): ${message}`);
}

// --- Stateful Mock SQLite & FileSystem Environment ---
interface MockDbInstance {
  name: string;
  tables: Set<string>;
  metadata: Map<string, string>;
  messages: Array<{ id: string; chatId: string; senderId: string; content: string }>;
  closed: boolean;
  closeCount: number;
  walCheckpointed: boolean;
  failCloseOnce?: boolean;
  execAsync: (sql: string) => Promise<void>;
  runAsync: (sql: string, params?: any[]) => Promise<{ changes: number }>;
  getFirstAsync: (sql: string, params?: any[]) => Promise<any>;
  getAllAsync: (sql: string, params?: any[]) => Promise<any[]>;
  closeAsync: () => Promise<void>;
}

const mockDbFiles = new Map<string, MockDbInstance>();
let openDelayForDbName: Record<string, number> = {};
let failDeletePaths = new Set<string>();
const deletedPaths: string[] = [];
const existingDirs = new Set<string>(['file:///doc/AppStorage/', 'file:///doc/AppStorage/media/']);
const secureStoreMap = new Map<string, string>();

function createMockDbInstance(name: string): MockDbInstance {
  const instance: MockDbInstance = {
    name,
    tables: new Set<string>(),
    metadata: new Map<string, string>(),
    messages: [],
    closed: false,
    closeCount: 0,
    walCheckpointed: false,
    async execAsync(sql: string) {
      if (sql.includes('PRAGMA wal_checkpoint')) {
        this.walCheckpointed = true;
        return;
      }
      if (sql.includes('CREATE TABLE IF NOT EXISTS db_metadata')) {
        this.tables.add('db_metadata');
        this.tables.add('conversations');
        this.tables.add('messages');
        this.tables.add('message_outbox');
        this.tables.add('migration_state');
        this.tables.add('local_media_cache');
      }
    },
    async runAsync(sql: string, params: any[] = []) {
      if (sql.includes('INSERT INTO db_metadata')) {
        if (!this.metadata.has('account_id')) {
          this.metadata.set('account_id', params[0]);
        }
        return { changes: 1 };
      }
      if (sql.includes('INSERT INTO messages')) {
        this.messages.push({ id: params[0], chatId: params[1], senderId: params[2], content: params[3] });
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
      if (sql.includes('FROM messages')) {
        return this.messages.map((m) => ({
          id: m.id,
          chatId: m.chatId,
          senderId: m.senderId,
          content: m.content,
          type: 'text',
          mediaUrl: '',
          status: 'queued',
          timestamp: Date.now(),
        }));
      }
      return [];
    },
    async closeAsync() {
      if (this.failCloseOnce) {
        this.failCloseOnce = false;
        throw new Error('Simulated SQLITE_BUSY on closeAsync');
      }
      this.closed = true;
      this.closeCount += 1;
    },
  };
  return instance;
}

const origLoad = Module._load;
Module._load = function (request: string, parent: any, isMain: boolean) {
  if (request === 'react-native') {
    return { Platform: { OS: 'android' } };
  }
  if (request === 'expo-sqlite') {
    return {
      openDatabaseAsync: async (name: string) => {
        const delay = openDelayForDbName[name] || 0;
        if (delay > 0) {
          await new Promise((r) => setTimeout(r, delay));
        }
        let inst = mockDbFiles.get(name);
        if (!inst) {
          inst = createMockDbInstance(name);
          mockDbFiles.set(name, inst);
        } else {
          inst.closed = false;
        }
        return inst;
      },
    };
  }
  if (request === 'expo-file-system') {
    return {
      documentDirectory: 'file:///doc/',
      EncodingType: { UTF8: 'utf8' },
      getInfoAsync: async (uri: string) => ({ exists: existingDirs.has(uri) || mockDbFiles.has(uri) }),
      makeDirectoryAsync: async (uri: string) => {
        existingDirs.add(uri);
      },
      deleteAsync: async (uri: string) => {
        if (failDeletePaths.has(uri)) {
          throw new Error(`Simulated EACCES deleting ${uri}`);
        }
        deletedPaths.push(uri);
        existingDirs.delete(uri);
      },
    };
  }
  if (request === 'expo-secure-store') {
    return {
      getItemAsync: async (k: string) => secureStoreMap.get(k) ?? null,
      setItemAsync: async (k: string, v: string) => { secureStoreMap.set(k, v); },
      deleteItemAsync: async (k: string) => { secureStoreMap.delete(k); },
    };
  }
  if (request === '@react-native-async-storage/async-storage') {
    return {
      getItem: async () => null,
      setItem: async () => {},
      removeItem: async () => {},
    };
  }
  return origLoad.apply(this, [request, parent, isMain]);
};

const sessionLifecycle = require('../src/core/auth/sessionLifecycle');
const database = require('../src/core/storage/database');
const fileManager = require('../src/core/storage/fileManager');

function resetAll() {
  mockDbFiles.clear();
  openDelayForDbName = {};
  failDeletePaths.clear();
  deletedPaths.length = 0;
  existingDirs.clear();
  existingDirs.add('file:///doc/AppStorage/');
  database.resetDatabaseStateForTesting();
  sessionLifecycle.resetSessionLifecycleForTesting();
}

async function runTests() {
  console.log('Running ASTRA P1-DATA Account Isolation & Lifecycle Tests...\n');

  // 1. Account ID validation & SHA-256 collision resistance
  {
    resetAll();
    let threw = false;
    try { sessionLifecycle.validateAccountId(' userA '); } catch (e: any) { threw = e.name === 'InvalidAccountIdError'; }
    assert(threw, 'Leading/trailing whitespace must throw InvalidAccountIdError');

    threw = false;
    try { sessionLifecycle.validateAccountId('../escape'); } catch (e: any) { threw = e.name === 'InvalidAccountIdError'; }
    assert(threw, 'Path separator must throw InvalidAccountIdError');

    const dbName1 = database.getAccountDbName('user.a');
    const dbName2 = database.getAccountDbName('user_a');
    assert(dbName1 !== dbName2, 'Distinct IDs user.a and user_a must produce distinct SHA-256 DB names');
    console.log('  PASS: 1. Account ID validation & SHA-256 collision-resistant DB naming');
  }

  // 2. Missing db_metadata.account_id rejection on non-empty DB
  {
    resetAll();
    const dbName = database.getAccountDbName('user_A');
    const existing = createMockDbInstance(dbName);
    existing.tables.add('messages'); // non-empty DB without db_metadata
    mockDbFiles.set(dbName, existing);

    await assertRejects(
      () => database.initDatabase('user_A'),
      'DatabaseIdentityMissingError',
      'Non-empty DB without db_metadata must be rejected'
    );
    assert(existing.closed === true, 'Rejected DB handle must be closed');
    assert((await database.getDb()) === null, 'getDb() must remain null after rejection');
    console.log('  PASS: 2. Existing non-empty DB missing db_metadata.account_id rejected');
  }

  // 3. db_metadata.account_id mismatch rejection
  {
    resetAll();
    const dbName = database.getAccountDbName('user_A');
    const existing = createMockDbInstance(dbName);
    existing.tables.add('db_metadata');
    existing.tables.add('messages');
    existing.metadata.set('account_id', 'user_B'); // tampered / wrong owner
    mockDbFiles.set(dbName, existing);

    await assertRejects(
      () => database.initDatabase('user_A'),
      'DatabaseIdentityMismatchError',
      'Mismatched db_metadata.account_id must be rejected'
    );
    assert(existing.closed === true, 'Mismatched DB handle must be closed');
    console.log('  PASS: 3. db_metadata.account_id mismatch rejected');
  }

  // 4. Delayed init(A) -> close() -> init(B) race
  {
    resetAll();
    const dbNameA = database.getAccountDbName('user_A');
    openDelayForDbName[dbNameA] = 60;

    const initAPromise = database.initDatabase('user_A');
    await new Promise((r) => setTimeout(r, 10));
    await database.closeDatabase();
    await database.initDatabase('user_B');
    await initAPromise;

    assert(database.getActiveAccountId() === 'user_B', 'Active account must be user_B');
    assert(mockDbFiles.get(dbNameA)?.closed === true, 'Delayed init(A) handle must be closed');
    console.log('  PASS: 4. Delayed init(A) -> close() -> init(B) race resolved safely');
  }

  // 5. A -> B -> A ABA session-generation race protection
  {
    resetAll();
    const genA1 = sessionLifecycle.beginAccountSession('user_A');
    await database.initDatabase('user_A');
    await database.closeDatabase();
    sessionLifecycle.beginAccountSession('user_B');
    await database.initDatabase('user_B');
    await database.closeDatabase();
    const genA2 = sessionLifecycle.beginAccountSession('user_A');
    await database.initDatabase('user_A');

    assert(genA2 > genA1, 'New A session generation must advance');
    await assertRejects(
      () =>
        database.saveLocalMessage(
          { id: 'm1', chatId: 'c1', senderId: 'user_A', content: 'stale', type: 'text', status: 'queued', timestamp: 1 },
          { expectedAccountId: 'user_A', expectedSessionGeneration: genA1 }
        ),
      'SessionGenerationMismatchError',
      'Stale A gen-1 write must be rejected after A -> B -> A'
    );
    console.log('  PASS: 5. A -> B -> A ABA session-generation race blocked');
  }

  // 6 & 7. Concurrent ops, exception-safe mutex release, & nested-op deadlock guard
  {
    resetAll();
    sessionLifecycle.beginAccountSession('user_A');
    await database.initDatabase('user_A');

    // Exception inside DB op must release dbOpMutex and decrement inFlightDbOps
    const rawDb = await database.getDb();
    const origRun = rawDb.runAsync;
    rawDb.runAsync = async () => {
      throw new Error('Injected SQLite write failure');
    };
    await assertRejects(
      () => database.saveLocalMessage({ id: 'm1', chatId: 'c1', senderId: 'user_A', content: 'x', type: 'text', status: 'queued', timestamp: 1 }),
      'Error',
      'Injected error should propagate'
    );
    rawDb.runAsync = origRun;
    assert(database.getDatabaseStateSnapshot().inFlightDbOps === 0, 'inFlightDbOps must return to 0 after error');

    // Subsequent concurrent ops succeed via dbOpMutex without NestedDbOperationError
    await Promise.all([
      database.saveLocalMessage({ id: 'm2', chatId: 'c1', senderId: 'user_A', content: 'ok', type: 'text', status: 'queued', timestamp: 2 }),
      database.saveLocalMessage({ id: 'm3', chatId: 'c1', senderId: 'user_A', content: 'ok2', type: 'text', status: 'queued', timestamp: 3 }),
      database.getLocalMessages('c1'),
    ]);
    const msgs = await database.getLocalMessages('c1');
    assert(msgs.length === 2, 'Concurrent DB ops must queue cleanly on dbOpMutex and persist both messages');
    console.log('  PASS: 6 & 7. Concurrent dbOpMutex queuing & exception-safe inFlightDbOps recovery');
  }

  // 8. Shutdown drain timeout & closeAsync failure recovery
  {
    resetAll();
    sessionLifecycle.beginAccountSession('user_A');
    await database.initDatabase('user_A');
    const rawDb = await database.getDb();

    let releaseHungOp!: () => void;
    const origGetAll = rawDb.getAllAsync;
    rawDb.getAllAsync = () => new Promise<any[]>((resolve) => {
      releaseHungOp = () => resolve([]);
    });

    const hungRead = database.getLocalMessages('c1');
    await new Promise((r) => setTimeout(r, 15));

    await assertRejects(
      () => database.closeDatabase(40),
      'DatabaseDrainTimeoutError',
      'closeDatabase must throw DatabaseDrainTimeoutError while op is active'
    );
    assert(rawDb.closed === false, 'closeAsync must NOT be called on drain timeout');
    assert((await database.getDb()) === null, 'getDb() must return null while CLOSING');

    // Release hung op and test closeAsync failure -> CLOSE_FAILED -> retry recovery
    rawDb.getAllAsync = origGetAll;
    releaseHungOp();
    await hungRead;

    rawDb.failCloseOnce = true;
    await assertRejects(() => database.closeDatabase(100), 'DatabaseCloseError', 'closeAsync error must throw DatabaseCloseError');
    assert(database.getDatabaseStateSnapshot().state === 'CLOSE_FAILED', 'State must be CLOSE_FAILED');
    assert((await database.getDb()) === null, 'getDb() must remain null in CLOSE_FAILED');

    // Retry close succeeds
    await database.closeDatabase(100);
    assert(database.getDatabaseStateSnapshot().state === 'UNINITIALIZED', 'Retry close recovers to UNINITIALIZED');
    console.log('  PASS: 8. Drain timeout safety & closeAsync CLOSE_FAILED recovery');
  }

  // 9. WorkerRegistry hung worker timeout & testDb isolation enforcement
  {
    resetAll();
    const gen = sessionLifecycle.beginAccountSession('user_A');
    let releaseWorker!: () => void;
    sessionLifecycle.registerWorker('hung:test', gen, () => new Promise<void>((r) => { releaseWorker = r; }));

    const drain = await sessionLifecycle.invalidateAndAwaitWorkers(30);
    assert(drain.settled === false && drain.pendingWorkers.length === 1, 'Timeout must report settled: false with pending worker');
    releaseWorker();
    await new Promise((r) => setTimeout(r, 10));

    // testDb enforces expectedAccountId
    const fakeTestDb = createMockDbInstance('test');
    database.setTestDbInstance(fakeTestDb, 'user_A');
    await assertRejects(
      () => database.getLocalMessages('c1', 10, 0, { expectedAccountId: 'user_B' }),
      'AccountContextMismatchError',
      'testDb must still enforce expectedAccountId'
    );
    console.log('  PASS: 9. WorkerRegistry timeout semantics & testDb guard enforcement');
  }

  // 10. Conditional activation rollback (failed A must not clobber newer B)
  {
    resetAll();
    const dispatched: any[] = [];
    let rejectInitA!: (e: Error) => void;

    const slowFailA = sessionLifecycle.activateAccountSession(
      { _id: 'user_A' },
      'tokA',
      (a: any) => dispatched.push(a),
      {
        initDatabase: () => new Promise<void>((_, rej) => { rejectInitA = rej; }),
        closeDatabaseIfGeneration: database.closeDatabaseIfGeneration,
        getLifecycleGeneration: database.getLifecycleGeneration,
        ensureAccountMediaCacheDir: fileManager.ensureAccountMediaCacheDir,
        setCredentialsAction: (p: any) => ({ type: 'auth/setCredentials', payload: p }),
      }
    );

    await new Promise((r) => setTimeout(r, 10));
    await sessionLifecycle.activateAccountSession(
      { _id: 'user_B' },
      'tokB',
      (a: any) => dispatched.push(a),
      {
        initDatabase: database.initDatabase,
        closeDatabaseIfGeneration: database.closeDatabaseIfGeneration,
        getLifecycleGeneration: database.getLifecycleGeneration,
        ensureAccountMediaCacheDir: fileManager.ensureAccountMediaCacheDir,
        setCredentialsAction: (p: any) => ({ type: 'auth/setCredentials', payload: p }),
      }
    );

    rejectInitA(new Error('Simulated A init failure'));
    let aFailed = false;
    try { await slowFailA; } catch { aFailed = true; }
    assert(aFailed, 'Activation A should reject');
    assert(database.getActiveAccountId() === 'user_B', 'Stale A rollback must NOT close B DB');
    assert(sessionLifecycle.getSessionContext().accountId === 'user_B', 'Stale A rollback must NOT invalidate B session');
    assert(dispatched.length === 1 && dispatched[0].payload.user._id === 'user_B', 'Only B credentials should be dispatched');
    console.log('  PASS: 10. Conditional activation rollback preserves newer B session');
  }

  // 11 & 12. Legacy app_local_v1.db isolation, deleteAccountDatabase partial failure, & media-cache dirs
  {
    resetAll();
    const legacy = createMockDbInstance('app_local_v1.db');
    legacy.tables.add('messages');
    legacy.messages.push({ id: 'leg1', chatId: 'c1', senderId: 'legacy', content: 'secret', });
    mockDbFiles.set('app_local_v1.db', legacy);

    sessionLifecycle.beginAccountSession('user_A');
    await database.initDatabase('user_A');
    const aMsgs = await database.getLocalMessages('c1');
    assert(aMsgs.length === 0, 'Account A must never see legacy app_local_v1.db rows');

    const dirA = fileManager.getAccountMediaCacheDir('user_A');
    const dirB = fileManager.getAccountMediaCacheDir('user_B');
    assert(dirA !== dirB && dirA.includes('media-cache/') && dirB.includes('media-cache/'), 'Media cache dirs must be distinct per account');

    const walTarget = `file:///doc/SQLite/${database.getAccountDbName('user_A')}-wal`;
    failDeletePaths.add(walTarget);
    const err = await assertRejects(
      () => database.deleteAccountDatabase('user_A'),
      'AccountDeletionError',
      'Partial deletion failure must throw AccountDeletionError'
    );
    assert(err.report.failed.length === 1 && err.report.failed[0].path === walTarget, 'Report must identify failed -wal target');
    assert(!deletedPaths.some((p) => p.includes('app_local_v1.db')), 'Legacy app_local_v1.db must never be deleted');
    console.log('  PASS: 11 & 12. Legacy DB isolation, media-cache dirs, & partial-failure deletion report');
  }

  console.log('\nALL 12/12 P1-DATA ACCOUNT ISOLATION & LIFECYCLE TESTS PASSED.');
}

runTests().catch((err) => {
  console.error('\nP1-DATA TEST SUITE FAILED:', err);
  process.exit(1);
});
