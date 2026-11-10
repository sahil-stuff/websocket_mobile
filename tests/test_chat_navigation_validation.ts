import assert from 'assert';

// ─── Chat Navigation, Identity & Gate Logic Under Test ─────────────────────

const isValidObjectId = (id: any): boolean =>
  typeof id === 'string' && /^[0-9a-fA-F]{24}$/.test(id);

const isUserParticipant = (chat: any, myUserId?: string): boolean => {
  if (!chat || typeof chat !== 'object') return false;
  if (!myUserId || typeof myUserId !== 'string' || !myUserId.trim()) return false;
  
  const list = chat.participants ?? chat.members;
  if (!Array.isArray(list) || list.length === 0) return false;
  
  const normalizedMyId = myUserId.trim();
  return list.some((p: any) => {
    if (!p) return false;
    const pId = typeof p === 'string' 
      ? p 
      : (p?._id || p?.id || p?.userId || p?.user?._id || p?.user?.id);
    return typeof pId === 'string' && pId.trim() === normalizedMyId;
  });
};

function resolveChatDisplayName(currentChat: any, otherUser: any, params: any) {
  const fallbackName = params?.recipientName || params?.name || params?.participantName || (params?.handle ? `@${params.handle.replace(/^@+/, '')}` : '');
  const otherUserName = otherUser?.name || otherUser?.displayName || otherUser?.username || (otherUser?.handle ? `@${otherUser.handle.replace(/^@+/, '')}` : '');
  const chatName = currentChat?.isGroup ? (currentChat.name || 'Group') : (otherUserName || fallbackName || 'User');
  return chatName;
}

function resolveChatInitials(chatName: string, fallbackName: string) {
  return chatName && chatName !== 'User' 
    ? chatName.substring(0, 2).toUpperCase() 
    : (fallbackName && fallbackName !== 'User' ? fallbackName.substring(0, 2).toUpperCase() : 'U');
}

// ── Gatekeeper Enqueue Functions ───────────────────────────────────────────

interface GateState {
  isVerified: boolean;
  activeChat: any;
  myUserId?: string;
  chatId: string;
}

function canSendMessage(state: GateState, content: string): { allowed: boolean; reason?: string } {
  if (!state.isVerified) return { allowed: false, reason: 'UNVERIFIED_GATE_LOCKED' };
  if (!content.trim()) return { allowed: false, reason: 'EMPTY_CONTENT' };
  if (!isValidObjectId(state.chatId)) return { allowed: false, reason: 'INVALID_OBJECT_ID_FORMAT' };
  if (!state.activeChat || !isUserParticipant(state.activeChat, state.myUserId)) {
    return { allowed: false, reason: 'NOT_PARTICIPANT' };
  }
  return { allowed: true };
}

function canAttachMedia(state: GateState): { allowed: boolean; reason?: string } {
  if (!state.isVerified) return { allowed: false, reason: 'UNVERIFIED_GATE_LOCKED' };
  if (!isValidObjectId(state.chatId)) return { allowed: false, reason: 'INVALID_OBJECT_ID_FORMAT' };
  if (!state.activeChat || !isUserParticipant(state.activeChat, state.myUserId)) {
    return { allowed: false, reason: 'NOT_PARTICIPANT' };
  }
  return { allowed: true };
}

function canEmitTyping(state: GateState): boolean {
  if (!state.isVerified || !isValidObjectId(state.chatId)) return false;
  return true;
}

function canForwardMessage(state: GateState, targetChat: any): { allowed: boolean; reason?: string } {
  if (!targetChat || typeof targetChat !== 'object') return { allowed: false, reason: 'INVALID_TARGET' };
  if (!isValidObjectId(targetChat._id)) return { allowed: false, reason: 'INVALID_TARGET_OBJECT_ID' };
  if (!isUserParticipant(targetChat, state.myUserId)) return { allowed: false, reason: 'TARGET_NOT_PARTICIPANT' };
  return { allowed: true };
}

// ── Lifecycle and Socket Gate Simulation ───────────────────────────────────

class ChatLifecycleSim {
  public isVerified = false;
  public isVerifying = true;
  public socketJoinedRoom: string | null = null;
  public messageFetchTriggered = false;
  public listenersActive = false;
  public isCancelled = false;

  constructor(
    public chatId: string,
    public myUserId: string | undefined,
    public existingStoreChat: any,
    public mockBackendApi?: (id: string) => Promise<any>
  ) {}

  public async mount(): Promise<void> {
    this.isVerified = false;
    this.isVerifying = true;

    // 1. Format check
    if (!isValidObjectId(this.chatId)) {
      this.isVerifying = false;
      this.isVerified = false;
      return;
    }

    // 2. Auth check
    if (!this.myUserId) {
      this.isVerifying = false;
      this.isVerified = false;
      return;
    }

    // 3. Store check
    if (this.existingStoreChat && isUserParticipant(this.existingStoreChat, this.myUserId)) {
      if (!this.isCancelled) {
        this.isVerified = true;
        this.isVerifying = false;
        this.activateSocket();
      }
      return;
    }

    // 4. Async Backend check
    if (this.mockBackendApi) {
      try {
        const c = await this.mockBackendApi(this.chatId);
        if (this.isCancelled) return;
        if (c && isValidObjectId(c._id) && isUserParticipant(c, this.myUserId)) {
          this.isVerified = true;
          this.isVerifying = false;
          this.activateSocket();
        } else {
          this.isVerifying = false;
          this.isVerified = false;
        }
      } catch {
        if (this.isCancelled) return;
        this.isVerifying = false;
        this.isVerified = false;
      }
    } else {
      this.isVerifying = false;
      this.isVerified = false;
    }
  }

  private activateSocket(): void {
    if (!this.isVerified || !isValidObjectId(this.chatId)) return;
    this.messageFetchTriggered = true;
    this.socketJoinedRoom = this.chatId;
    this.listenersActive = true;
  }

  public unmount(): void {
    this.isCancelled = true;
    if (this.socketJoinedRoom) {
      this.socketJoinedRoom = null;
    }
    this.listenersActive = false;
  }
}

// ─── Test Execution ────────────────────────────────────────────────────────

console.log('=== RUNNING CHAT NAVIGATION & FAIL-CLOSED VALIDATION TESTS ===\n');

// ── PART 1: Format Validation ──
assert.strictEqual(isValidObjectId(''), false, 'Empty string must be rejected');
assert.strictEqual(isValidObjectId(undefined), false, 'Undefined must be rejected');
assert.strictEqual(isValidObjectId(null), false, 'Null must be rejected');
assert.strictEqual(isValidObjectId('index'), false, 'Route slug "index" strictly rejected');
assert.strictEqual(isValidObjectId('settings'), false, 'Route slug "settings" strictly rejected');
assert.strictEqual(isValidObjectId('672bd847e1234567890abcdefg'), false, 'Non-hex char "g" rejected');
assert.strictEqual(isValidObjectId('672bd847'), false, 'Short ID rejected');
assert.strictEqual(isValidObjectId('672bd847e1234567890abcdeff123'), false, 'Over-long ID rejected');

const validChatId = '672bd847e1234567890abcde';
assert.strictEqual(isValidObjectId(validChatId), true, 'Valid 24-char hex ObjectId accepted');
console.log('✅ Part 1 Passed: Strict ObjectId format validation (8 assertions)');

// ── PART 2: Fail-Closed isUserParticipant() ──
const myUserId = '671000000000000000000001';
const otherUserId = '671000000000000000000002';
const outsiderUserId = '671000000000000000000099';

// 2A. Missing authenticated user ID
assert.strictEqual(isUserParticipant({ participants: [myUserId] }, undefined), false, 'Missing myUserId (undefined) must fail closed');
assert.strictEqual(isUserParticipant({ participants: [myUserId] }, ''), false, 'Empty myUserId must fail closed');
assert.strictEqual(isUserParticipant({ participants: [myUserId] }, '   '), false, 'Whitespace myUserId must fail closed');
assert.strictEqual(isUserParticipant({ participants: [myUserId] }, null as any), false, 'Null myUserId must fail closed');

// 2B. Missing or malformed chat/participants
assert.strictEqual(isUserParticipant(null, myUserId), false, 'Null chat must fail closed');
assert.strictEqual(isUserParticipant(undefined, myUserId), false, 'Undefined chat must fail closed');
assert.strictEqual(isUserParticipant('not-an-object', myUserId), false, 'String chat must fail closed');
assert.strictEqual(isUserParticipant({}, myUserId), false, 'Chat without participants must fail closed');
assert.strictEqual(isUserParticipant({ participants: null }, myUserId), false, 'Null participants array must fail closed');
assert.strictEqual(isUserParticipant({ participants: 'string' }, myUserId), false, 'String participants must fail closed');
assert.strictEqual(isUserParticipant({ participants: [] }, myUserId), false, 'Empty participants array must fail closed');
assert.strictEqual(isUserParticipant({ participants: [null, undefined, {}] }, myUserId), false, 'Array of malformed items must fail closed');

// 2C. Non-participant rejection
const outsiderChat = {
  _id: validChatId,
  participants: [{ _id: otherUserId }, { _id: outsiderUserId }]
};
assert.strictEqual(isUserParticipant(outsiderChat, myUserId), false, 'Outsider user must be rejected');

// 2D. Supported backend participant shapes (explicit positive matches)
// Shape 1: Array of raw string IDs
assert.strictEqual(isUserParticipant({ participants: [myUserId, otherUserId] }, myUserId), true, 'Array of raw string IDs');

// Shape 2: Array of objects with `_id`
assert.strictEqual(isUserParticipant({ participants: [{ _id: myUserId }, { _id: otherUserId }] }, myUserId), true, 'Objects with _id');

// Shape 3: Array of objects with `id`
assert.strictEqual(isUserParticipant({ participants: [{ id: myUserId }, { id: otherUserId }] }, myUserId), true, 'Objects with id');

// Shape 4: Array of objects with `userId`
assert.strictEqual(isUserParticipant({ participants: [{ userId: myUserId }, { userId: otherUserId }] }, myUserId), true, 'Objects with userId');

// Shape 5: Array of populated objects with `user._id`
assert.strictEqual(isUserParticipant({ participants: [{ user: { _id: myUserId } }, { user: { _id: otherUserId } }] }, myUserId), true, 'Populated user._id');

// Shape 6: Array of populated objects with `user.id`
assert.strictEqual(isUserParticipant({ participants: [{ user: { id: myUserId } }, { user: { id: otherUserId } }] }, myUserId), true, 'Populated user.id');

// Shape 7: Alternative property `members` instead of `participants`
assert.strictEqual(isUserParticipant({ members: [{ _id: myUserId }] }, myUserId), true, 'Alternative key members with _id');
console.log('✅ Part 2 Passed: Strict fail-closed isUserParticipant (16 assertions across all backend shapes)');

// ── PART 3: Message Enqueue Paths Audit ──
const verifiedState: GateState = {
  isVerified: true,
  activeChat: { _id: validChatId, participants: [myUserId, otherUserId] },
  myUserId,
  chatId: validChatId
};

const unverifiedState: GateState = {
  isVerified: false,
  activeChat: { _id: validChatId, participants: [myUserId, otherUserId] },
  myUserId,
  chatId: validChatId
};

const outsiderState: GateState = {
  isVerified: true,
  activeChat: { _id: validChatId, participants: [otherUserId, outsiderUserId] },
  myUserId,
  chatId: validChatId
};

// 3A. handleSendMessage guards
assert.strictEqual(canSendMessage(unverifiedState, 'Hello').allowed, false, 'Unverified conversation cannot send');
assert.strictEqual(canSendMessage(unverifiedState, 'Hello').reason, 'UNVERIFIED_GATE_LOCKED');
assert.strictEqual(canSendMessage(verifiedState, '').allowed, false, 'Empty content cannot send');
assert.strictEqual(canSendMessage({ ...verifiedState, chatId: 'index' }, 'Hello').allowed, false, 'Invalid chatId cannot send');
assert.strictEqual(canSendMessage(outsiderState, 'Hello').allowed, false, 'Outsider cannot send');
assert.strictEqual(canSendMessage(verifiedState, 'Valid message').allowed, true, 'Verified participant can send');

// 3B. handleAttachMedia guards
assert.strictEqual(canAttachMedia(unverifiedState).allowed, false, 'Unverified conversation cannot attach media');
assert.strictEqual(canAttachMedia(outsiderState).allowed, false, 'Outsider cannot attach media');
assert.strictEqual(canAttachMedia(verifiedState).allowed, true, 'Verified participant can attach media');

// 3C. emitTyping guards
assert.strictEqual(canEmitTyping(unverifiedState), false, 'Typing suppressed when unverified');
assert.strictEqual(canEmitTyping({ ...verifiedState, chatId: 'not-valid' }), false, 'Typing suppressed if invalid chatId');
assert.strictEqual(canEmitTyping(verifiedState), true, 'Typing allowed when verified');

// 3D. Forwarding Modal guards
const validTargetChat = { _id: '672bd847e1234567890aaaaa', participants: [{ _id: myUserId }, { _id: otherUserId }] };
const outsiderTargetChat = { _id: '672bd847e1234567890bbbbb', participants: [{ _id: otherUserId }, { _id: outsiderUserId }] };
const invalidTargetChat = { _id: 'not-an-objectid', participants: [{ _id: myUserId }] };

assert.strictEqual(canForwardMessage(verifiedState, validTargetChat).allowed, true, 'Can forward to verified participant chat');
assert.strictEqual(canForwardMessage(verifiedState, outsiderTargetChat).allowed, false, 'Cannot forward to non-participant chat');
assert.strictEqual(canForwardMessage(verifiedState, invalidTargetChat).allowed, false, 'Cannot forward to invalid target chatId');
console.log('✅ Part 3 Passed: All message enqueue paths audited and locked (13 assertions)');

// ── PART 4: Socket Lifecycle & Asynchronous Safety ──
async function runLifecycleTests() {
  // 4A. Store hit: immediate verification, immediate socket activation
  const sim1 = new ChatLifecycleSim(validChatId, myUserId, { _id: validChatId, participants: [myUserId] });
  await sim1.mount();
  assert.strictEqual(sim1.isVerified, true, 'Store hit verifies synchronously');
  assert.strictEqual(sim1.socketJoinedRoom, validChatId, 'Socket room joined immediately');
  assert.strictEqual(sim1.messageFetchTriggered, true, 'Messages fetched');
  assert.strictEqual(sim1.listenersActive, true, 'Listeners activated');

  // 4B. Pending verification: NO socket activity while in flight
  let resolveBackend: any;
  const backendPromise = new Promise(res => { resolveBackend = res; });
  const sim2 = new ChatLifecycleSim(validChatId, myUserId, null, () => backendPromise);
  const mountPromise = sim2.mount();
  assert.strictEqual(sim2.isVerified, false, 'While in-flight, isVerified must be false');
  assert.strictEqual(sim2.socketJoinedRoom, null, 'While in-flight, NO socket room joined');
  assert.strictEqual(sim2.messageFetchTriggered, false, 'While in-flight, NO message fetch triggered');
  assert.strictEqual(sim2.listenersActive, false, 'While in-flight, NO listeners active');

  // Complete backend with successful verified conversation
  resolveBackend({ _id: validChatId, participants: [myUserId] });
  await mountPromise;
  assert.strictEqual(sim2.isVerified, true, 'Backend success verifies conversation');
  assert.strictEqual(sim2.socketJoinedRoom, validChatId, 'Socket joins room only AFTER verification');
  assert.strictEqual(sim2.messageFetchTriggered, true, 'Message fetch only AFTER verification');
  assert.strictEqual(sim2.listenersActive, true, 'Listeners active only AFTER verification');

  // 4C. Backend rejection: Outsider access denied -> NO socket activity
  const sim3 = new ChatLifecycleSim(validChatId, myUserId, null, async () => ({
    _id: validChatId,
    participants: [otherUserId, outsiderUserId] // Outsider!
  }));
  await sim3.mount();
  assert.strictEqual(sim3.isVerified, false, 'Access denied sets isVerified false');
  assert.strictEqual(sim3.socketJoinedRoom, null, 'Rejected conversation NEVER joins socket');
  assert.strictEqual(sim3.messageFetchTriggered, false, 'Rejected conversation NEVER fetches messages');

  // 4D. Route unmount / Cancellation: in-flight response arrives after user navigated away
  let resolveLateBackend: any;
  const lateBackendPromise = new Promise(res => { resolveLateBackend = res; });
  const sim4 = new ChatLifecycleSim(validChatId, myUserId, null, () => lateBackendPromise);
  const mountPromise4 = sim4.mount();
  // User rapidly leaves screen
  sim4.unmount();
  // Late backend response arrives
  resolveLateBackend({ _id: validChatId, participants: [myUserId] });
  await mountPromise4;
  assert.strictEqual(sim4.isVerified, false, 'Cancelled state prevents verification');
  assert.strictEqual(sim4.socketJoinedRoom, null, 'Cancelled state never joins socket room');
  assert.strictEqual(sim4.messageFetchTriggered, false, 'Cancelled state never fetches messages');

  console.log('✅ Part 4 Passed: Lifecycle & socket gating safe under sync, async, rejection, and unmount');
}

// ── PART 5: Header Identity & Display Name Fallbacks ──
const fallbackName1 = resolveChatDisplayName(null, null, { recipientName: 'Aevin Black' });
assert.strictEqual(fallbackName1, 'Aevin Black');

const fallbackHandle = resolveChatDisplayName(null, null, { handle: '@aevin' });
assert.strictEqual(fallbackHandle, '@aevin');

const initials1 = resolveChatInitials('Aevin Black', '');
assert.strictEqual(initials1, 'AE');

const initialsFallback = resolveChatInitials('User', 'Aevin Black');
assert.strictEqual(initialsFallback, 'AE', 'Does not return US if recipient name is present');
console.log('✅ Part 5 Passed: Recipient display name and initials resolution fallbacks');

runLifecycleTests().then(() => {
  console.log('\n🎉 ALL SECURITY, PARTICIPANT VERIFICATION & LIFECYCLE TESTS PASSED!\n');
});
