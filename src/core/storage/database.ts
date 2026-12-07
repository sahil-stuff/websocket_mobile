import {
  getAccountStorageHash,
  getSessionGeneration,
  validateAccountId,
} from '../auth/sessionLifecycle';

let Platform: any = { OS: 'ios' };
try {
  Platform = require('react-native').Platform;
} catch (e) {
  // Graceful fallback for non-native test environments
}

let SQLite: any = null;
try {
  SQLite = require('expo-sqlite');
} catch (e) {
  // Graceful fallback for non-native test environments
}

let FileSystem: any = null;
try {
  FileSystem = require('expo-file-system');
} catch (e) {
  // Graceful fallback for non-native test environments
}

// --- Custom Error Contracts ---
export class DatabaseClosingError extends Error {
  constructor(message = 'SQLite database is closing or closed for shutdown') {
    super(message);
    this.name = 'DatabaseClosingError';
  }
}

export class DatabaseUnavailableError extends Error {
  constructor(message = 'SQLite database is not initialized or unavailable') {
    super(message);
    this.name = 'DatabaseUnavailableError';
  }
}

export class DatabaseDrainTimeoutError extends Error {
  public readonly activeOps: number;
  constructor(activeOps: number, timeoutMs: number) {
    super(`SQLite drain timed out after ${timeoutMs}ms with ${activeOps} active operations`);
    this.name = 'DatabaseDrainTimeoutError';
    this.activeOps = activeOps;
  }
}

export class DatabaseCloseError extends Error {
  public readonly causeError: unknown;
  constructor(causeError: unknown) {
    super(`SQLite closeAsync failed: ${(causeError as any)?.message || String(causeError)}`);
    this.name = 'DatabaseCloseError';
    this.causeError = causeError;
  }
}

export class DatabaseIdentityMissingError extends Error {
  constructor(message = 'Existing SQLite database is missing authoritative db_metadata.account_id') {
    super(message);
    this.name = 'DatabaseIdentityMissingError';
  }
}

export class DatabaseIdentityMismatchError extends Error {
  constructor(expected: string, actual: string) {
    super(`SQLite database identity mismatch: expected '${expected}', found '${actual}'`);
    this.name = 'DatabaseIdentityMismatchError';
  }
}

export class AccountContextMismatchError extends Error {
  constructor(expected: string, actual: string | null) {
    super(`Account context mismatch: expected '${expected}', active '${actual}'`);
    this.name = 'AccountContextMismatchError';
  }
}

export class SessionGenerationMismatchError extends Error {
  constructor(expected: number, actual: number) {
    super(`Session generation mismatch: expected ${expected}, active ${actual}`);
    this.name = 'SessionGenerationMismatchError';
  }
}

export class NestedDbOperationError extends Error {
  constructor(message = 'Nested withDbOperation call detected; would deadlock dbOpMutex') {
    super(message);
    this.name = 'NestedDbOperationError';
  }
}

export interface AccountDeletionReport {
  accountId: string;
  deleted: string[];
  failed: Array<{ path: string; error: string }>;
}

export class AccountDeletionError extends Error {
  public readonly report: AccountDeletionReport;
  constructor(report: AccountDeletionReport) {
    super(`Account deletion failed for ${report.accountId}: ${report.failed.map((f) => f.path).join(', ')}`);
    this.name = 'AccountDeletionError';
    this.report = report;
  }
}

export type DatabaseLifecycleState = 'UNINITIALIZED' | 'OPENING' | 'OPEN' | 'CLOSING' | 'CLOSE_FAILED';

export interface DbOperationOptions {
  expectedAccountId?: string;
  expectedSessionGeneration?: number;
}

// --- Lifecycle & Operation Serialization State ---
let dbOpMutex: Promise<void> = Promise.resolve();
let lifecycleMutex: Promise<void> = Promise.resolve();
let lifecycleGeneration = 0;
let dbState: DatabaseLifecycleState = 'UNINITIALIZED';
let isClosing = false;
let inFlightDbOps = 0;
let drainWaiters: Array<() => void> = [];

let db: any = null;
let activeAccountId: string | null = null;
let testDb: any = null;

function runInLifecycleLock<T>(fn: () => Promise<T>): Promise<T> {
  const run = lifecycleMutex.then(fn, fn);
  lifecycleMutex = run.then(
    () => undefined,
    () => undefined
  );
  return run;
}

function notifyDrainIfIdle(): void {
  if (inFlightDbOps === 0 && drainWaiters.length > 0) {
    const waiters = drainWaiters.splice(0, drainWaiters.length);
    for (const resolve of waiters) resolve();
  }
}

async function waitForInFlightOps(timeoutMs: number): Promise<boolean> {
  if (inFlightDbOps === 0) return true;
  return new Promise<boolean>((resolve) => {
    let settled = false;
    const onIdle = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(true);
    };
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      const idx = drainWaiters.indexOf(onIdle);
      if (idx >= 0) drainWaiters.splice(idx, 1);
      resolve(inFlightDbOps === 0);
    }, timeoutMs);
    drainWaiters.push(onIdle);
  });
}

/**
 * Serializes SQLite transactions on the shared expo-sqlite connection.
 * Must be called from inside an active withDbOperation() callback so dbOpMutex
 * is held once for the entire BEGIN..COMMIT/ROLLBACK block.
 */
async function runInSerializedTransaction<T>(
  database: any,
  fn: () => Promise<T>,
  onError?: (err: unknown) => void
): Promise<T> {
  await database.execAsync('BEGIN TRANSACTION;');
  try {
    const result = await fn();
    await database.execAsync('COMMIT;');
    return result;
  } catch (err) {
    await database.execAsync('ROLLBACK;').catch(() => {});
    if (onError) onError(err);
    throw err;
  }
}

/**
 * Unified operation gate covering all database reads, direct writes, and transactions.
 */
async function withDbOperation<T>(
  options: DbOperationOptions | undefined,
  fn: (database: any) => Promise<T>
): Promise<T> {
  if (isClosing || dbState === 'CLOSING' || dbState === 'CLOSE_FAILED') {
    throw new DatabaseClosingError();
  }

  if (Platform.OS === 'web' && !testDb) {
    throw new DatabaseUnavailableError('SQLite unavailable on web');
  }

  const exec = async (): Promise<T> => {
    if (isClosing || dbState === 'CLOSING' || dbState === 'CLOSE_FAILED') {
      throw new DatabaseClosingError();
    }

    const database = testDb || db;
    if (!database) {
      throw new DatabaseUnavailableError();
    }

    if (options?.expectedAccountId !== undefined && options.expectedAccountId !== activeAccountId) {
      throw new AccountContextMismatchError(options.expectedAccountId, activeAccountId);
    }

    if (
      options?.expectedSessionGeneration !== undefined &&
      options.expectedSessionGeneration !== getSessionGeneration()
    ) {
      throw new SessionGenerationMismatchError(options.expectedSessionGeneration, getSessionGeneration());
    }

    inFlightDbOps += 1;
    try {
      return await fn(database);
    } finally {
      inFlightDbOps = Math.max(0, inFlightDbOps - 1);
      notifyDrainIfIdle();
    }
  };

  const run = dbOpMutex.then(exec, exec);
  dbOpMutex = run.then(
    () => undefined,
    () => undefined
  );
  return run;
}

export interface LocalMessage {
  id: string;
  chatId: string;
  senderId: string;
  content: string;
  type: string;
  mediaUrl?: string;
  localMediaUri?: string;
  mediaId?: string;
  contentHash?: string;
  mediaUploadStatus?: string;
  status: 'LOCAL_PENDING' | 'SENDING' | 'SERVER_ACCEPTED' | 'RECIPIENT_PERSISTED' | 'FAILED' | 'queued' | 'delivered' | 'read';
  timestamp: number;
}

export interface LocalOutboxItem {
  messageId: string;
  chatId: string;
  senderId: string;
  payload: string;
  localMediaUri?: string | null;
  mediaId?: string | null;
  contentHash?: string | null;
  stage?: 'MEDIA_UPLOAD' | 'SOCKET_SEND';
  createdAt: number;
  status: 'LOCAL_PENDING' | 'SENDING' | 'SERVER_ACCEPTED' | 'RECIPIENT_PERSISTED' | 'FAILED';
  attemptCount: number;
  lastAttemptAt?: number | null;
  nextAttemptAt?: number | null;
  lastError?: string | null;
}

export interface LocalMediaCacheRecord {
  mediaId: string;
  contentHash?: string | null;
  localCacheUri: string;
  mimeType?: string | null;
  fileSize?: number | null;
  downloadStatus: 'NOT_CACHED' | 'DOWNLOAD_PENDING' | 'DOWNLOADING' | 'VERIFYING' | 'CACHED' | 'TRANSIENT_FAILURE' | 'PERMANENT_FAILURE' | 'STORAGE_FULL';
  lastError?: string | null;
  createdAt: number;
  lastAccessedAt: number;
}

export interface LocalConversation {
  id: string;
  peerId?: string;
  name?: string;
  avatar?: string;
  lastMessage?: string;
  lastTimestamp?: number;
  unreadCount: number;
}

export interface MigrationState {
  chatId: string;
  status: 'NOT_STARTED' | 'IN_PROGRESS' | 'COMPLETED' | 'FAILED' | 'DELETED';
  nextCursor?: string | null;
  migratedCount: number;
  lastBatchChecksum?: string | null;
  updatedAt: number;
}

export function getAccountDbName(accountId: string): string {
  const hash = getAccountStorageHash(accountId);
  return `app_local_${hash}.db`;
}

export function getLifecycleGeneration(): number {
  return lifecycleGeneration;
}

export function getActiveAccountId(): string | null {
  return activeAccountId;
}

export function getDatabaseStateSnapshot(): {
  state: DatabaseLifecycleState;
  activeAccountId: string | null;
  isClosing: boolean;
  inFlightDbOps: number;
  lifecycleGeneration: number;
} {
  return {
    state: dbState,
    activeAccountId,
    isClosing,
    inFlightDbOps,
    lifecycleGeneration,
  };
}

export function setTestDbInstance(customDb: any, accountIdForTest?: string): void {
  if (typeof __DEV__ !== 'undefined' && !__DEV__ && process.env.NODE_ENV !== 'test') {
    throw new Error('setTestDbInstance is only permitted in dev/test environments');
  }
  testDb = customDb;
  if (customDb && accountIdForTest !== undefined) {
    activeAccountId = validateAccountId(accountIdForTest);
    dbState = 'OPEN';
    isClosing = false;
  } else if (!customDb && !db) {
    activeAccountId = null;
    dbState = 'UNINITIALIZED';
    isClosing = false;
  }
}

export function resetDatabaseStateForTesting(): void {
  db = null;
  testDb = null;
  activeAccountId = null;
  dbState = 'UNINITIALIZED';
  isClosing = false;
  inFlightDbOps = 0;
  lifecycleGeneration = 0;
  drainWaiters = [];
  dbOpMutex = Promise.resolve();
  lifecycleMutex = Promise.resolve();
}

/**
 * Fail-closed handle accessor. Never opens app_local_v1.db.
 */
export async function getDb(): Promise<any> {
  if (isClosing || dbState === 'CLOSING' || dbState === 'CLOSE_FAILED') {
    return null;
  }
  if (testDb) return testDb;
  if (Platform.OS === 'web' || !SQLite) return null;
  if (dbState !== 'OPEN' || !db || !activeAccountId) return null;
  return db;
}

async function applySchemaAndVerifyIdentity(database: any, accountId: string): Promise<void> {
  const existingTables = (await database.getAllAsync(
    `SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%';`
  )) as Array<{ name: string }>;

  const tableNames = new Set((existingTables || []).map((t) => t.name));
  const hasUserTables = tableNames.size > 0;

  if (hasUserTables) {
    if (!tableNames.has('db_metadata')) {
      throw new DatabaseIdentityMissingError();
    }
    const row = (await database.getFirstAsync(
      `SELECT value FROM db_metadata WHERE key = 'account_id';`
    )) as { value?: string } | null;
    if (!row?.value) {
      throw new DatabaseIdentityMissingError();
    }
    if (row.value !== accountId) {
      throw new DatabaseIdentityMismatchError(accountId, row.value);
    }
  }

  await database.execAsync(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS db_metadata (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS conversations (
      id TEXT PRIMARY KEY,
      peer_id TEXT,
      name TEXT,
      avatar TEXT,
      last_message TEXT,
      last_timestamp INTEGER,
      unread_count INTEGER DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS messages (
      id TEXT PRIMARY KEY,
      chat_id TEXT NOT NULL,
      sender_id TEXT NOT NULL,
      content TEXT,
      type TEXT DEFAULT 'text',
      media_url TEXT,
      local_media_uri TEXT,
      media_id TEXT,
      content_hash TEXT,
      media_upload_status TEXT DEFAULT 'NONE',
      status TEXT DEFAULT 'queued',
      timestamp INTEGER NOT NULL,
      FOREIGN KEY (chat_id) REFERENCES conversations (id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS message_outbox (
      message_id TEXT PRIMARY KEY,
      chat_id TEXT NOT NULL,
      sender_id TEXT NOT NULL,
      payload TEXT NOT NULL,
      local_media_uri TEXT,
      media_id TEXT,
      content_hash TEXT,
      stage TEXT DEFAULT 'SOCKET_SEND',
      created_at INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'LOCAL_PENDING',
      attempt_count INTEGER NOT NULL DEFAULT 0,
      last_attempt_at INTEGER,
      next_attempt_at INTEGER,
      last_error TEXT,
      FOREIGN KEY (message_id) REFERENCES messages (id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS migration_state (
      chat_id TEXT PRIMARY KEY,
      status TEXT DEFAULT 'NOT_STARTED',
      next_cursor TEXT,
      migrated_count INTEGER DEFAULT 0,
      last_batch_checksum TEXT,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS local_media_cache (
      media_id TEXT PRIMARY KEY,
      content_hash TEXT,
      local_cache_uri TEXT NOT NULL,
      mime_type TEXT,
      file_size INTEGER,
      download_status TEXT NOT NULL DEFAULT 'NOT_CACHED',
      last_error TEXT,
      created_at INTEGER NOT NULL,
      last_accessed_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS outbox_reconcile (
      message_id TEXT PRIMARY KEY,
      server_message_id TEXT,
      client_message_id TEXT NOT NULL,
      chat_id TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_messages_chat_ts ON messages (chat_id, timestamp DESC);
    CREATE INDEX IF NOT EXISTS idx_messages_chat_timestamp_id ON messages (chat_id, timestamp DESC, id DESC);
    CREATE INDEX IF NOT EXISTS idx_messages_status ON messages (status);
    CREATE INDEX IF NOT EXISTS idx_outbox_status_next ON message_outbox (status, next_attempt_at);
    CREATE INDEX IF NOT EXISTS idx_media_cache_status ON local_media_cache (download_status);
    CREATE INDEX IF NOT EXISTS idx_media_cache_eviction ON local_media_cache (download_status, last_accessed_at ASC);
  `);

  if (!hasUserTables) {
    await database.runAsync(
      `INSERT INTO db_metadata (key, value) VALUES ('account_id', ?) ON CONFLICT(key) DO NOTHING;`,
      [accountId]
    );
  }

  const ALLOWED_TABLES = new Set(['messages', 'message_outbox']);
  const ALLOWED_COL_DEFS = new Set([
    'local_media_uri TEXT',
    'media_id TEXT',
    'content_hash TEXT',
    `media_upload_status TEXT DEFAULT 'NONE'`,
    `stage TEXT DEFAULT 'SOCKET_SEND'`,
  ]);

  const safeAddColumn = async (table: string, colDef: string) => {
    if (!ALLOWED_TABLES.has(table) || !ALLOWED_COL_DEFS.has(colDef)) {
      throw new Error(`Disallowed schema alteration: ${table}.${colDef}`);
    }
    try {
      await database.runAsync(`ALTER TABLE ${table} ADD COLUMN ${colDef};`);
    } catch {
      // Column already exists
    }
  };

  await safeAddColumn('messages', 'local_media_uri TEXT');
  await safeAddColumn('messages', 'media_id TEXT');
  await safeAddColumn('messages', 'content_hash TEXT');
  await safeAddColumn('messages', `media_upload_status TEXT DEFAULT 'NONE'`);
  await safeAddColumn('message_outbox', 'local_media_uri TEXT');
  await safeAddColumn('message_outbox', 'media_id TEXT');
  await safeAddColumn('message_outbox', 'content_hash TEXT');
  await safeAddColumn('message_outbox', `stage TEXT DEFAULT 'SOCKET_SEND'`);
}

async function closeDatabaseInternal(drainTimeoutMs: number = 5000): Promise<void> {
  isClosing = true;
  dbState = 'CLOSING';

  const closingDb = db;
  if (!closingDb) {
    db = null;
    activeAccountId = null;
    dbState = 'UNINITIALIZED';
    isClosing = false;
    return;
  }

  const drained = await waitForInFlightOps(drainTimeoutMs);
  if (!drained || inFlightDbOps > 0) {
    // Never close SQLite while operations remain active; retain handle blocked in CLOSING state
    throw new DatabaseDrainTimeoutError(inFlightDbOps, drainTimeoutMs);
  }
  await dbOpMutex;

  try {
    await closingDb.execAsync('PRAGMA wal_checkpoint(TRUNCATE);');
  } catch (err) {
    console.warn('[SQLite Database] Best-effort WAL checkpoint warning:', err);
  }

  try {
    if (typeof closingDb.closeAsync === 'function') {
      await closingDb.closeAsync();
    }
  } catch (err) {
    dbState = 'CLOSE_FAILED';
    isClosing = true;
    db = closingDb;
    throw new DatabaseCloseError(err);
  }

  db = null;
  activeAccountId = null;
  dbState = 'UNINITIALIZED';
  isClosing = false;
}

/**
 * Initializes the account-scoped local SQLite database.
 * Synchronously invalidates prior pending lifecycle transitions.
 */
export async function initDatabase(accountId?: string): Promise<void> {
  const myGen = ++lifecycleGeneration;

  if (testDb && !accountId) {
    await runInLifecycleLock(async () => {
      if (myGen !== lifecycleGeneration) return;
      await applySchemaAndVerifyIdentity(testDb, activeAccountId || 'test-account');
      dbState = 'OPEN';
      isClosing = false;
    });
    return;
  }

  const validAccountId = validateAccountId(accountId);
  if (Platform.OS === 'web') return;
  if (!SQLite) {
    throw new DatabaseUnavailableError('expo-sqlite native module is not available');
  }

  await runInLifecycleLock(async () => {
    if (myGen !== lifecycleGeneration) {
      return;
    }

    if (dbState === 'OPEN' && db && activeAccountId === validAccountId && !isClosing) {
      return;
    }

    if (db && (dbState === 'OPEN' || dbState === 'CLOSE_FAILED' || dbState === 'CLOSING')) {
      await closeDatabaseInternal();
      if (myGen !== lifecycleGeneration) return;
    }

    dbState = 'OPENING';
    isClosing = false;
    const dbName = getAccountDbName(validAccountId);
    let openedDb: any = null;

    try {
      if (typeof SQLite.openDatabaseAsync === 'function') {
        openedDb = await SQLite.openDatabaseAsync(dbName);
      } else if (typeof SQLite.openDatabase === 'function') {
        openedDb = SQLite.openDatabase(dbName);
      }

      if (!openedDb) {
        throw new DatabaseUnavailableError(`Failed to open database ${dbName}`);
      }

      if (myGen !== lifecycleGeneration) {
        await openedDb.closeAsync?.().catch(() => {});
        return;
      }

      await applySchemaAndVerifyIdentity(openedDb, validAccountId);

      if (myGen !== lifecycleGeneration) {
        await openedDb.closeAsync?.().catch(() => {});
        return;
      }

      db = openedDb;
      activeAccountId = validAccountId;
      dbState = 'OPEN';
      isClosing = false;
      console.log(`[SQLite Database] Initialized account-scoped DB (${dbName}) with WAL and metadata identity.`);
    } catch (err) {
      if (openedDb) {
        await openedDb.closeAsync?.().catch(() => {});
      }
      if (myGen === lifecycleGeneration) {
        db = null;
        activeAccountId = null;
        dbState = 'UNINITIALIZED';
      }
      throw err;
    }
  });
}

export async function closeDatabase(drainTimeoutMs: number = 5000): Promise<void> {
  isClosing = true;
  dbState = 'CLOSING';
  lifecycleGeneration += 1;

  await runInLifecycleLock(async () => {
    await closeDatabaseInternal(drainTimeoutMs);
  });
}

export async function closeDatabaseIfGeneration(
  expectedLifecycleGen: number,
  drainTimeoutMs: number = 5000,
  expectedAccountId?: string
): Promise<void> {
  if (lifecycleGeneration !== expectedLifecycleGen) {
    return;
  }
  if (expectedAccountId !== undefined && activeAccountId !== expectedAccountId) {
    return;
  }
  await closeDatabase(drainTimeoutMs);
}

export async function closeDatabaseIfAccount(
  expectedAccountId: string,
  drainTimeoutMs: number = 5000
): Promise<void> {
  if (activeAccountId !== expectedAccountId) {
    return;
  }
  await closeDatabase(drainTimeoutMs);
}

/**
 * Safely deletes a specific account's SQLite database, WAL/SHM files, and media cache directory.
 * Never touches app_local_v1.db or any other account's files.
 */
export async function deleteAccountDatabase(
  accountId: string,
  options?: {
    sqliteDirUri?: string;
    mediaCacheDirUri?: string;
  }
): Promise<AccountDeletionReport> {
  const validAccountId = validateAccountId(accountId);
  lifecycleGeneration += 1;

  return runInLifecycleLock(async () => {
    if (activeAccountId === validAccountId && (db || dbState === 'CLOSE_FAILED' || dbState === 'CLOSING')) {
      await closeDatabaseInternal();
    }

    const dbName = getAccountDbName(validAccountId);
    const baseDir =
      options?.sqliteDirUri ||
      (FileSystem?.documentDirectory ? `${FileSystem.documentDirectory}SQLite/` : '');
    const mediaDir =
      options?.mediaCacheDirUri ||
      (FileSystem?.documentDirectory
        ? `${FileSystem.documentDirectory}AppStorage/media-cache/${getAccountStorageHash(validAccountId)}/`
        : '');

    const targets = [
      `${baseDir}${dbName}`,
      `${baseDir}${dbName}-wal`,
      `${baseDir}${dbName}-shm`,
      ...(mediaDir ? [mediaDir] : []),
    ];

    const report: AccountDeletionReport = {
      accountId: validAccountId,
      deleted: [],
      failed: [],
    };

    if (!FileSystem?.deleteAsync) {
      return report;
    }

    for (const target of targets) {
      try {
        await FileSystem.deleteAsync(target, { idempotent: true });
        report.deleted.push(target);
      } catch (err: any) {
        report.failed.push({ path: target, error: err?.message || String(err) });
      }
    }

    if (report.failed.length > 0) {
      throw new AccountDeletionError(report);
    }

    return report;
  });
}

// --- Data Operations (All 24 functions gated by withDbOperation) ---

export async function saveLocalMessage(msg: LocalMessage, options?: DbOperationOptions): Promise<void> {
  if (Platform.OS === 'web' && !testDb) return;
  await withDbOperation(options, async (database) => {
    await database.runAsync(
      `INSERT OR IGNORE INTO conversations (id, last_timestamp, unread_count)
       VALUES (?, ?, 0);`,
      [msg.chatId, msg.timestamp || Date.now()]
    );

    await database.runAsync(
      `INSERT INTO messages (id, chat_id, sender_id, content, type, media_url, status, timestamp)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         content=excluded.content,
         status=excluded.status,
         media_url=excluded.media_url;`,
      [
        msg.id,
        msg.chatId,
        msg.senderId,
        msg.content || '',
        msg.type || 'text',
        msg.mediaUrl || '',
        msg.status || 'queued',
        msg.timestamp || Date.now(),
      ]
    );
  });
}

export async function getLocalMessages(
  chatId: string,
  limit = 50,
  offset = 0,
  options?: DbOperationOptions
): Promise<LocalMessage[]> {
  if (Platform.OS === 'web' && !testDb) return [];
  return withDbOperation(options, async (database) => {
    const rows = (await database.getAllAsync(
      `SELECT id, chat_id as chatId, sender_id as senderId, content, type, media_url as mediaUrl, status, timestamp
       FROM messages
       WHERE chat_id = ?
       ORDER BY timestamp DESC
       LIMIT ? OFFSET ?;`,
      [chatId, limit, offset]
    )) as any[];

    return (rows || []).map((r) => ({
      id: r.id,
      chatId: r.chatId,
      senderId: r.senderId,
      content: r.content,
      type: r.type,
      mediaUrl: r.mediaUrl,
      status: r.status,
      timestamp: r.timestamp,
    }));
  });
}

export async function getLocalMessagesCursor(
  chatId: string,
  limit = 50,
  beforeCursor?: { timestamp: number; id: string },
  options?: DbOperationOptions
): Promise<LocalMessage[]> {
  if (Platform.OS === 'web' && !testDb) return [];
  return withDbOperation(options, async (database) => {
    let rows: any[] = [];
    if (beforeCursor && beforeCursor.timestamp !== undefined && beforeCursor.id) {
      rows = (await database.getAllAsync(
        `SELECT id, chat_id as chatId, sender_id as senderId, content, type, media_url as mediaUrl, status, timestamp
         FROM messages
         WHERE chat_id = ?
           AND (timestamp < ? OR (timestamp = ? AND id < ?))
         ORDER BY timestamp DESC, id DESC
         LIMIT ?;`,
        [chatId, beforeCursor.timestamp, beforeCursor.timestamp, beforeCursor.id, limit]
      )) as any[];
    } else {
      rows = (await database.getAllAsync(
        `SELECT id, chat_id as chatId, sender_id as senderId, content, type, media_url as mediaUrl, status, timestamp
         FROM messages
         WHERE chat_id = ?
         ORDER BY timestamp DESC, id DESC
         LIMIT ?;`,
        [chatId, limit]
      )) as any[];
    }

    return (rows || []).map((r) => ({
      id: r.id,
      chatId: r.chatId,
      senderId: r.senderId,
      content: r.content,
      type: r.type,
      mediaUrl: r.mediaUrl,
      status: r.status,
      timestamp: r.timestamp,
    }));
  });
}

export async function saveLocalConversation(
  conv: LocalConversation,
  options?: DbOperationOptions
): Promise<void> {
  if (Platform.OS === 'web' && !testDb) return;
  await withDbOperation(options, async (database) => {
    await database.runAsync(
      `INSERT INTO conversations (id, peer_id, name, avatar, last_message, last_timestamp, unread_count)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         last_message=excluded.last_message,
         last_timestamp=excluded.last_timestamp,
         unread_count=excluded.unread_count;`,
      [
        conv.id,
        conv.peerId || '',
        conv.name || '',
        conv.avatar || '',
        conv.lastMessage || '',
        conv.lastTimestamp || Date.now(),
        conv.unreadCount || 0,
      ]
    );
  });
}

export async function getLocalConversations(options?: DbOperationOptions): Promise<LocalConversation[]> {
  if (Platform.OS === 'web' && !testDb) return [];
  return withDbOperation(options, async (database) => {
    const rows = (await database.getAllAsync(
      `SELECT id, peer_id as peerId, name, avatar, last_message as lastMessage, last_timestamp as lastTimestamp, unread_count as unreadCount
       FROM conversations
       ORDER BY last_timestamp DESC;`
    )) as any[];

    return (rows || []).map((r) => ({
      id: r.id,
      peerId: r.peerId,
      name: r.name,
      avatar: r.avatar,
      lastMessage: r.lastMessage,
      lastTimestamp: r.lastTimestamp,
      unreadCount: r.unreadCount,
    }));
  });
}

export async function getMigrationState(
  chatId: string,
  options?: DbOperationOptions
): Promise<MigrationState | null> {
  if (Platform.OS === 'web' && !testDb) return null;
  return withDbOperation(options, async (database) => {
    const row = (await database.getFirstAsync(
      `SELECT chat_id as chatId, status, next_cursor as nextCursor, migrated_count as migratedCount, last_batch_checksum as lastBatchChecksum, updated_at as updatedAt
       FROM migration_state
       WHERE chat_id = ?;`,
      [chatId]
    )) as any;

    if (!row) return null;
    return {
      chatId: row.chatId,
      status: row.status,
      nextCursor: row.nextCursor,
      migratedCount: row.migratedCount,
      lastBatchChecksum: row.lastBatchChecksum,
      updatedAt: row.updatedAt,
    };
  });
}

export async function saveMigrationBatchAtomic(
  chatId: string,
  messages: LocalMessage[],
  stateUpdate: {
    status: 'IN_PROGRESS' | 'COMPLETED' | 'FAILED';
    nextCursor?: string | null;
    batchCount: number;
    checksum: string;
  },
  options?: DbOperationOptions
): Promise<void> {
  if (Platform.OS === 'web' && !testDb) return;
  await withDbOperation(options, async (database) => {
    await runInSerializedTransaction(
      database,
      async () => {
        const migrationCheck = (await database.getFirstAsync(
          `SELECT status FROM migration_state WHERE chat_id = ?;`,
          [chatId]
        )) as any;

        if (migrationCheck && migrationCheck.status === 'DELETED') {
          throw new Error('Chat migration aborted: Chat has been permanently deleted');
        }

        await database.runAsync(
          `INSERT OR IGNORE INTO conversations (id, last_timestamp, unread_count)
           VALUES (?, ?, 0);`,
          [chatId, Date.now()]
        );

        for (const msg of messages) {
          await database.runAsync(
            `INSERT INTO messages (id, chat_id, sender_id, content, type, media_url, status, timestamp)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)
             ON CONFLICT(id) DO UPDATE SET
               content=excluded.content,
               status=excluded.status,
               media_url=excluded.media_url;`,
            [
              msg.id,
              msg.chatId,
              msg.senderId,
              msg.content || '',
              msg.type || 'text',
              msg.mediaUrl || '',
              msg.status || 'delivered',
              msg.timestamp || Date.now(),
            ]
          );
        }

        const current = (await database.getFirstAsync(
          `SELECT migrated_count FROM migration_state WHERE chat_id = ?;`,
          [chatId]
        )) as any;
        const prevCount = current ? current.migrated_count : 0;
        const newCount = prevCount + stateUpdate.batchCount;

        await database.runAsync(
          `INSERT INTO migration_state (chat_id, status, next_cursor, migrated_count, last_batch_checksum, updated_at)
           VALUES (?, ?, ?, ?, ?, ?)
           ON CONFLICT(chat_id) DO UPDATE SET
             status=excluded.status,
             next_cursor=excluded.next_cursor,
             migrated_count=excluded.migrated_count,
             last_batch_checksum=excluded.last_batch_checksum,
             updated_at=excluded.updated_at;`,
          [
            chatId,
            stateUpdate.status,
            stateUpdate.nextCursor || null,
            newCount,
            stateUpdate.checksum,
            Date.now(),
          ]
        );
      },
      (err) => {
        console.error('[SQLite Database] Atomic batch transaction failed, rolled back:', err);
      }
    );
  });
}

export async function deleteLocalChatAtomic(
  chatId: string,
  options?: DbOperationOptions
): Promise<void> {
  if (Platform.OS === 'web' && !testDb) return;
  await withDbOperation(options, async (database) => {
    await runInSerializedTransaction(
      database,
      async () => {
        await database.runAsync(`DELETE FROM message_outbox WHERE chat_id = ?;`, [chatId]);
        await database.runAsync(`DELETE FROM messages WHERE chat_id = ?;`, [chatId]);
        await database.runAsync(`DELETE FROM conversations WHERE id = ?;`, [chatId]);
        await database.runAsync(
          `INSERT INTO migration_state (chat_id, status, next_cursor, migrated_count, last_batch_checksum, updated_at)
           VALUES (?, 'DELETED', NULL, 0, NULL, ?)
           ON CONFLICT(chat_id) DO UPDATE SET
             status = 'DELETED',
             updated_at = excluded.updated_at;`,
          [chatId, Date.now()]
        );
      },
      (err) => {
        console.error('[SQLite Database] Error executing deleteLocalChatAtomic:', err);
      }
    );
  });
}

export async function setMigrationFailedState(
  chatId: string,
  errorMsg: string,
  options?: DbOperationOptions
): Promise<void> {
  if (Platform.OS === 'web' && !testDb) return;
  await withDbOperation(options, async (database) => {
    await database.runAsync(
      `UPDATE migration_state SET status = 'FAILED', updated_at = ? WHERE chat_id = ?;`,
      [Date.now(), chatId]
    );
  });
}

export async function saveOutboundMessageAtomic(
  msg: LocalMessage,
  payloadData: any,
  options?: DbOperationOptions
): Promise<void> {
  if (Platform.OS === 'web' && !testDb) return;
  await withDbOperation(options, async (database) => {
    await runInSerializedTransaction(
      database,
      async () => {
        await database.runAsync(
          `INSERT OR IGNORE INTO conversations (id, last_timestamp, unread_count)
           VALUES (?, ?, 0);`,
          [msg.chatId, msg.timestamp || Date.now()]
        );

        await database.runAsync(
          `INSERT INTO messages (id, chat_id, sender_id, content, type, media_url, local_media_uri, media_id, content_hash, media_upload_status, status, timestamp)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(id) DO UPDATE SET
             content=excluded.content,
             status=excluded.status,
             media_url=excluded.media_url,
             local_media_uri=excluded.local_media_uri,
             media_id=excluded.media_id,
             content_hash=excluded.content_hash,
             media_upload_status=excluded.media_upload_status;`,
          [
            msg.id,
            msg.chatId,
            msg.senderId,
            msg.content || '',
            msg.type || 'text',
            msg.mediaUrl || '',
            msg.localMediaUri || null,
            msg.mediaId || null,
            msg.contentHash || null,
            msg.mediaUploadStatus || (msg.localMediaUri ? 'PENDING' : 'NONE'),
            msg.status || 'LOCAL_PENDING',
            msg.timestamp || Date.now(),
          ]
        );

        const payloadStr = typeof payloadData === 'string' ? payloadData : JSON.stringify(payloadData);
        const initialStage = msg.localMediaUri && !msg.mediaId ? 'MEDIA_UPLOAD' : 'SOCKET_SEND';
        await database.runAsync(
          `INSERT INTO message_outbox (message_id, chat_id, sender_id, payload, local_media_uri, media_id, content_hash, stage, created_at, status, attempt_count)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'LOCAL_PENDING', 0)
           ON CONFLICT(message_id) DO UPDATE SET
             status=excluded.status,
             payload=excluded.payload,
             local_media_uri=excluded.local_media_uri,
             media_id=excluded.media_id,
             content_hash=excluded.content_hash,
             stage=excluded.stage;`,
          [
            msg.id,
            msg.chatId,
            msg.senderId,
            payloadStr,
            msg.localMediaUri || null,
            msg.mediaId || null,
            msg.contentHash || null,
            initialStage,
            msg.timestamp || Date.now(),
          ]
        );
      },
      (err) => {
        console.error('[SQLite Database] Atomic outbound save transaction failed, rolled back:', err);
      }
    );
  });
}

export async function getPendingOutboxItems(options?: DbOperationOptions): Promise<LocalOutboxItem[]> {
  if (Platform.OS === 'web' && !testDb) return [];
  return withDbOperation(options, async (database) => {
    const now = Date.now();
    const rows = (await database.getAllAsync(
      `SELECT message_id as messageId, chat_id as chatId, sender_id as senderId, payload,
              local_media_uri as localMediaUri, media_id as mediaId, content_hash as contentHash, stage,
              created_at as createdAt, status, attempt_count as attemptCount, last_attempt_at as lastAttemptAt, next_attempt_at as nextAttemptAt, last_error as lastError
       FROM message_outbox
       WHERE status IN ('LOCAL_PENDING', 'SENDING') AND (next_attempt_at IS NULL OR next_attempt_at <= ?)
       ORDER BY created_at ASC;`,
      [now]
    )) as any[];

    return (rows || []).map((r) => ({
      messageId: r.messageId,
      chatId: r.chatId,
      senderId: r.senderId,
      payload: r.payload,
      localMediaUri: r.localMediaUri,
      mediaId: r.mediaId,
      contentHash: r.contentHash,
      stage: r.stage || (r.localMediaUri && !r.mediaId ? 'MEDIA_UPLOAD' : 'SOCKET_SEND'),
      createdAt: r.createdAt,
      status: r.status,
      attemptCount: r.attemptCount,
      lastAttemptAt: r.lastAttemptAt,
      nextAttemptAt: r.nextAttemptAt,
      lastError: r.lastError,
    }));
  });
}

export async function updateOutboxMediaUploadSuccess(
  messageId: string,
  mediaId: string,
  contentHash: string,
  canonicalMediaUrl: string,
  updatedPayload: any,
  options?: DbOperationOptions
): Promise<void> {
  if (Platform.OS === 'web' && !testDb) return;
  await withDbOperation(options, async (database) => {
    await runInSerializedTransaction(
      database,
      async () => {
        const payloadStr = typeof updatedPayload === 'string' ? updatedPayload : JSON.stringify(updatedPayload);

        await database.runAsync(
          `UPDATE message_outbox
           SET media_id = ?,
               content_hash = ?,
               payload = ?,
               stage = 'SOCKET_SEND',
               last_attempt_at = ?
           WHERE message_id = ?;`,
          [mediaId, contentHash, payloadStr, Date.now(), messageId]
        );

        await database.runAsync(
          `UPDATE messages
           SET media_id = ?,
               content_hash = ?,
               media_url = ?,
               media_upload_status = 'UPLOADED'
           WHERE id = ?;`,
          [mediaId, contentHash, canonicalMediaUrl, messageId]
        );
      },
      (err) => {
        console.error('[SQLite Database] Error updating outbox media upload success:', err);
      }
    );
  });
}

export async function updateOutboxItemStatus(
  messageId: string,
  status: 'LOCAL_PENDING' | 'SENDING' | 'SERVER_ACCEPTED' | 'RECIPIENT_PERSISTED' | 'FAILED',
  errorMsg?: string | null,
  nextAttemptAt?: number | null,
  options?: DbOperationOptions
): Promise<void> {
  if (Platform.OS === 'web' && !testDb) return;
  await withDbOperation(options, async (database) => {
    await runInSerializedTransaction(
      database,
      async () => {
        const updateOutboxSql =
          status === 'SENDING'
            ? `UPDATE message_outbox
               SET status = ?,
                   last_attempt_at = ?,
                   next_attempt_at = ?,
                   attempt_count = attempt_count + 1,
                   last_error = ?
               WHERE message_id = ?;`
            : `UPDATE message_outbox
               SET status = ?,
                   last_attempt_at = ?,
                   next_attempt_at = ?,
                   last_error = ?
               WHERE message_id = ?;`;

        await database.runAsync(updateOutboxSql, [
          status,
          Date.now(),
          nextAttemptAt || null,
          errorMsg || null,
          messageId,
        ]);

        await database.runAsync(
          `UPDATE messages
           SET status = ?
           WHERE id = ?;`,
          [status, messageId]
        );
      },
      (err) => {
        console.error('[SQLite Database] Error updating outbox item status:', err);
      }
    );
  });
}

export async function removeOutboxItem(messageId: string, options?: DbOperationOptions): Promise<void> {
  if (Platform.OS === 'web' && !testDb) return;
  await withDbOperation(options, async (database) => {
    await database.runAsync(`DELETE FROM message_outbox WHERE message_id = ?;`, [messageId]);
  });
}

export interface OutboxReconcileRecord {
  messageId: string;
  serverMessageId?: string;
  clientMessageId: string;
  chatId: string;
  createdAt: number;
}

export async function saveOutboxReconcileEntry(
  entry: Omit<OutboxReconcileRecord, 'createdAt'>,
  options?: DbOperationOptions
): Promise<void> {
  if (Platform.OS === 'web' && !testDb) return;
  await withDbOperation(options, async (database) => {
    await database.runAsync(
      `INSERT INTO outbox_reconcile (message_id, server_message_id, client_message_id, chat_id, created_at)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(message_id) DO UPDATE SET
         server_message_id = excluded.server_message_id,
         client_message_id = excluded.client_message_id,
         chat_id = excluded.chat_id;`,
      [entry.messageId, entry.serverMessageId || null, entry.clientMessageId, entry.chatId, Date.now()]
    );
  });
}

export async function getOutboxReconcileEntries(
  options?: DbOperationOptions
): Promise<OutboxReconcileRecord[]> {
  if (Platform.OS === 'web' && !testDb) return [];
  return withDbOperation(options, async (database) => {
    try {
      const rows = (await database.getAllAsync(
        `SELECT message_id as messageId, server_message_id as serverMessageId,
                client_message_id as clientMessageId, chat_id as chatId, created_at as createdAt
         FROM outbox_reconcile
         ORDER BY created_at ASC;`
      )) as any[];
      return (rows || []).map((r) => ({
        messageId: r.messageId,
        serverMessageId: r.serverMessageId || undefined,
        clientMessageId: r.clientMessageId,
        chatId: r.chatId,
        createdAt: r.createdAt,
      }));
    } catch {
      return [];
    }
  });
}

export async function removeOutboxReconcileEntry(
  messageId: string,
  options?: DbOperationOptions
): Promise<void> {
  if (Platform.OS === 'web' && !testDb) return;
  await withDbOperation(options, async (database) => {
    try {
      await database.runAsync(`DELETE FROM outbox_reconcile WHERE message_id = ?;`, [messageId]);
    } catch {
      // Ignore if table not present in legacy mock DB
    }
  });
}

export async function saveLocalMediaCacheRecord(
  record: LocalMediaCacheRecord,
  options?: DbOperationOptions
): Promise<void> {
  if (Platform.OS === 'web' && !testDb) return;
  await withDbOperation(options, async (database) => {
    await database.runAsync(
      `INSERT INTO local_media_cache (media_id, content_hash, local_cache_uri, mime_type, file_size, download_status, last_error, created_at, last_accessed_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(media_id) DO UPDATE SET
         content_hash=excluded.content_hash,
         local_cache_uri=excluded.local_cache_uri,
         file_size=excluded.file_size,
         download_status=excluded.download_status,
         last_error=excluded.last_error,
         last_accessed_at=excluded.last_accessed_at;`,
      [
        record.mediaId,
        record.contentHash || null,
        record.localCacheUri,
        record.mimeType || null,
        record.fileSize || 0,
        record.downloadStatus || 'NOT_CACHED',
        record.lastError || null,
        record.createdAt || Date.now(),
        record.lastAccessedAt || Date.now(),
      ]
    );
  });
}

export async function getLocalMediaCacheRecord(
  mediaId: string,
  options?: DbOperationOptions
): Promise<LocalMediaCacheRecord | null> {
  if (Platform.OS === 'web' && !testDb) return null;
  return withDbOperation(options, async (database) => {
    const row = (await database.getFirstAsync(
      `SELECT media_id as mediaId, content_hash as contentHash, local_cache_uri as localCacheUri,
              mime_type as mimeType, file_size as fileSize, download_status as downloadStatus,
              last_error as lastError, created_at as createdAt, last_accessed_at as lastAccessedAt
       FROM local_media_cache
       WHERE media_id = ?;`,
      [mediaId]
    )) as any;

    if (!row) return null;
    return {
      mediaId: row.mediaId,
      contentHash: row.contentHash,
      localCacheUri: row.localCacheUri,
      mimeType: row.mimeType,
      fileSize: row.fileSize,
      downloadStatus: row.downloadStatus,
      lastError: row.lastError,
      createdAt: row.createdAt,
      lastAccessedAt: row.lastAccessedAt,
    };
  });
}

export async function updateLocalMediaCacheStatus(
  mediaId: string,
  downloadStatus: LocalMediaCacheRecord['downloadStatus'],
  localCacheUri?: string,
  lastError?: string | null,
  options?: DbOperationOptions
): Promise<void> {
  if (Platform.OS === 'web' && !testDb) return;
  await withDbOperation(options, async (database) => {
    await database.runAsync(
      `UPDATE local_media_cache
       SET download_status = ?,
           local_cache_uri = COALESCE(?, local_cache_uri),
           last_error = ?,
           last_accessed_at = ?
       WHERE media_id = ?;`,
      [downloadStatus, localCacheUri || null, lastError || null, Date.now(), mediaId]
    );
  });
}

export async function getCacheStorageSummary(
  options?: DbOperationOptions
): Promise<{ totalCount: number; totalBytes: number }> {
  if (Platform.OS === 'web' && !testDb) return { totalCount: 0, totalBytes: 0 };
  return withDbOperation(options, async (database) => {
    const row = (await database.getFirstAsync(
      `SELECT COUNT(*) as totalCount, SUM(file_size) as totalBytes
       FROM local_media_cache
       WHERE download_status = 'CACHED';`
    )) as any;

    return {
      totalCount: row?.totalCount || 0,
      totalBytes: row?.totalBytes || 0,
    };
  });
}

export async function getEvictionCandidates(
  limit: number = 50,
  minEvictionAgeMs?: number,
  options?: DbOperationOptions
): Promise<LocalMediaCacheRecord[]> {
  if (Platform.OS === 'web' && !testDb) return [];
  return withDbOperation(options, async (database) => {
    const now = Date.now();
    const cutoffTime = minEvictionAgeMs !== undefined ? now - minEvictionAgeMs : now;

    const rows = (await database.getAllAsync(
      `SELECT media_id as mediaId, content_hash as contentHash, local_cache_uri as localCacheUri,
              mime_type as mimeType, file_size as fileSize, download_status as downloadStatus,
              last_error as lastError, created_at as createdAt, last_accessed_at as lastAccessedAt
       FROM local_media_cache
       WHERE download_status = 'CACHED'
         AND last_accessed_at <= ?
       ORDER BY last_accessed_at ASC
       LIMIT ?;`,
      [cutoffTime, limit]
    )) as any[];

    return (rows || []).map((r) => ({
      mediaId: r.mediaId,
      contentHash: r.contentHash,
      localCacheUri: r.localCacheUri,
      mimeType: r.mimeType,
      fileSize: r.fileSize,
      downloadStatus: r.downloadStatus,
      lastError: r.lastError,
      createdAt: r.createdAt,
      lastAccessedAt: r.lastAccessedAt,
    }));
  });
}

export async function markMediaAsNotCached(
  mediaId: string,
  lastError?: string | null,
  options?: DbOperationOptions
): Promise<void> {
  if (Platform.OS === 'web' && !testDb) return;
  await withDbOperation(options, async (database) => {
    await database.runAsync(
      `UPDATE local_media_cache
       SET download_status = 'NOT_CACHED',
           local_cache_uri = NULL,
           last_error = ?,
           last_accessed_at = ?
       WHERE media_id = ?;`,
      [lastError || null, Date.now(), mediaId]
    );
  });
}

export async function getOrphanCacheRecords(
  olderThanMs: number = 3600000,
  options?: DbOperationOptions
): Promise<LocalMediaCacheRecord[]> {
  if (Platform.OS === 'web' && !testDb) return [];
  return withDbOperation(options, async (database) => {
    const thresholdTime = Date.now() - olderThanMs;
    const rows = (await database.getAllAsync(
      `SELECT media_id as mediaId, content_hash as contentHash, local_cache_uri as localCacheUri,
              mime_type as mimeType, file_size as fileSize, download_status as downloadStatus,
              last_error as lastError, created_at as createdAt, last_accessed_at as lastAccessedAt
       FROM local_media_cache
       WHERE download_status IN ('NOT_CACHED', 'TRANSIENT_FAILURE', 'PERMANENT_FAILURE', 'STORAGE_FULL')
         AND last_accessed_at <= ?
       ORDER BY last_accessed_at ASC;`,
      [thresholdTime]
    )) as any[];

    return (rows || []).map((r) => ({
      mediaId: r.mediaId,
      contentHash: r.contentHash,
      localCacheUri: r.localCacheUri,
      mimeType: r.mimeType,
      fileSize: r.fileSize,
      downloadStatus: r.downloadStatus,
      lastError: r.lastError,
      createdAt: r.createdAt,
      lastAccessedAt: r.lastAccessedAt,
    }));
  });
}

export async function updateLastAccessedTimestamp(
  mediaId: string,
  timestamp: number = Date.now(),
  options?: DbOperationOptions
): Promise<void> {
  if (Platform.OS === 'web' && !testDb) return;
  await withDbOperation(options, async (database) => {
    await database.runAsync(
      `UPDATE local_media_cache
       SET last_accessed_at = ?
       WHERE media_id = ?;`,
      [timestamp, mediaId]
    );
  });
}

export async function getCacheSummaryStats(options?: DbOperationOptions): Promise<{
  cachedCount: number;
  totalSizeBytes: number;
  oldestAccessedAt: number | null;
  newestAccessedAt: number | null;
  statusBreakdown: Record<string, number>;
}> {
  if (Platform.OS === 'web' && !testDb) {
    return { cachedCount: 0, totalSizeBytes: 0, oldestAccessedAt: null, newestAccessedAt: null, statusBreakdown: {} };
  }
  return withDbOperation(options, async (database) => {
    const summaryRow = (await database.getFirstAsync(
      `SELECT COUNT(*) as cachedCount,
              SUM(file_size) as totalSizeBytes,
              MIN(last_accessed_at) as oldestAccessedAt,
              MAX(last_accessed_at) as newestAccessedAt
       FROM local_media_cache
       WHERE download_status = 'CACHED';`
    )) as any;

    const breakdownRows = (await database.getAllAsync(
      `SELECT download_status as status, COUNT(*) as count
       FROM local_media_cache
       GROUP BY download_status;`
    )) as any[];

    const statusBreakdown: Record<string, number> = {};
    if (breakdownRows && Array.isArray(breakdownRows)) {
      for (const r of breakdownRows) {
        statusBreakdown[r.status] = r.count;
      }
    }

    return {
      cachedCount: summaryRow?.cachedCount || 0,
      totalSizeBytes: summaryRow?.totalSizeBytes || 0,
      oldestAccessedAt: summaryRow?.oldestAccessedAt || null,
      newestAccessedAt: summaryRow?.newestAccessedAt || null,
      statusBreakdown,
    };
  });
}

export async function getAllCachedMediaRecords(
  options?: DbOperationOptions
): Promise<LocalMediaCacheRecord[]> {
  if (Platform.OS === 'web' && !testDb) return [];
  return withDbOperation(options, async (database) => {
    const rows = (await database.getAllAsync(
      `SELECT media_id as mediaId, content_hash as contentHash, local_cache_uri as localCacheUri,
              mime_type as mimeType, file_size as fileSize, download_status as downloadStatus,
              last_error as lastError, created_at as createdAt, last_accessed_at as lastAccessedAt
       FROM local_media_cache
       WHERE download_status = 'CACHED';`
    )) as any[];

    return (rows || []).map((r) => ({
      mediaId: r.mediaId,
      contentHash: r.contentHash,
      localCacheUri: r.localCacheUri,
      mimeType: r.mimeType,
      fileSize: r.fileSize,
      downloadStatus: r.downloadStatus,
      lastError: r.lastError,
      createdAt: r.createdAt,
      lastAccessedAt: r.lastAccessedAt,
    }));
  });
}
