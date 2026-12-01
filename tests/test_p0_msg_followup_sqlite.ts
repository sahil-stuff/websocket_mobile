/**
 * ASTRA P0-MSG Reliability Follow-up — SQLite & Outbox Regression Test Suite
 *
 * Exercises real `src/core/storage/database.ts` and `src/services/outboxService.ts`
 * runtime behavior using `setTestDbInstance` and `Module._load` mocks for
 * `react-native`, `expo-sqlite`, `socketClient`, and `axiosClient`.
 */

import type { Store } from '@reduxjs/toolkit';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const Module = require('module');

interface SqliteOutboxRow {
  message_id: string;
  chat_id: string;
  sender_id: string;
  payload: string;
  local_media_uri: string | null;
  media_id: string | null;
  content_hash: string | null;
  stage: 'MEDIA_UPLOAD' | 'SOCKET_SEND';
  created_at: number;
  status: 'LOCAL_PENDING' | 'SENDING' | 'SERVER_ACCEPTED' | 'RECIPIENT_PERSISTED' | 'FAILED';
  attempt_count: number;
  last_attempt_at: number | null;
  next_attempt_at: number | null;
  last_error: string | null;
}

interface SqliteMessageRow {
  id: string;
  chat_id: string;
  status: string;
}

// --- Controllable SQLite & Transport State ---
let outboxTable: Map<string, SqliteOutboxRow> = new Map();
let messagesTable: Map<string, SqliteMessageRow> = new Map();
let execCalls: string[] = [];
let runCalls: Array<{ sql: string; params: any[] }> = [];

let execFault: ((sql: string) => Error | null) | null = null;
let runFault: ((sql: string, params: any[]) => Error | null) | null = null;

let socketConnected = true;
let socketEmitCalls: Array<{ event: string; payload: any }> = [];
let socketEmitHandler: ((event: string, payload: any, ack?: (res: any) => void) => void) | null = null;

let httpPostCalls: Array<{ url: string; data: any; config?: any }> = [];
let httpPostHandler: ((url: string, data: any, config?: any) => Promise<any>) | null = null;

const mockSqliteDb = {
  async execAsync(sql: string): Promise<void> {
    execCalls.push(sql);
    if (execFault) {
      const err = execFault(sql);
      if (err) throw err;
    }
  },

  async runAsync(sql: string, params: any[] = []): Promise<{ changes: number }> {
    runCalls.push({ sql, params });
    if (runFault) {
      const err = runFault(sql, params);
      if (err) throw err;
    }

    const normalized = sql.replace(/\s+/g, ' ').trim();

    if (/^UPDATE message_outbox SET /i.test(normalized)) {
      const messageId = params[params.length - 1];
      const row = outboxTable.get(messageId);
      if (!row) return { changes: 0 };

      const newStatus = params[0] as SqliteOutboxRow['status'];
      const lastAttemptAt = params[1] as number;
      const nextAttemptAt = params[2] as number | null;
      const lastError = params[params.length - 2] as string | null;

      row.status = newStatus;
      row.last_attempt_at = lastAttemptAt;
      row.next_attempt_at = nextAttemptAt;
      row.last_error = lastError;

      // Support both unconditional SQL (`attempt_count = attempt_count + 1`),
      // conditional SQL (`CASE WHEN ? = 'SENDING' ...` / `IIF(...)`),
      // and omitted `attempt_count` clause for non-SENDING transitions.
      if (/attempt_count\s*=\s*CASE\s+WHEN/i.test(normalized) || /attempt_count\s*=\s*IIF\s*\(/i.test(normalized)) {
        if (newStatus === 'SENDING') {
          row.attempt_count += 1;
        }
      } else if (/attempt_count\s*=\s*attempt_count\s*\+\s*1/i.test(normalized)) {
        row.attempt_count += 1;
      } else if (/attempt_count\s*=\s*attempt_count\s*\+\s*\?/i.test(normalized)) {
        row.attempt_count += Number(params[3] || 0);
      }

      return { changes: 1 };
    }

    if (/^UPDATE messages SET /i.test(normalized)) {
      const newStatus = params[0];
      const messageId = params[1];
      const msg = messagesTable.get(messageId);
      if (msg) {
        msg.status = newStatus;
        return { changes: 1 };
      }
      return { changes: 0 };
    }

    if (/^DELETE FROM message_outbox WHERE message_id = \?/i.test(normalized)) {
      const deleted = outboxTable.delete(params[0]);
      return { changes: deleted ? 1 : 0 };
    }

    return { changes: 0 };
  },

  async getAllAsync(sql: string, params: any[] = []): Promise<any[]> {
    const normalized = sql.replace(/\s+/g, ' ').trim();
    if (/FROM message_outbox/i.test(normalized)) {
      const now = typeof params[0] === 'number' ? params[0] : Date.now();
      return Array.from(outboxTable.values())
        .filter(
          (r) =>
            (r.status === 'LOCAL_PENDING' || r.status === 'SENDING') &&
            (r.next_attempt_at === null || r.next_attempt_at <= now)
        )
        .sort((a, b) => a.created_at - b.created_at)
        .map((r) => ({
          messageId: r.message_id,
          chatId: r.chat_id,
          senderId: r.sender_id,
          payload: r.payload,
          localMediaUri: r.local_media_uri,
          mediaId: r.media_id,
          contentHash: r.content_hash,
          stage: r.stage,
          createdAt: r.created_at,
          status: r.status,
          attemptCount: r.attempt_count,
          lastAttemptAt: r.last_attempt_at,
          nextAttemptAt: r.next_attempt_at,
          lastError: r.last_error
        }));
    }
    return [];
  },

  async getFirstAsync(_sql: string, _params: any[] = []): Promise<any> {
    return null;
  }
};

const mockSocketObj = {
  get connected() {
    return socketConnected;
  },
  emit(event: string, payload: any, ack?: (res: any) => void) {
    socketEmitCalls.push({ event, payload });
    if (socketEmitHandler) {
      socketEmitHandler(event, payload, ack);
    }
  }
};

const mockSocketClient = {
  getSocket: () => (socketConnected ? mockSocketObj : null),
  isConnected: () => socketConnected
};

const mockAxiosClient = {
  async post(url: string, data: any, config?: any) {
    httpPostCalls.push({ url, data, config });
    if (httpPostHandler) {
      return httpPostHandler(url, data, config);
    }
    return { data: { success: false } };
  }
};

// Wire Module._load BEFORE requiring real database.ts and outboxService.ts
const originalLoad = Module._load;
Module._load = function patchedLoad(request: string, parent: any, isMain: boolean) {
  if (request === 'react-native') {
    return { Platform: { OS: 'android' } };
  }
  if (request === 'expo-sqlite') {
    // Return null so getDb() returns null when setTestDbInstance(null) is active
    return null;
  }
  if (request === '../core/socket/socketClient' || request.endsWith('/core/socket/socketClient')) {
    return { socketClient: mockSocketClient };
  }
  if (request === '../core/api/axiosClient' || request.endsWith('/core/api/axiosClient')) {
    return { axiosClient: mockAxiosClient };
  }
  return originalLoad.apply(this, [request, parent, isMain]);
};

// Require REAL database.ts and REAL outboxService.ts
// eslint-disable-next-line @typescript-eslint/no-var-requires
const database = require('../src/core/storage/database') as typeof import('../src/core/storage/database');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { outboxService } = require('../src/services/outboxService') as {
  outboxService: {
    setStore: (store: Store) => void;
    processOutbox: (store?: Store) => Promise<void>;
    retryMessage: (messageId: string, store?: Store) => Promise<void>;
    resetStateForTesting: () => void;
  };
};

// --- Helpers ---
function assert(condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new Error(`Assertion failed: ${message}`);
  }
}

function createMockStore() {
  const actions: Array<{ type: string; payload: any }> = [];
  const store = {
    dispatch(action: { type: string; payload: any }) {
      actions.push(action);
      return action;
    },
    getState: () => ({}),
    subscribe: () => () => {},
    replaceReducer: () => {}
  } as unknown as Store;
  return { store, actions };
}

function resetState() {
  outboxService.resetStateForTesting();
  database.setTestDbInstance(mockSqliteDb);
  outboxTable = new Map();
  messagesTable = new Map();
  execCalls = [];
  runCalls = [];
  execFault = null;
  runFault = null;
  socketConnected = true;
  socketEmitCalls = [];
  socketEmitHandler = null;
  httpPostCalls = [];
  httpPostHandler = null;
}

function seedRow(messageId: string, overrides: Partial<SqliteOutboxRow> = {}): SqliteOutboxRow {
  const row: SqliteOutboxRow = {
    message_id: messageId,
    chat_id: 'chat_followup',
    sender_id: 'user_self',
    payload: JSON.stringify({
      clientMessageId: messageId,
      chatId: 'chat_followup',
      content: `Hello ${messageId}`,
      type: 'text'
    }),
    local_media_uri: null,
    media_id: null,
    content_hash: null,
    stage: 'SOCKET_SEND',
    created_at: Date.now(),
    status: 'LOCAL_PENDING',
    attempt_count: 0,
    last_attempt_at: null,
    next_attempt_at: null,
    last_error: null,
    ...overrides
  };
  outboxTable.set(messageId, row);
  messagesTable.set(messageId, {
    id: messageId,
    chat_id: row.chat_id,
    status: row.status
  });
  return row;
}

// --- Test 1 ---
async function test1_UpdateOutboxItemStatusThrowsAndRollsBackOnSqliteFailure() {
  // 1a: runAsync failure triggers ROLLBACK and rethrows
  resetState();
  seedRow('msg_run_fail');
  runFault = () => new Error('SQLITE_BUSY: database is locked');

  let caughtRunErr: Error | null = null;
  try {
    await database.updateOutboxItemStatus('msg_run_fail', 'SENDING');
  } catch (err: any) {
    caughtRunErr = err;
  }

  assert(caughtRunErr !== null, 'updateOutboxItemStatus must throw when runAsync fails');
  assert(
    caughtRunErr.message.includes('SQLITE_BUSY'),
    `Expected SQLITE_BUSY error, got: ${caughtRunErr.message}`
  );
  assert(
    execCalls.some((sql) => /ROLLBACK/i.test(sql)),
    'Expected ROLLBACK; to be executed on runAsync failure'
  );

  // 1b: execAsync('COMMIT;') failure triggers ROLLBACK and rethrows
  resetState();
  seedRow('msg_commit_fail');
  execFault = (sql) => (/COMMIT/i.test(sql) ? new Error('SQLITE_IOERR: commit failed') : null);

  let caughtCommitErr: Error | null = null;
  try {
    await database.updateOutboxItemStatus('msg_commit_fail', 'SERVER_ACCEPTED');
  } catch (err: any) {
    caughtCommitErr = err;
  }

  assert(caughtCommitErr !== null, 'updateOutboxItemStatus must throw when execAsync(COMMIT) fails');
  assert(
    caughtCommitErr.message.includes('SQLITE_IOERR'),
    `Expected SQLITE_IOERR error, got: ${caughtCommitErr.message}`
  );
  assert(
    execCalls.some((sql) => /ROLLBACK/i.test(sql)),
    'Expected ROLLBACK; to be executed on COMMIT failure'
  );
}

// --- Test 2 ---
async function test2_UpdateOutboxItemStatusThrowsWhenNativeDbIsNull() {
  resetState();
  // Platform.OS is 'android' (!== 'web') and expo-sqlite mock returns null
  database.setTestDbInstance(null);

  let caughtErr: Error | null = null;
  try {
    await database.updateOutboxItemStatus('msg_null_db', 'SENDING');
  } catch (err: any) {
    caughtErr = err;
  }

  assert(
    caughtErr !== null,
    'updateOutboxItemStatus must throw when native getDb() returns null (Platform.OS !== "web")'
  );
}

// --- Test 3 ---
async function test3_AttemptCountIncrementsOnlyOnSendingTransition() {
  resetState();
  seedRow('msg_attempt_count', { attempt_count: 0 });
  const getAttempts = (id: string) => outboxTable.get(id)!.attempt_count;

  // Attempt 1: LOCAL_PENDING -> SENDING (must increment 0 -> 1)
  await database.updateOutboxItemStatus('msg_attempt_count', 'SENDING');
  assert(
    getAttempts('msg_attempt_count') === 1,
    `Expected attempt_count === 1 after SENDING, got ${getAttempts('msg_attempt_count')}`
  );

  // Transient failure: SENDING -> LOCAL_PENDING (must NOT increment, stays 1)
  await database.updateOutboxItemStatus(
    'msg_attempt_count',
    'LOCAL_PENDING',
    'Transient network error',
    Date.now() + 1000
  );
  assert(
    getAttempts('msg_attempt_count') === 1,
    `Expected attempt_count === 1 after LOCAL_PENDING (no double-increment), got ${getAttempts('msg_attempt_count')}`
  );

  // Attempt 2: LOCAL_PENDING -> SENDING (must increment 1 -> 2)
  await database.updateOutboxItemStatus('msg_attempt_count', 'SENDING');
  assert(
    getAttempts('msg_attempt_count') === 2,
    `Expected attempt_count === 2 after second SENDING, got ${getAttempts('msg_attempt_count')}`
  );

  // Server accepted: SENDING -> SERVER_ACCEPTED (must NOT increment, stays 2)
  await database.updateOutboxItemStatus('msg_attempt_count', 'SERVER_ACCEPTED');
  assert(
    getAttempts('msg_attempt_count') === 2,
    `Expected attempt_count === 2 after SERVER_ACCEPTED (no double-increment), got ${getAttempts('msg_attempt_count')}`
  );

  // Permanent failure case: SENDING -> FAILED (must NOT increment)
  seedRow('msg_attempt_failed', { attempt_count: 0 });
  await database.updateOutboxItemStatus('msg_attempt_failed', 'SENDING');
  assert(getAttempts('msg_attempt_failed') === 1, 'Expected attempt_count === 1 after SENDING');

  await database.updateOutboxItemStatus('msg_attempt_failed', 'FAILED', 'Permanent error');
  assert(
    getAttempts('msg_attempt_failed') === 1,
    `Expected attempt_count === 1 after FAILED (no double-increment), got ${getAttempts('msg_attempt_failed')}`
  );
}

// --- Test 4 ---
async function test4_OutboxServiceCatchesRejectionReleasesLocksAndDoesNotResendAfterAccept() {
  resetState();
  const row = seedRow('msg_reconcile_real_db', { status: 'LOCAL_PENDING', attempt_count: 0 });

  // Inject SQLite failure ONLY when persisting SERVER_ACCEPTED
  runFault = (_sql, params) => {
    if (params[0] === 'SERVER_ACCEPTED') {
      return new Error('SQLITE_FULL: disk full during ack persist');
    }
    return null;
  };

  socketEmitHandler = (_event, _payload, ack) => {
    ack?.({ success: true, messageId: 'srv_msg_reconcile_1' });
  };

  const { store, actions } = createMockStore();

  // First pass: socket accepts, but SQLite throws on SERVER_ACCEPTED.
  // safeUpdateOutboxItemStatus must catch it cleanly without crashing processOutbox.
  await outboxService.processOutbox(store);

  const svcState = outboxService as any;
  assert(svcState.isProcessing === false, 'isProcessing must be false after SQLite rejection');
  assert(
    svcState.activeMessageLocks.size === 0,
    'activeMessageLocks must be empty after SQLite rejection'
  );
  assert(socketEmitCalls.length === 1, `Expected 1 socket emit, got ${socketEmitCalls.length}`);
  assert(
    actions.some((a) => a.payload?.status === 'SERVER_ACCEPTED'),
    'Redux store should still be notified of SERVER_ACCEPTED'
  );

  // Recover SQLite and run processOutbox() again: must reconcile without resending!
  runFault = null;
  await outboxService.processOutbox(store);

  assert(svcState.isProcessing === false, 'isProcessing must be false after reconciliation');
  assert(
    svcState.activeMessageLocks.size === 0,
    'activeMessageLocks must be empty after reconciliation'
  );
  assert(
    socketEmitCalls.length === 1,
    `Must NOT resend after server acceptance; expected 1 emit total, got ${socketEmitCalls.length}`
  );
  assert(httpPostCalls.length === 0, 'Must NOT call HTTP fallback after server acceptance');
  assert(
    row.status === 'SERVER_ACCEPTED',
    `Expected SQLite row status to reconcile to SERVER_ACCEPTED, got ${row.status}`
  );
}

async function main() {
  const tests: Array<{ name: string; fn: () => Promise<void> }> = [
    {
      name: '1. updateOutboxItemStatus throws and rolls back on SQLite failure',
      fn: test1_UpdateOutboxItemStatusThrowsAndRollsBackOnSqliteFailure
    },
    {
      name: '2. updateOutboxItemStatus throws when native getDb() returns null',
      fn: test2_UpdateOutboxItemStatusThrowsWhenNativeDbIsNull
    },
    {
      name: '3. attempt_count increments only on SENDING transition (no double-increment)',
      fn: test3_AttemptCountIncrementsOnlyOnSendingTransition
    },
    {
      name: '4. outboxService catches updateOutboxItemStatus rejection, clears locks, and does not resend after accept',
      fn: test4_OutboxServiceCatchesRejectionReleasesLocksAndDoesNotResendAfterAccept
    }
  ];

  console.log('--- Running ASTRA P0-MSG Follow-up SQLite & Outbox Tests ---');
  let passed = 0;

  for (const t of tests) {
    await t.fn();
    passed++;
    console.log(`  PASS: ${t.name}`);
  }

  console.log(`\nALL ${passed}/${tests.length} P0-MSG FOLLOW-UP TESTS PASSED.\n`);
}

main().catch((err) => {
  console.error('P0-MSG follow-up test suite failed:', err);
  process.exit(1);
});

