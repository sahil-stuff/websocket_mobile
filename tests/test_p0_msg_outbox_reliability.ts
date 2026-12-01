/**
 * ASTRA P0-MSG Outbox Reliability & Fault-Injection Test Suite
 *
 * Exercises real `src/services/outboxService.ts` runtime behavior using `Module._load`
 * to inject deterministic, controllable mocks for SQLite (`database`), `socketClient`,
 * `axiosClient`, and `react-native`.
 */

import type { Store } from '@reduxjs/toolkit';
import type { LocalOutboxItem } from '../src/core/storage/database';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const Module = require('module');

interface OutboxRow {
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

interface DispatchedAction {
  type: string;
  payload: any;
}

// --- Controllable Mock State ---
let mockOutboxRows: OutboxRow[] = [];
let mockLocalMessages: Map<string, { id: string; chatId: string; status: string }> = new Map();
let updateStatusFault: ((messageId: string, status: string) => Error | null) | null = null;
let updateStatusCalls: Array<{
  messageId: string;
  status: string;
  errorMsg?: string | null;
  nextAttemptAt?: number | null;
}> = [];

let socketConnected = true;
let socketEmitCalls: Array<{ event: string; payload: any }> = [];
let socketEmitHandler: ((event: string, payload: any, ack?: (res: any) => void) => void) | null = null;

let httpPostCalls: Array<{ url: string; data: any; config?: any }> = [];
let httpPostHandler: ((url: string, data: any, config?: any) => Promise<any>) | null = null;

const mockDatabase = {
  async getPendingOutboxItems(): Promise<LocalOutboxItem[]> {
    const now = Date.now();
    return mockOutboxRows
      .filter(
        (r) =>
          (r.status === 'LOCAL_PENDING' || r.status === 'SENDING') &&
          (!r.nextAttemptAt || r.nextAttemptAt <= now)
      )
      .map((r) => ({ ...r }));
  },

  async updateOutboxItemStatus(
    messageId: string,
    status: 'LOCAL_PENDING' | 'SENDING' | 'SERVER_ACCEPTED' | 'RECIPIENT_PERSISTED' | 'FAILED',
    errorMsg?: string | null,
    nextAttemptAt?: number | null
  ): Promise<void> {
    updateStatusCalls.push({ messageId, status, errorMsg, nextAttemptAt });
    if (updateStatusFault) {
      const err = updateStatusFault(messageId, status);
      if (err) {
        throw err;
      }
    }
    const row = mockOutboxRows.find((r) => r.messageId === messageId);
    if (row) {
      row.status = status;
      row.lastError = errorMsg ?? null;
      row.nextAttemptAt = nextAttemptAt ?? null;
      row.lastAttemptAt = Date.now();
      row.attemptCount += 1;
    }
    const localMsg = mockLocalMessages.get(messageId);
    if (localMsg) {
      localMsg.status = status;
    }
  },

  async updateOutboxMediaUploadSuccess(
    messageId: string,
    mediaId: string,
    contentHash: string,
    _canonicalUrl: string,
    payloadData: any
  ): Promise<void> {
    const row = mockOutboxRows.find((r) => r.messageId === messageId);
    if (row) {
      row.mediaId = mediaId;
      row.contentHash = contentHash;
      row.stage = 'SOCKET_SEND';
      row.payload = JSON.stringify(payloadData);
    }
  },

  async removeOutboxItem(messageId: string): Promise<void> {
    mockOutboxRows = mockOutboxRows.filter((r) => r.messageId !== messageId);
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

// Install Module._load hook BEFORE requiring outboxService
const originalLoad = Module._load;
Module._load = function patchedLoad(request: string, parent: any, isMain: boolean) {
  if (request === '../core/storage/database' || request.endsWith('/core/storage/database')) {
    return mockDatabase;
  }
  if (request === '../core/socket/socketClient' || request.endsWith('/core/socket/socketClient')) {
    return { socketClient: mockSocketClient };
  }
  if (request === '../core/api/axiosClient' || request.endsWith('/core/api/axiosClient')) {
    return { axiosClient: mockAxiosClient };
  }
  if (request === 'react-native') {
    return { Platform: { OS: 'android' } };
  }
  return originalLoad.apply(this, [request, parent, isMain]);
};

// Require real outboxService after mocks are wired
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { outboxService } = require('../src/services/outboxService') as {
  outboxService: {
    setStore: (store: Store) => void;
    processOutbox: (store?: Store) => Promise<void>;
    retryMessage: (messageId: string, store?: Store) => Promise<void>;
    resetStateForTesting: () => void;
  };
};

// --- Test Helpers ---
function createMockStore() {
  const actions: DispatchedAction[] = [];
  const store = {
    dispatch(action: DispatchedAction) {
      actions.push(action);
      return action;
    },
    getState: () => ({}),
    subscribe: () => () => {},
    replaceReducer: () => {}
  } as unknown as Store;
  return { store, actions };
}

function resetAllMocks() {
  outboxService.resetStateForTesting();
  mockOutboxRows = [];
  mockLocalMessages = new Map();
  updateStatusFault = null;
  updateStatusCalls = [];
  socketConnected = true;
  socketEmitCalls = [];
  socketEmitHandler = null;
  httpPostCalls = [];
  httpPostHandler = null;
}

function seedOutboxItem(
  messageId: string,
  overrides: Partial<OutboxRow> = {},
  payloadOverrides: Record<string, any> = {}
): OutboxRow {
  const payload = JSON.stringify({
    clientMessageId: messageId,
    chatId: 'chat_p0',
    content: `Message ${messageId}`,
    type: 'text',
    ...payloadOverrides
  });
  const row: OutboxRow = {
    messageId,
    chatId: 'chat_p0',
    senderId: 'user_self',
    payload,
    stage: 'SOCKET_SEND',
    createdAt: Date.now(),
    status: 'LOCAL_PENDING',
    attemptCount: 0,
    lastAttemptAt: null,
    nextAttemptAt: null,
    lastError: null,
    ...overrides
  };
  mockOutboxRows.push(row);
  mockLocalMessages.set(messageId, {
    id: messageId,
    chatId: row.chatId,
    status: row.status
  });
  return row;
}

function getInternalState() {
  const svc = outboxService as any;
  return {
    isProcessing: svc.isProcessing as boolean,
    activeMessageLocks: svc.activeMessageLocks as Set<string>,
    reconcilePendingMap: svc.reconcilePendingMap as Map<string, any>
  };
}

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new Error(`Assertion failed: ${message}`);
  }
}

async function verifyLockReleasedAndFollowupSucceeds(label: string) {
  const state = getInternalState();
  assert(state.isProcessing === false, `[${label}] isProcessing must be false after failure`);
  assert(state.activeMessageLocks.size === 0, `[${label}] activeMessageLocks must be empty after failure`);

  // Immediately process a fresh message to prove queue is not wedged
  updateStatusFault = null;
  socketConnected = true;
  const followupId = `msg_followup_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  seedOutboxItem(followupId);
  socketEmitHandler = (_event, payload, ack) => {
    ack?.({ success: true, messageId: `srv_${followupId}`, clientMessageId: payload.clientMessageId });
  };
  const { store } = createMockStore();
  await outboxService.processOutbox(store);

  const row = mockOutboxRows.find((r) => r.messageId === followupId);
  assert(row?.status === 'SERVER_ACCEPTED', `[${label}] follow-up message must reach SERVER_ACCEPTED`);
  const postState = getInternalState();
  assert(postState.isProcessing === false && postState.activeMessageLocks.size === 0, `[${label}] follow-up must leave locks clean`);
}

// --- 12 Fault-Injection Scenarios ---

async function test1_SuccessfulSocketDelivery() {
  resetAllMocks();
  const { store, actions } = createMockStore();
  const msgId = 'msg_p0_1';
  seedOutboxItem(msgId);

  socketEmitHandler = (_event, payload, ack) => {
    assert(payload.clientMessageId === msgId, 'socket payload preserves clientMessageId');
    ack?.({ success: true, messageId: 'srv_1' });
  };

  await outboxService.processOutbox(store);

  const row = mockOutboxRows.find((r) => r.messageId === msgId);
  assert(row?.status === 'SERVER_ACCEPTED', 'SQLite status updated to SERVER_ACCEPTED');
  assert(httpPostCalls.length === 0, 'HTTP fallback must not be called on socket success');

  const acceptedAction = actions.find(
    (a) => a.type === 'chat/messageStatusUpdated' && a.payload?.status === 'SERVER_ACCEPTED'
  );
  assert(acceptedAction !== undefined, 'Redux SERVER_ACCEPTED action dispatched');
  assert(acceptedAction.payload.clientMessageId === msgId, 'Redux payload preserves clientMessageId');
  assert(acceptedAction.payload.serverMessageId === 'srv_1', 'Redux payload includes serverMessageId');
}

async function test2_PermanentServerRejection() {
  resetAllMocks();
  const { store, actions } = createMockStore();
  const msgId = 'msg_p0_2';
  seedOutboxItem(msgId);

  socketEmitHandler = (_event, _payload, ack) => {
    ack?.({ success: false, error: 'Not authorized to send in this chat' });
  };

  await outboxService.processOutbox(store);

  const row = mockOutboxRows.find((r) => r.messageId === msgId);
  assert(row?.status === 'FAILED', 'Permanent error marks SQLite status FAILED');
  assert(httpPostCalls.length === 0, 'HTTP fallback must not be called on permanent rejection');

  const failedAction = actions.find(
    (a) => a.type === 'chat/messageStatusUpdated' && a.payload?.status === 'FAILED'
  );
  assert(failedAction !== undefined, 'Redux FAILED action dispatched');
}

async function test3_TransientServerRejection() {
  resetAllMocks();
  const { store, actions } = createMockStore();
  const msgId = 'msg_p0_3';
  const before = Date.now();
  seedOutboxItem(msgId);

  socketEmitHandler = (_event, _payload, ack) => {
    ack?.({ success: false, error: 'Temporary rate limit exceeded' });
  };

  await outboxService.processOutbox(store);

  const row = mockOutboxRows.find((r) => r.messageId === msgId);
  assert(row?.status === 'LOCAL_PENDING', 'Transient error keeps SQLite status LOCAL_PENDING');
  assert(typeof row?.nextAttemptAt === 'number' && row.nextAttemptAt > before, 'nextAttemptAt scheduled in the future');
  assert(httpPostCalls.length === 0, 'HTTP fallback must not be called on transient rejection');

  const pendingAction = actions.find(
    (a) => a.type === 'chat/messageStatusUpdated' && a.payload?.status === 'LOCAL_PENDING'
  );
  assert(pendingAction !== undefined, 'Redux LOCAL_PENDING action dispatched');
}

async function test4_DelayedAcknowledgement() {
  resetAllMocks();
  const { store, actions } = createMockStore();
  const msgId = 'msg_p0_4';
  seedOutboxItem(msgId);

  socketEmitHandler = (_event, _payload, ack) => {
    setTimeout(() => {
      ack?.({ success: true, messageId: 'srv_delayed_4' });
    }, 50);
  };

  await outboxService.processOutbox(store);

  const row = mockOutboxRows.find((r) => r.messageId === msgId);
  assert(row?.status === 'SERVER_ACCEPTED', 'Delayed ack before 8000ms settles as SERVER_ACCEPTED');
  assert(httpPostCalls.length === 0, 'HTTP fallback must not be called when ack arrives in 50ms');
  assert(
    actions.some((a) => a.payload?.status === 'SERVER_ACCEPTED' && a.payload?.serverMessageId === 'srv_delayed_4'),
    'Redux receives delayed SERVER_ACCEPTED'
  );
}

async function test5_AckTimeoutAndHttpFallback() {
  // Part A: Simulated 8000ms ack timeout -> HTTP fallback succeeds
  resetAllMocks();
  const { store: storeA, actions: actionsA } = createMockStore();
  const msgIdA = 'msg_p0_5a';
  seedOutboxItem(msgIdA);

  socketEmitHandler = () => {
    // Never invoke ack callback -> triggers 8000ms timeout
  };
  httpPostHandler = async (_url, data) => ({
    data: { success: true, messageId: 'srv_http_5a', data: { message: { _id: 'srv_http_5a', clientMessageId: data.clientMessageId } } }
  });

  const realSetTimeout = global.setTimeout;
  (global as any).setTimeout = (fn: (...args: any[]) => void, delay?: number, ...args: any[]) => {
    const adjusted = delay === 8000 ? 15 : delay;
    return realSetTimeout(fn, adjusted, ...args);
  };

  try {
    await outboxService.processOutbox(storeA);
  } finally {
    global.setTimeout = realSetTimeout;
  }

  const rowA = mockOutboxRows.find((r) => r.messageId === msgIdA);
  assert(httpPostCalls.length === 1, 'Ack timeout triggers HTTP fallback');
  assert(rowA?.status === 'SERVER_ACCEPTED', 'HTTP fallback success updates SQLite to SERVER_ACCEPTED');
  assert(
    actionsA.some((a) => a.payload?.status === 'SERVER_ACCEPTED' && a.payload?.serverMessageId === 'srv_http_5a'),
    'Redux receives SERVER_ACCEPTED from HTTP fallback'
  );

  // Part B: Socket emit throws -> HTTP fallback fails -> deterministic FAILED
  resetAllMocks();
  const { store: storeB, actions: actionsB } = createMockStore();
  const msgIdB = 'msg_p0_5b';
  seedOutboxItem(msgIdB);

  socketEmitHandler = () => {
    throw new Error('Socket transport broken');
  };
  httpPostHandler = async () => {
    throw new Error('503 Service Unavailable');
  };

  await outboxService.processOutbox(storeB);

  const rowB = mockOutboxRows.find((r) => r.messageId === msgIdB);
  assert(httpPostCalls.length === 1, 'Socket emit throw triggers HTTP fallback');
  assert(rowB?.status === 'FAILED', 'Failed HTTP fallback marks item FAILED');
  assert(
    actionsB.some((a) => a.payload?.status === 'FAILED'),
    'Redux receives FAILED when both socket and HTTP fallback fail'
  );
}

async function test6_SqliteRejectionDuringAckPersistence() {
  resetAllMocks();
  const { store } = createMockStore();
  const msgId = 'msg_p0_6';
  seedOutboxItem(msgId);

  updateStatusFault = (_id, status) => {
    if (status === 'SERVER_ACCEPTED') {
      return new Error('SQLITE_BUSY: database is locked');
    }
    return null;
  };
  socketEmitHandler = (_event, _payload, ack) => {
    ack?.({ success: true, messageId: 'srv_6' });
  };

  // Must settle cleanly without throwing
  await outboxService.processOutbox(store);

  const state = getInternalState();
  assert(state.isProcessing === false, 'isProcessing reset to false after SQLite rejection');
  assert(state.activeMessageLocks.size === 0, 'activeMessageLocks cleared after SQLite rejection');
}

async function test7_ServerAcceptedButLocalPersistFailedReconciles() {
  resetAllMocks();
  const { store, actions } = createMockStore();
  const msgId = 'msg_p0_7';
  seedOutboxItem(msgId);

  // Fail only SERVER_ACCEPTED persistence on first pass
  updateStatusFault = (_id, status) => {
    if (status === 'SERVER_ACCEPTED') {
      return new Error('SQLITE_IOERR during ack persist');
    }
    return null;
  };
  socketEmitHandler = (_event, _payload, ack) => {
    ack?.({ success: true, messageId: 'srv-123' });
  };

  await outboxService.processOutbox(store);

  assert(httpPostCalls.length === 0, 'Must NOT call HTTP fallback when server already accepted');
  assert(socketEmitCalls.length === 1, 'Socket emit called once on initial delivery');
  const firstAccepted = actions.find(
    (a) => a.payload?.status === 'SERVER_ACCEPTED' && a.payload?.serverMessageId === 'srv-123'
  );
  assert(firstAccepted !== undefined, 'Dispatches SERVER_ACCEPTED to Redux even if SQLite persist failed');

  // Now SQLite recovers; subsequent processOutbox() must reconcile without resending
  updateStatusFault = null;
  await outboxService.processOutbox(store);

  assert(socketEmitCalls.length === 1, 'Subsequent processOutbox must NOT resend over socket');
  assert(httpPostCalls.length === 0, 'Subsequent processOutbox must NOT call HTTP fallback');
  const row = mockOutboxRows.find((r) => r.messageId === msgId);
  assert(row?.status === 'SERVER_ACCEPTED', 'Local SQLite reconciled to SERVER_ACCEPTED');
}

async function test8_DuplicateSocketAndHttpDeliveryPreservesClientMessageId() {
  resetAllMocks();
  const { store } = createMockStore();
  const msgId = 'msg_p0_8_dup';
  seedOutboxItem(msgId);

  socketEmitHandler = (_event, payload) => {
    assert(payload.clientMessageId === msgId, 'Socket payload carries clientMessageId');
    throw new Error('Socket dropped before ack');
  };
  httpPostHandler = async (_url, data) => {
    assert(data.clientMessageId === msgId, 'HTTP fallback payload preserves identical clientMessageId');
    return {
      data: { success: true, messageId: 'srv_8', data: { message: { _id: 'srv_8', clientMessageId: data.clientMessageId } } }
    };
  };

  await outboxService.processOutbox(store);

  assert(socketEmitCalls.length === 1, 'Socket attempted once');
  assert(httpPostCalls.length === 1, 'HTTP fallback attempted once');
  assert(
    socketEmitCalls[0].payload.clientMessageId === httpPostCalls[0].data.clientMessageId,
    'Identical clientMessageId across socket and HTTP fallback'
  );
  const matchingRows = mockOutboxRows.filter((r) => r.messageId === msgId);
  assert(matchingRows.length === 1 && mockLocalMessages.size === 1, 'No duplicate visible message rows created');
}

async function test9_AppRestartWithPendingSendingRecords() {
  resetAllMocks();
  const { store, actions } = createMockStore();
  const msgId = 'msg_p0_9_restart';
  // Simulate record left in SENDING state before app restart
  seedOutboxItem(msgId, { status: 'SENDING', attemptCount: 1 });

  // Simulate fresh app process
  outboxService.resetStateForTesting();

  socketEmitHandler = (_event, payload, ack) => {
    assert(payload.clientMessageId === msgId, 'Recovered SENDING item preserves clientMessageId');
    ack?.({ success: true, messageId: 'srv_9' });
  };

  await outboxService.processOutbox(store);

  const row = mockOutboxRows.find((r) => r.messageId === msgId);
  assert(row?.status === 'SERVER_ACCEPTED', 'Pending SENDING item recovered and delivered after restart');
  assert(
    actions.some((a) => a.payload?.messageId === msgId && a.payload?.status === 'SERVER_ACCEPTED'),
    'Redux notified of recovered message acceptance'
  );
}

async function test10_ConcurrentMessageProcessing() {
  resetAllMocks();
  const { store } = createMockStore();
  const msgId = 'msg_p0_10_concurrent';
  seedOutboxItem(msgId);

  socketEmitHandler = (_event, _payload, ack) => {
    setTimeout(() => {
      ack?.({ success: true, messageId: 'srv_10' });
    }, 30);
  };

  await Promise.all([
    outboxService.processOutbox(store),
    outboxService.processOutbox(store),
    outboxService.processOutbox(store)
  ]);

  assert(socketEmitCalls.length === 1, 'Parallel processOutbox() calls must not double-process the same messageId');
  const row = mockOutboxRows.find((r) => r.messageId === msgId);
  assert(row?.status === 'SERVER_ACCEPTED', 'Message delivered cleanly under concurrent calls');
}

async function test11_RetryPersistenceFailure() {
  resetAllMocks();
  const { store } = createMockStore();
  const msgId = 'msg_p0_11_retry';
  seedOutboxItem(msgId, { status: 'FAILED' });

  updateStatusFault = () => new Error('SQLITE_READONLY during retry');
  socketEmitHandler = (_event, _payload, ack) => {
    ack?.({ success: true, messageId: 'srv_11' });
  };

  // Must not throw or leak locks even when updateOutboxItemStatus rejects
  await outboxService.retryMessage(msgId, store);

  const state = getInternalState();
  assert(state.isProcessing === false, 'isProcessing false after retry persistence failure');
  assert(state.activeMessageLocks.size === 0, 'activeMessageLocks empty after retry persistence failure');
}

async function test12_LockReleaseAfterEveryFailurePath() {
  // Failure path 1: Permanent rejection
  resetAllMocks();
  seedOutboxItem('msg_fail_perm');
  socketEmitHandler = (_e, _p, ack) => ack?.({ success: false, error: 'Chat not found' });
  await outboxService.processOutbox(createMockStore().store);
  await verifyLockReleasedAndFollowupSucceeds('permanent-rejection');

  // Failure path 2: Transient rejection
  resetAllMocks();
  seedOutboxItem('msg_fail_trans');
  socketEmitHandler = (_e, _p, ack) => ack?.({ success: false, error: 'Gateway timeout' });
  await outboxService.processOutbox(createMockStore().store);
  await verifyLockReleasedAndFollowupSucceeds('transient-rejection');

  // Failure path 3: Socket throw + HTTP fallback failure
  resetAllMocks();
  seedOutboxItem('msg_fail_http');
  socketEmitHandler = () => {
    throw new Error('emit failed');
  };
  httpPostHandler = async () => {
    throw new Error('http failed');
  };
  await outboxService.processOutbox(createMockStore().store);
  await verifyLockReleasedAndFollowupSucceeds('http-fallback-failure');

  // Failure path 4: SQLite rejection during ack persistence
  resetAllMocks();
  seedOutboxItem('msg_fail_sqlite');
  updateStatusFault = (_id, status) => (status === 'SERVER_ACCEPTED' ? new Error('disk full') : null);
  socketEmitHandler = (_e, _p, ack) => ack?.({ success: true, messageId: 'srv_fail_sqlite' });
  await outboxService.processOutbox(createMockStore().store);
  await verifyLockReleasedAndFollowupSucceeds('sqlite-ack-rejection');

  // Failure path 5: Corrupted JSON payload
  resetAllMocks();
  seedOutboxItem('msg_fail_corrupt', { payload: '{bad-json' });
  await outboxService.processOutbox(createMockStore().store);
  await verifyLockReleasedAndFollowupSucceeds('corrupted-payload');

  // Failure path 6: Retry persistence failure
  resetAllMocks();
  seedOutboxItem('msg_fail_retry', { status: 'FAILED' });
  updateStatusFault = () => new Error('sqlite failure');
  await outboxService.retryMessage('msg_fail_retry', createMockStore().store);
  await verifyLockReleasedAndFollowupSucceeds('retry-persistence-failure');
}

async function main() {
  const tests: Array<{ name: string; fn: () => Promise<void> }> = [
    { name: '1. Successful socket delivery', fn: test1_SuccessfulSocketDelivery },
    { name: '2. Permanent server rejection', fn: test2_PermanentServerRejection },
    { name: '3. Transient server rejection', fn: test3_TransientServerRejection },
    { name: '4. Delayed acknowledgement', fn: test4_DelayedAcknowledgement },
    { name: '5. Acknowledgement timeout & HTTP fallback', fn: test5_AckTimeoutAndHttpFallback },
    { name: '6. SQLite rejection during ack persistence', fn: test6_SqliteRejectionDuringAckPersistence },
    { name: '7. Server accepted + local persist failure reconciliation', fn: test7_ServerAcceptedButLocalPersistFailedReconciles },
    { name: '8. Duplicate socket & HTTP delivery clientMessageId preservation', fn: test8_DuplicateSocketAndHttpDeliveryPreservesClientMessageId },
    { name: '9. App restart with pending SENDING records', fn: test9_AppRestartWithPendingSendingRecords },
    { name: '10. Concurrent message processing lock', fn: test10_ConcurrentMessageProcessing },
    { name: '11. Retry persistence failure', fn: test11_RetryPersistenceFailure },
    { name: '12. Lock release after every failure path', fn: test12_LockReleaseAfterEveryFailurePath }
  ];

  console.log('--- Running ASTRA P0-MSG Outbox Reliability Fault-Injection Suite ---');
  let passed = 0;

  for (const t of tests) {
    await t.fn();
    passed++;
    console.log(`  PASS: ${t.name}`);
  }

  console.log(`\nALL ${passed}/${tests.length} P0-MSG OUTBOX RELIABILITY TESTS PASSED.\n`);
}

main().catch((err) => {
  console.error('P0-MSG test suite failed:', err);
  process.exit(1);
});
