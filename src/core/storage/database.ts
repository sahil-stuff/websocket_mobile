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

let txMutex: Promise<void> = Promise.resolve();

/**
 * Serializes SQLite transactions on the shared expo-sqlite connection so
 * concurrent callers cannot interleave BEGIN TRANSACTION / COMMIT / ROLLBACK.
 */
async function runInSerializedTransaction<T>(
  database: any,
  fn: () => Promise<T>,
  onError?: (err: unknown) => void
): Promise<T> {
  const exec = async (): Promise<T> => {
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
  };
  const run = txMutex.then(exec, exec);
  txMutex = run.then(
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

let db: any = null;
let testDb: any = null;

export function setTestDbInstance(customDb: any): void {
  testDb = customDb;
}

export async function getDb(): Promise<any> {
  if (testDb) return testDb;
  if (Platform.OS === 'web' || !SQLite) return null;
  if (!db) {
    try {
      if (typeof SQLite.openDatabaseAsync === 'function') {
        db = await SQLite.openDatabaseAsync('app_local_v1.db');
      } else if (typeof SQLite.openDatabase === 'function') {
        db = SQLite.openDatabase('app_local_v1.db');
      }
    } catch (err) {
      console.warn('[SQLite] openDatabaseAsync warning (using in-memory fallback):', err);
      return null;
    }
  }
  return db;
}

/**
 * Initializes local client SQLite database tables and indexes.
 */
export async function initDatabase(): Promise<void> {
  if (Platform.OS === 'web') return;
  try {
    const database = await getDb();
    if (!database) return;

    await database.execAsync(`
      PRAGMA journal_mode = WAL;
      PRAGMA foreign_keys = ON;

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

      CREATE INDEX IF NOT EXISTS idx_messages_chat_ts ON messages (chat_id, timestamp DESC);
      CREATE INDEX IF NOT EXISTS idx_messages_chat_timestamp_id ON messages (chat_id, timestamp DESC, id DESC);
      CREATE INDEX IF NOT EXISTS idx_messages_status ON messages (status);
      CREATE INDEX IF NOT EXISTS idx_outbox_status_next ON message_outbox (status, next_attempt_at);
      CREATE INDEX IF NOT EXISTS idx_media_cache_status ON local_media_cache (download_status);
      CREATE INDEX IF NOT EXISTS idx_media_cache_eviction ON local_media_cache (download_status, last_accessed_at ASC);
    `);

    // Safe dynamic column migrations for existing databases
    const safeAddColumn = async (table: string, colDef: string) => {
      try {
        await database.runAsync(`ALTER TABLE ${table} ADD COLUMN ${colDef};`);
      } catch {
        // Ignored: Column already exists
      }
    };

    await safeAddColumn('messages', 'local_media_uri TEXT');
    await safeAddColumn('messages', 'media_id TEXT');
    await safeAddColumn('messages', 'content_hash TEXT');
    await safeAddColumn('messages', 'media_upload_status TEXT DEFAULT \'NONE\'');
    await safeAddColumn('message_outbox', 'local_media_uri TEXT');
    await safeAddColumn('message_outbox', 'media_id TEXT');
    await safeAddColumn('message_outbox', 'content_hash TEXT');
    await safeAddColumn('message_outbox', 'stage TEXT DEFAULT \'SOCKET_SEND\'');

    // Migration: Safe ALTER TABLE for Phase 6C & Phase 6D fields
    const alterQueries = [
      `ALTER TABLE messages ADD COLUMN local_media_uri TEXT;`,
      `ALTER TABLE messages ADD COLUMN media_id TEXT;`,
      `ALTER TABLE messages ADD COLUMN content_hash TEXT;`,
      `ALTER TABLE messages ADD COLUMN media_upload_status TEXT;`,
      `ALTER TABLE message_outbox ADD COLUMN local_media_uri TEXT;`,
      `ALTER TABLE message_outbox ADD COLUMN media_id TEXT;`,
      `ALTER TABLE message_outbox ADD COLUMN content_hash TEXT;`,
      `ALTER TABLE message_outbox ADD COLUMN stage TEXT DEFAULT 'MEDIA_UPLOAD';`
    ];
    for (const q of alterQueries) {
      try { await database.execAsync(q); } catch (e) { /* Column already exists, safe to ignore */ }
    }

    console.log('[SQLite Database] Local database initialized with WAL, indexes & Phase 6D local_media_cache successfully.');
  } catch (err) {
    console.error('[SQLite Database] Failed to initialize local database:', err);
  }
}

export async function saveLocalMessage(msg: LocalMessage): Promise<void> {
  if (Platform.OS === 'web') return;
  try {
    const database = await getDb();
    if (!database) return;

    // Ensure parent conversation row exists to satisfy FOREIGN KEY constraint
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
  } catch (err) {
    console.error('[SQLite Database] Error saving local message:', err);
  }
}

export async function getLocalMessages(chatId: string, limit = 50, offset = 0): Promise<LocalMessage[]> {
  if (Platform.OS === 'web') return [];
  try {
    const database = await getDb();
    if (!database) return [];

    const rows = (await database.getAllAsync(
      `SELECT id, chat_id as chatId, sender_id as senderId, content, type, media_url as mediaUrl, status, timestamp
       FROM messages
       WHERE chat_id = ?
       ORDER BY timestamp DESC
       LIMIT ? OFFSET ?;`,
      [chatId, limit, offset]
    )) as any[];

    return rows.map((r) => ({
      id: r.id,
      chatId: r.chatId,
      senderId: r.senderId,
      content: r.content,
      type: r.type,
      mediaUrl: r.mediaUrl,
      status: r.status,
      timestamp: r.timestamp,
    }));
  } catch (err) {
    console.error('[SQLite Database] Error getting local messages:', err);
    return [];
  }
}

export async function getLocalMessagesCursor(
  chatId: string,
  limit = 50,
  beforeCursor?: { timestamp: number; id: string }
): Promise<LocalMessage[]> {
  if (Platform.OS === 'web') return [];
  try {
    const database = await getDb();
    if (!database) return [];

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

    return rows.map((r) => ({
      id: r.id,
      chatId: r.chatId,
      senderId: r.senderId,
      content: r.content,
      type: r.type,
      mediaUrl: r.mediaUrl,
      status: r.status,
      timestamp: r.timestamp,
    }));
  } catch (err) {
    console.error('[SQLite Database] Error getting local messages with cursor:', err);
    return [];
  }
}

export async function saveLocalConversation(conv: LocalConversation): Promise<void> {
  if (Platform.OS === 'web') return;
  try {
    const database = await getDb();
    if (!database) return;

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
  } catch (err) {
    console.error('[SQLite Database] Error saving local conversation:', err);
  }
}

export async function getLocalConversations(): Promise<LocalConversation[]> {
  if (Platform.OS === 'web') return [];
  try {
    const database = await getDb();
    if (!database) return [];

    const rows = (await database.getAllAsync(
      `SELECT id, peer_id as peerId, name, avatar, last_message as lastMessage, last_timestamp as lastTimestamp, unread_count as unreadCount
       FROM conversations
       ORDER BY last_timestamp DESC;`
    )) as any[];

    return rows.map((r) => ({
      id: r.id,
      peerId: r.peerId,
      name: r.name,
      avatar: r.avatar,
      lastMessage: r.lastMessage,
      lastTimestamp: r.lastTimestamp,
      unreadCount: r.unreadCount,
    }));
  } catch (err) {
    console.error('[SQLite Database] Error getting local conversations:', err);
    return [];
  }
}

export async function getMigrationState(chatId: string): Promise<MigrationState | null> {
  if (Platform.OS === 'web') return null;
  try {
    const database = await getDb();
    if (!database) return null;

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
  } catch (err) {
    console.error('[SQLite Database] Error getting migration state:', err);
    return null;
  }
}

export async function saveMigrationBatchAtomic(
  chatId: string,
  messages: LocalMessage[],
  stateUpdate: {
    status: 'IN_PROGRESS' | 'COMPLETED' | 'FAILED';
    nextCursor?: string | null;
    batchCount: number;
    checksum: string;
  }
): Promise<void> {
  if (Platform.OS === 'web') return;
  const database = await getDb();
  if (!database) {
    return;
  }

  await runInSerializedTransaction(
    database,
    async () => {
      // Check if migration status is DELETED
      const migrationCheck = (await database.getFirstAsync(
        `SELECT status FROM migration_state WHERE chat_id = ?;`,
        [chatId]
      )) as any;

      if (migrationCheck && migrationCheck.status === 'DELETED') {
        throw new Error('Chat migration aborted: Chat has been permanently deleted');
      }

    // Ensure parent conversation row exists to satisfy FOREIGN KEY constraint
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
}

/**
 * Atomically purges all SQLite records for a chat (outbox, messages, conversation)
 * and sets migration_state status to 'DELETED'.
 */
export async function deleteLocalChatAtomic(chatId: string): Promise<void> {
  if (Platform.OS === 'web') return;
  const database = await getDb();
  if (!database) return;

  await runInSerializedTransaction(
    database,
    async () => {
      // Purge outbox items for this chat
    await database.runAsync(`DELETE FROM message_outbox WHERE chat_id = ?;`, [chatId]);

    // Purge messages for this chat
    await database.runAsync(`DELETE FROM messages WHERE chat_id = ?;`, [chatId]);

    // Purge conversation row
    await database.runAsync(`DELETE FROM conversations WHERE id = ?;`, [chatId]);

    // Insert or update migration_state to DELETED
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
}

export async function setMigrationFailedState(chatId: string, errorMsg: string): Promise<void> {
  if (Platform.OS === 'web') return;
  try {
    const database = await getDb();
    if (!database) return;

    await database.runAsync(
      `UPDATE migration_state SET status = 'FAILED', updated_at = ? WHERE chat_id = ?;`,
      [Date.now(), chatId]
    );
  } catch (err) {
    console.error('[SQLite Database] Error setting migration failed state:', err);
  }
}

/**
 * Atomically saves an outbound message into SQLite messages table AND message_outbox table.
 * If either fails, the transaction rolls back.
 */
export async function saveOutboundMessageAtomic(
  msg: LocalMessage,
  payloadData: any
): Promise<void> {
  if (Platform.OS === 'web') return;
  const database = await getDb();
  if (!database) {
    return;
  }

  await runInSerializedTransaction(
    database,
    async () => {
      // 1. Ensure conversation row exists for foreign key constraint
    await database.runAsync(
      `INSERT OR IGNORE INTO conversations (id, last_timestamp, unread_count)
       VALUES (?, ?, 0);`,
      [msg.chatId, msg.timestamp || Date.now()]
    );

    // 2. Insert message record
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

    // 3. Insert outbox payload record
    const payloadStr = typeof payloadData === 'string' ? payloadData : JSON.stringify(payloadData);
    const initialStage = (msg.localMediaUri && !msg.mediaId) ? 'MEDIA_UPLOAD' : 'SOCKET_SEND';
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
}

/**
 * Retrieves pending items from message_outbox table.
 */
export async function getPendingOutboxItems(): Promise<LocalOutboxItem[]> {
  if (Platform.OS === 'web') return [];
  try {
    const database = await getDb();
    if (!database) return [];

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

    return rows.map((r) => ({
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
  } catch (err) {
    console.error('[SQLite Database] Error getting pending outbox items:', err);
    return [];
  }
}

/**
 * Atomically updates SQLite state upon successful Stage 1 media upload.
 * Sets remote mediaId, contentHash, canonical mediaUrl, and advances stage to SOCKET_SEND.
 */
export async function updateOutboxMediaUploadSuccess(
  messageId: string,
  mediaId: string,
  contentHash: string,
  canonicalMediaUrl: string,
  updatedPayload: any
): Promise<void> {
  if (Platform.OS === 'web') return;
  const database = await getDb();
  if (!database) return;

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
  ).catch(() => {});
}

/**
 * Updates status of an outbox item and corresponding local message row.
 */
export async function updateOutboxItemStatus(
  messageId: string,
  status: 'LOCAL_PENDING' | 'SENDING' | 'SERVER_ACCEPTED' | 'RECIPIENT_PERSISTED' | 'FAILED',
  errorMsg?: string | null,
  nextAttemptAt?: number | null
): Promise<void> {
  if (Platform.OS === 'web') return;
  const database = await getDb();
  if (!database) {
    throw new Error('SQLite database unavailable for updateOutboxItemStatus');
  }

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
}

/**
 * Removes an item from message_outbox when delivery is finalized.
 */
export async function removeOutboxItem(messageId: string): Promise<void> {
  if (Platform.OS === 'web') return;
  try {
    const database = await getDb();
    if (!database) return;

    await database.runAsync(
      `DELETE FROM message_outbox WHERE message_id = ?;`,
      [messageId]
    );
  } catch (err) {
    console.error('[SQLite Database] Error removing outbox item:', err);
  }
}

/**
 * Saves or updates a media cache record in local_media_cache SQLite table.
 */
export async function saveLocalMediaCacheRecord(record: LocalMediaCacheRecord): Promise<void> {
  if (Platform.OS === 'web') return;
  try {
    const database = await getDb();
    if (!database) return;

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
  } catch (err) {
    console.error('[SQLite Database] Error saving media cache record:', err);
  }
}

/**
 * Gets a media cache record by mediaId.
 */
export async function getLocalMediaCacheRecord(mediaId: string): Promise<LocalMediaCacheRecord | null> {
  if (Platform.OS === 'web') return null;
  try {
    const database = await getDb();
    if (!database) return null;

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
  } catch (err) {
    console.error('[SQLite Database] Error getting media cache record:', err);
    return null;
  }
}

/**
 * Updates download status and last_accessed_at of a media cache record.
 */
export async function updateLocalMediaCacheStatus(
  mediaId: string,
  downloadStatus: LocalMediaCacheRecord['downloadStatus'],
  localCacheUri?: string,
  lastError?: string | null
): Promise<void> {
  if (Platform.OS === 'web') return;
  try {
    const database = await getDb();
    if (!database) return;

    await database.runAsync(
      `UPDATE local_media_cache
       SET download_status = ?,
           local_cache_uri = COALESCE(?, local_cache_uri),
           last_error = ?,
           last_accessed_at = ?
       WHERE media_id = ?;`,
      [downloadStatus, localCacheUri || null, lastError || null, Date.now(), mediaId]
    );
  } catch (err) {
    console.error('[SQLite Database] Error updating media cache status:', err);
  }
}

/**
 * Returns summary statistics for media cache (count, total byte size).
 * Used for tracking cache usage without executing hard premature eviction (Correction 2).
 */
export async function getCacheStorageSummary(): Promise<{ totalCount: number; totalBytes: number }> {
  if (Platform.OS === 'web') return { totalCount: 0, totalBytes: 0 };
  try {
    const database = await getDb();
    if (!database) return { totalCount: 0, totalBytes: 0 };

    const row = (await database.getFirstAsync(
      `SELECT COUNT(*) as totalCount, SUM(file_size) as totalBytes
       FROM local_media_cache
       WHERE download_status = 'CACHED';`
    )) as any;

    return {
      totalCount: row?.totalCount || 0,
      totalBytes: row?.totalBytes || 0,
    };
  } catch (err) {
    console.error('[SQLite Database] Error getting cache storage summary:', err);
    return { totalCount: 0, totalBytes: 0 };
  }
}

/**
 * Retrieves LRU eviction candidate records ordered by last_accessed_at ASC.
 * Only returns records with download_status = 'CACHED'.
 */
export async function getEvictionCandidates(
  limit: number = 50,
  minEvictionAgeMs?: number
): Promise<LocalMediaCacheRecord[]> {
  if (Platform.OS === 'web') return [];
  try {
    const database = await getDb();
    if (!database) return [];

    const now = Date.now();
    const cutoffTime = minEvictionAgeMs !== undefined ? (now - minEvictionAgeMs) : now;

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

    if (!rows) return [];

    return rows.map((r) => ({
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
  } catch (err) {
    console.error('[SQLite Database] Error getting eviction candidates:', err);
    return [];
  }
}

/**
 * Updates a media cache record status to NOT_CACHED in SQLite and clears local_cache_uri.
 * NOTE: This is a metadata state update only; it does NOT delete physical disk files.
 */
export async function markMediaAsNotCached(mediaId: string, lastError?: string | null): Promise<void> {
  if (Platform.OS === 'web') return;
  try {
    const database = await getDb();
    if (!database) return;

    await database.runAsync(
      `UPDATE local_media_cache
       SET download_status = 'NOT_CACHED',
           local_cache_uri = NULL,
           last_error = ?,
           last_accessed_at = ?
       WHERE media_id = ?;`,
      [lastError || null, Date.now(), mediaId]
    );
  } catch (err) {
    console.error('[SQLite Database] Error marking media as not cached:', err);
  }
}

/**
 * Gets orphan or stale failure cache records older than a threshold (in ms).
 */
export async function getOrphanCacheRecords(olderThanMs: number = 3600000): Promise<LocalMediaCacheRecord[]> {
  if (Platform.OS === 'web') return [];
  try {
    const database = await getDb();
    if (!database) return [];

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

    if (!rows) return [];

    return rows.map((r) => ({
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
  } catch (err) {
    console.error('[SQLite Database] Error getting orphan cache records:', err);
    return [];
  }
}

/**
 * Updates last_accessed_at timestamp for a mediaId record in local_media_cache.
 */
export async function updateLastAccessedTimestamp(mediaId: string, timestamp: number = Date.now()): Promise<void> {
  if (Platform.OS === 'web') return;
  try {
    const database = await getDb();
    if (!database) return;

    await database.runAsync(
      `UPDATE local_media_cache
       SET last_accessed_at = ?
       WHERE media_id = ?;`,
      [timestamp, mediaId]
    );
  } catch (err) {
    console.error('[SQLite Database] Error updating last accessed timestamp:', err);
  }
}

/**
 * Returns summary statistics for media cache.
 */
export async function getCacheSummaryStats(): Promise<{
  cachedCount: number;
  totalSizeBytes: number;
  oldestAccessedAt: number | null;
  newestAccessedAt: number | null;
  statusBreakdown: Record<string, number>;
}> {
  if (Platform.OS === 'web') {
    return { cachedCount: 0, totalSizeBytes: 0, oldestAccessedAt: null, newestAccessedAt: null, statusBreakdown: {} };
  }
  try {
    const database = await getDb();
    if (!database) {
      return { cachedCount: 0, totalSizeBytes: 0, oldestAccessedAt: null, newestAccessedAt: null, statusBreakdown: {} };
    }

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
  } catch (err) {
    console.error('[SQLite Database] Error getting cache summary stats:', err);
    return { cachedCount: 0, totalSizeBytes: 0, oldestAccessedAt: null, newestAccessedAt: null, statusBreakdown: {} };
  }
}

/**
 * Retrieves all media cache records with download_status = 'CACHED'.
 * Used by startup missing-file reconciliation.
 */
export async function getAllCachedMediaRecords(): Promise<LocalMediaCacheRecord[]> {
  if (Platform.OS === 'web') return [];
  try {
    const database = await getDb();
    if (!database) return [];

    const rows = (await database.getAllAsync(
      `SELECT media_id as mediaId, content_hash as contentHash, local_cache_uri as localCacheUri,
              mime_type as mimeType, file_size as fileSize, download_status as downloadStatus,
              last_error as lastError, created_at as createdAt, last_accessed_at as lastAccessedAt
       FROM local_media_cache
       WHERE download_status = 'CACHED';`
    )) as any[];

    if (!rows) return [];

    return rows.map((r) => ({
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
  } catch (err) {
    console.error('[SQLite Database] Error getting all cached media records:', err);
    return [];
  }
}



