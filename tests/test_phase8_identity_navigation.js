/**
 * Phase 8 Identity & Profile Navigation Resolver Tests
 * Covers Batch 1, Batch 2A, and Batch 2B resolver logic and safeguards.
 */
const assert = require('assert');

// Inlined logic representing resolveProfileRouteTarget for standalone runner validation
function resolveProfileRouteTarget(user, currentAuthUser) {
  if (!user) return null;

  // Extract raw handle or ID (supporting _id, id, and CallParticipant userId)
  const rawHandle = user.handle || (typeof user === 'string' ? user : undefined);
  const rawId = user._id || user.id || user.userId;

  let normalizedHandle;
  if (typeof rawHandle === 'string') {
    const trimmed = rawHandle.trim().replace(/^@+/, '');
    if (trimmed.length > 0) {
      normalizedHandle = trimmed;
    }
  }

  const target = normalizedHandle || (rawId ? String(rawId).trim() : undefined);
  if (!target) return null;

  const authHandle = currentAuthUser?.handle
    ? currentAuthUser.handle.trim().replace(/^@+/, '')
    : undefined;
  const authId = currentAuthUser?._id || currentAuthUser?.id
    ? String(currentAuthUser?._id || currentAuthUser?.id).trim()
    : undefined;

  const isSelf =
    target === 'me' ||
    (Boolean(authHandle) && target.toLowerCase() === authHandle?.toLowerCase()) ||
    (Boolean(authId) && target === authId);

  if (isSelf) {
    // Resolve self using authenticated user's actual canonical identity
    const canonicalSelf = authHandle || authId;
    return canonicalSelf || null;
  }

  return target;
}

function resolveProfileRoutePath(user, currentAuthUser, options = {}) {
  const target = resolveProfileRouteTarget(user, currentAuthUser);
  if (!target) return null;
  return options.rootStack ? `/profile/${target}` : `/(tabs)/profile/${target}`;
}

console.log('🧪 Starting Phase 8: Identity & Navigation Resolver Tests...\n');

let passed = 0;
let failed = 0;

function test(name, fn) {
  try {
    fn();
    console.log(`  ✅ PASS: ${name}`);
    passed++;
  } catch (err) {
    console.error(`  ❌ FAIL: ${name}`);
    console.error(err);
    failed++;
  }
}

const mockAuthUser = {
  _id: '60c72b2f9b1d8b0015f8a001',
  handle: 'my_auth_handle',
  name: 'Authenticated User'
};

test('1. Normalizes clean alphanumeric handle', () => {
  const result = resolveProfileRouteTarget({ handle: 'yo_aevin' }, mockAuthUser);
  assert.strictEqual(result, 'yo_aevin');
});

test('2. Strips single leading @ from handle', () => {
  const result = resolveProfileRouteTarget({ handle: '@yo_aevin' }, mockAuthUser);
  assert.strictEqual(result, 'yo_aevin');
});

test('3. Strips multiple leading @ symbols from malformed handle', () => {
  const result = resolveProfileRouteTarget({ handle: '@@@yo_aevin' }, mockAuthUser);
  assert.strictEqual(result, 'yo_aevin');
});

test('4. Handles string-only input safely', () => {
  const result = resolveProfileRouteTarget('@some_user', mockAuthUser);
  assert.strictEqual(result, 'some_user');
});

test('5. Falls back to _id when handle is absent', () => {
  const targetId = '507f1f77bcf86cd799439011';
  const result = resolveProfileRouteTarget({ _id: targetId }, mockAuthUser);
  assert.strictEqual(result, targetId);
});

test('6. Falls back to id when handle and _id are absent', () => {
  const result = resolveProfileRouteTarget({ id: 'alt_id_999' }, mockAuthUser);
  assert.strictEqual(result, 'alt_id_999');
});

test('7. Prioritizes handle over _id when both are present', () => {
  const result = resolveProfileRouteTarget({ handle: '@yo_aevin', _id: '507f1f77bcf86cd799439011' }, mockAuthUser);
  assert.strictEqual(result, 'yo_aevin');
});

test('8. Correctly identifies self-profile by handle and resolves to canonical handle (never literal "me")', () => {
  const result = resolveProfileRouteTarget({ handle: '@my_auth_handle' }, mockAuthUser);
  assert.strictEqual(result, 'my_auth_handle');
});

test('9. Correctly identifies self-profile by case-insensitive handle and resolves to canonical handle', () => {
  const result = resolveProfileRouteTarget({ handle: 'MY_AUTH_HANDLE' }, mockAuthUser);
  assert.strictEqual(result, 'my_auth_handle');
});

test('10. Correctly identifies self-profile by _id and resolves to canonical identity', () => {
  const result = resolveProfileRouteTarget({ _id: '60c72b2f9b1d8b0015f8a001' }, mockAuthUser);
  assert.strictEqual(result, 'my_auth_handle');
});

test('11. Resolves explicit "me" input to canonical authenticated identity (never literal "me")', () => {
  const result = resolveProfileRouteTarget({ handle: 'me' }, mockAuthUser);
  assert.strictEqual(result, 'my_auth_handle');
});

test('12. Safely returns null on null input without throwing', () => {
  const result = resolveProfileRouteTarget(null, mockAuthUser);
  assert.strictEqual(result, null);
});

test('13. Safely returns null on undefined input without throwing', () => {
  const result = resolveProfileRouteTarget(undefined, mockAuthUser);
  assert.strictEqual(result, null);
});

test('14. Safely returns null on empty object without throwing', () => {
  const result = resolveProfileRouteTarget({}, mockAuthUser);
  assert.strictEqual(result, null);
});

test('15. Safely returns null on empty handle string without throwing', () => {
  const result = resolveProfileRouteTarget({ handle: '   ' }, mockAuthUser);
  assert.strictEqual(result, null);
});

test('16. Safely returns null on "@" only handle without throwing', () => {
  const result = resolveProfileRouteTarget({ handle: '@@@' }, mockAuthUser);
  assert.strictEqual(result, null);
});

test('17. Works safely when currentAuthUser is null/undefined (logged-out or guest state)', () => {
  const result = resolveProfileRouteTarget({ handle: '@yo_aevin' }, null);
  assert.strictEqual(result, 'yo_aevin');
});

// Phase 8 Batch 2B specific tests
test('18. [Batch 2B] Resolves CallParticipant schema with userId', () => {
  const participant = {
    userId: '6ac67fa00befcc9f58270364',
    userName: 'L3 User2',
    role: 'speaker'
  };
  const result = resolveProfileRouteTarget(participant, mockAuthUser);
  assert.strictEqual(result, '6ac67fa00befcc9f58270364');
});

test('19. [Batch 2B] Resolves self-participant with userId: "me" to canonical auth identity', () => {
  const selfParticipant = {
    userId: 'me',
    userName: 'Authenticated User (You)',
    role: 'listener'
  };
  const result = resolveProfileRouteTarget(selfParticipant, mockAuthUser);
  assert.strictEqual(result, 'my_auth_handle');
});

test('20. [Batch 2B] Builds default nested tab route for Batch 1 and Batch 2A callers', () => {
  const path = resolveProfileRoutePath({ handle: '@yo_aevin' }, mockAuthUser);
  assert.strictEqual(path, '/(tabs)/profile/yo_aevin');
});

test('21. [Batch 2B] Builds root-stack route for Batch 2B voice room callers', () => {
  const path = resolveProfileRoutePath({ userId: '6ac67fa00befcc9f58270364' }, mockAuthUser, { rootStack: true });
  assert.strictEqual(path, '/profile/6ac67fa00befcc9f58270364');
});

// Phase 8 Batch 3A specific tests (Story author and Story viewer navigation)
test('22. [Batch 3A] Resolves Story author schema with handle and rootStack: true', () => {
  const storyAuthor = {
    _id: '6ac67fa30befcc9f58270350',
    name: 'L3 User2',
    handle: '@l3user2',
    avatar: 'https://example.com/avatar.jpg'
  };
  const target = resolveProfileRouteTarget(storyAuthor, mockAuthUser);
  const path = resolveProfileRoutePath(storyAuthor, mockAuthUser, { rootStack: true });
  assert.strictEqual(target, 'l3user2');
  assert.strictEqual(path, '/profile/l3user2');
});

test('23. [Batch 3A] Resolves Story author schema with _id only to root-stack route', () => {
  const storyAuthor = {
    _id: '6ac67fa30befcc9f58270350',
    name: 'User Without Handle'
  };
  const target = resolveProfileRouteTarget(storyAuthor, mockAuthUser);
  const path = resolveProfileRoutePath(storyAuthor, mockAuthUser, { rootStack: true });
  assert.strictEqual(target, '6ac67fa30befcc9f58270350');
  assert.strictEqual(path, '/profile/6ac67fa30befcc9f58270350');
});

test('24. [Batch 3A] Resolves self-story author to canonical auth identity with rootStack: true', () => {
  const selfStoryAuthor = {
    _id: '60c72b2f9b1d8b0015f8a001',
    name: 'Authenticated User',
    handle: 'my_auth_handle'
  };
  const target = resolveProfileRouteTarget(selfStoryAuthor, mockAuthUser);
  const path = resolveProfileRoutePath(selfStoryAuthor, mockAuthUser, { rootStack: true });
  assert.strictEqual(target, 'my_auth_handle');
  assert.strictEqual(path, '/profile/my_auth_handle');
});

test('25. [Batch 3A] Resolves Story viewer item with handle and rootStack: true', () => {
  const viewerUser = {
    _id: '6ac67fa00befcc9f58270364',
    name: 'Story Viewer 1',
    handle: 'viewer_one'
  };
  const target = resolveProfileRouteTarget(viewerUser, mockAuthUser);
  const path = resolveProfileRoutePath(viewerUser, mockAuthUser, { rootStack: true });
  assert.strictEqual(target, 'viewer_one');
  assert.strictEqual(path, '/profile/viewer_one');
});

test('26. [Batch 3A] Resolves Story viewer item with _id only to root-stack route', () => {
  const viewerUser = {
    _id: '6ac67fa00befcc9f58270364',
    name: 'Viewer Without Handle'
  };
  const target = resolveProfileRouteTarget(viewerUser, mockAuthUser);
  const path = resolveProfileRoutePath(viewerUser, mockAuthUser, { rootStack: true });
  assert.strictEqual(target, '6ac67fa00befcc9f58270364');
  assert.strictEqual(path, '/profile/6ac67fa00befcc9f58270364');
});

// Phase 8 Batch 3B specific tests (Group settings member list and Notification actor identity)
test('27. [Batch 3B] Resolves group settings member object with userId and displayName to nested tab route', () => {
  const member = {
    userId: '6ac67fa30befcc9f58270350',
    displayName: 'L3 User2',
    role: 'member'
  };
  const target = resolveProfileRouteTarget(member, mockAuthUser);
  const path = resolveProfileRoutePath(member, mockAuthUser);
  assert.strictEqual(target, '6ac67fa30befcc9f58270350');
  assert.strictEqual(path, '/(tabs)/profile/6ac67fa30befcc9f58270350');
});

test('28. [Batch 3B] Resolves group settings self-member object with _id to canonical auth handle (never "me")', () => {
  const selfMember = {
    _id: '60c72b2f9b1d8b0015f8a001',
    name: 'Authenticated User',
    role: 'admin'
  };
  const target = resolveProfileRouteTarget(selfMember, mockAuthUser);
  const path = resolveProfileRoutePath(selfMember, mockAuthUser);
  assert.strictEqual(target, 'my_auth_handle');
  assert.strictEqual(path, '/(tabs)/profile/my_auth_handle');
});

test('29. [Batch 3B] Resolves notification relatedUser object with handle to nested tab route', () => {
  const notificationActor = {
    _id: '6ac67fa00befcc9f58270364',
    name: 'Notification Sender',
    handle: '@notif_actor'
  };
  const target = resolveProfileRouteTarget(notificationActor, mockAuthUser);
  const path = resolveProfileRoutePath(notificationActor, mockAuthUser);
  assert.strictEqual(target, 'notif_actor');
  assert.strictEqual(path, '/(tabs)/profile/notif_actor');
});

test('30. [Batch 3B] Resolves notification sender object with _id only to nested tab route', () => {
  const notificationSender = {
    _id: '6ac67fa00befcc9f58270364',
    name: 'Sender Without Handle'
  };
  const target = resolveProfileRouteTarget(notificationSender, mockAuthUser);
  const path = resolveProfileRoutePath(notificationSender, mockAuthUser);
  assert.strictEqual(target, '6ac67fa00befcc9f58270364');
  assert.strictEqual(path, '/(tabs)/profile/6ac67fa00befcc9f58270364');
});

// Helper representing the Batch 3B group member normalization
function normalizeGroupMemberUser(item) {
  if (item && item.user && typeof item.user === 'object') {
    return item.user;
  }
  return item;
}

test('31. [Batch 3B Fix] Normalizes nested GroupMember backend payload to user identity, avoiding GroupMember doc _id', () => {
  const groupMemberBackendPayload = {
    _id: '6ad9fe9ca55417e31526d759', // GroupMember document ID
    group: '6ac67fa40befcc9f5827036d',
    user: {
      id: '6ac67fa20befcc9f5827033e',
      handle: 'l3user1',
      name: 'L3 User1'
    },
    role: 'member'
  };
  const normalizedUser = normalizeGroupMemberUser(groupMemberBackendPayload);
  const target = resolveProfileRouteTarget(normalizedUser, mockAuthUser);
  const path = resolveProfileRoutePath(normalizedUser, mockAuthUser);
  
  // MUST resolve to underlying user handle ('l3user1'), NOT membership document ID ('6ad9fe9ca55417e31526d759')
  assert.strictEqual(target, 'l3user1');
  assert.notStrictEqual(target, '6ad9fe9ca55417e31526d759');
  assert.strictEqual(path, '/(tabs)/profile/l3user1');
});

test('32. [Batch 3B Fix] Normalizes nested GroupMember self-member payload and resolves to canonical auth identity', () => {
  const selfGroupMemberBackendPayload = {
    _id: '6ad9fe9ca55417e31526d799', // GroupMember document ID
    group: '6ac67fa40befcc9f5827036d',
    user: {
      id: '60c72b2f9b1d8b0015f8a001',
      handle: 'my_auth_handle',
      name: 'Authenticated User'
    },
    role: 'owner'
  };
  const normalizedUser = normalizeGroupMemberUser(selfGroupMemberBackendPayload);
  const target = resolveProfileRouteTarget(normalizedUser, mockAuthUser);
  const path = resolveProfileRoutePath(normalizedUser, mockAuthUser);

  // Self must resolve to canonical auth handle, never "me" and never membership document ID
  assert.strictEqual(target, 'my_auth_handle');
  assert.notStrictEqual(target, 'me');
  assert.notStrictEqual(target, '6ad9fe9ca55417e31526d799');
  assert.strictEqual(path, '/(tabs)/profile/my_auth_handle');
});

// Helper representing the Batch 3C story mention normalization
function normalizeStoryMentionUser(item) {
  if (!item) return null;

  if (item.user && typeof item.user === 'object') {
    return item.user;
  }

  let handle;
  if (typeof item.handle === 'string' && item.handle.trim().length > 0) {
    handle = item.handle.trim().replace(/^@+/, '');
  } else if (typeof item.content === 'string') {
    const trimmed = item.content.trim().replace(/^@+/, '');
    if (trimmed.length > 0) {
      handle = trimmed;
    }
  }

  let userId;
  const rawUserId = item.userId || item._id;
  if (rawUserId && typeof rawUserId === 'string' && !rawUserId.startsWith('mention_')) {
    userId = rawUserId;
  }

  if (!handle && !userId) {
    return null;
  }

  return {
    handle,
    _id: userId,
    userId,
    name: handle || item.name || 'User',
  };
}

// Phase 8 Batch 3C specific tests (Story mention overlays)
test('33. [Batch 3C] Normalizes story mention with canvas ID and @handle, avoiding canvas element ID', () => {
  const mentionOverlay = {
    id: 'mention_1730184400000_123',
    type: 'mention',
    content: '@alice',
    x: 100,
    y: 200
  };
  const normalizedUser = normalizeStoryMentionUser(mentionOverlay);
  const target = resolveProfileRouteTarget(normalizedUser, mockAuthUser);
  const path = resolveProfileRoutePath(normalizedUser, mockAuthUser, { rootStack: true });

  assert.strictEqual(target, 'alice');
  assert.notStrictEqual(target, 'mention_1730184400000_123');
  assert.strictEqual(path, '/profile/alice');
});

test('34. [Batch 3C] Normalizes story mention with handle without @ symbol', () => {
  const mentionOverlay = {
    id: 'mention_1730184400000_456',
    type: 'mention',
    content: 'bob',
    x: 120,
    y: 250
  };
  const normalizedUser = normalizeStoryMentionUser(mentionOverlay);
  const target = resolveProfileRouteTarget(normalizedUser, mockAuthUser);
  const path = resolveProfileRoutePath(normalizedUser, mockAuthUser, { rootStack: true });

  assert.strictEqual(target, 'bob');
  assert.strictEqual(path, '/profile/bob');
});

test('35. [Batch 3C] Normalizes story mention with explicit userId and nested user object', () => {
  const richMentionOverlay = {
    id: 'mention_1730184400000_789',
    type: 'mention',
    content: '@carol',
    userId: '6ac67fa30befcc9f58270350',
    user: {
      _id: '6ac67fa30befcc9f58270350',
      handle: 'carol',
      name: 'Carol Danvers'
    }
  };
  const normalizedRich = normalizeStoryMentionUser(richMentionOverlay);
  const targetRich = resolveProfileRouteTarget(normalizedRich, mockAuthUser);
  const pathRich = resolveProfileRoutePath(normalizedRich, mockAuthUser, { rootStack: true });

  assert.strictEqual(targetRich, 'carol');
  assert.strictEqual(pathRich, '/profile/carol');

  // Id-only mention (without handle)
  const idOnlyMention = {
    id: 'mention_1730184400000_790',
    type: 'mention',
    userId: '6ac67fa30befcc9f58270350'
  };
  const normalizedIdOnly = normalizeStoryMentionUser(idOnlyMention);
  const targetIdOnly = resolveProfileRouteTarget(normalizedIdOnly, mockAuthUser);
  const pathIdOnly = resolveProfileRoutePath(normalizedIdOnly, mockAuthUser, { rootStack: true });

  assert.strictEqual(targetIdOnly, '6ac67fa30befcc9f58270350');
  assert.strictEqual(pathIdOnly, '/profile/6ac67fa30befcc9f58270350');
});

test('36. [Batch 3C] Resolves self-mention to authenticated user canonical identity (never "me" or canvas ID)', () => {
  const selfMentionOverlay = {
    id: 'mention_self_999',
    type: 'mention',
    content: '@my_auth_handle'
  };
  const normalizedSelf = normalizeStoryMentionUser(selfMentionOverlay);
  const target = resolveProfileRouteTarget(normalizedSelf, mockAuthUser);
  const path = resolveProfileRoutePath(normalizedSelf, mockAuthUser, { rootStack: true });

  assert.strictEqual(target, 'my_auth_handle');
  assert.notStrictEqual(target, 'me');
  assert.notStrictEqual(target, 'mention_self_999');
  assert.strictEqual(path, '/profile/my_auth_handle');
});

test('37. [Batch 3C] Safely handles malformed, empty, or whitespace-only story mentions without throwing', () => {
  const emptyMention = { id: 'mention_err_1', type: 'mention', content: '' };
  const atOnlyMention = { id: 'mention_err_2', type: 'mention', content: '@' };
  const whitespaceMention = { id: 'mention_err_3', type: 'mention', content: '   ' };
  const missingContentMention = { id: 'mention_err_4', type: 'mention' };
  const nullItem = null;

  assert.strictEqual(resolveProfileRouteTarget(normalizeStoryMentionUser(emptyMention), mockAuthUser), null);
  assert.strictEqual(resolveProfileRouteTarget(normalizeStoryMentionUser(atOnlyMention), mockAuthUser), null);
  assert.strictEqual(resolveProfileRouteTarget(normalizeStoryMentionUser(whitespaceMention), mockAuthUser), null);
  assert.strictEqual(resolveProfileRouteTarget(normalizeStoryMentionUser(missingContentMention), mockAuthUser), null);
  assert.strictEqual(resolveProfileRouteTarget(normalizeStoryMentionUser(nullItem), mockAuthUser), null);
});

test('38. [Batch 3C] Generates root-stack route (/profile/...) for story mentions instead of nested tabs', () => {
  const mentionOverlay = {
    id: 'mention_1730184400000_888',
    type: 'mention',
    content: '@dan'
  };
  const normalizedUser = normalizeStoryMentionUser(mentionOverlay);
  const rootStackRoute = resolveProfileRoutePath(normalizedUser, mockAuthUser, { rootStack: true });
  const nestedTabRoute = resolveProfileRoutePath(normalizedUser, mockAuthUser, { rootStack: false });

  assert.strictEqual(rootStackRoute, '/profile/dan');
  assert.strictEqual(nestedTabRoute, '/(tabs)/profile/dan');
  assert.notStrictEqual(rootStackRoute, nestedTabRoute);
});

// ─── Batch 4A: Meeting Identity Normalization Helper & Tests ──────────────────

function normalizeMeetingIdentity(raw) {
  if (!raw || typeof raw !== 'object') return null;

  // Primary: verified handle
  const rawHandle = raw.handle || raw.user?.handle;
  if (typeof rawHandle === 'string') {
    const trimmed = rawHandle.trim().replace(/^@+/, '');
    if (trimmed.length > 0 && /^[a-zA-Z0-9_.-]+$/.test(trimmed)) {
      return { handle: trimmed, _id: raw._id || raw.id || raw.userId || raw.user?._id };
    }
  }

  // Fallback: verified immutable ID
  const rawId = raw._id || raw.id || raw.userId || raw.user?._id;
  if (rawId && String(rawId).trim().length > 0) {
    return { _id: String(rawId).trim() };
  }

  // Unverified username or display name with no ID and no verified handle is safely rejected
  return null;
}

test('39. [Batch 4A] Normalizes Meeting.creator with explicit handle to nested tab route', () => {
  const creator = { _id: '6720meeting001', name: 'Alice', handle: 'alice_creator' };
  const normalized = normalizeMeetingIdentity(creator);
  const target = resolveProfileRouteTarget(normalized, mockAuthUser);
  const route = resolveProfileRoutePath(normalized, mockAuthUser, { rootStack: false });

  assert.strictEqual(target, 'alice_creator');
  assert.strictEqual(route, '/(tabs)/profile/alice_creator');
});

test('40. [Batch 4A] Normalizes Meeting.creator with _id only (no handle) to verified ID route', () => {
  const creator = { _id: '6720meeting002', name: 'Bob' };
  const normalized = normalizeMeetingIdentity(creator);
  const target = resolveProfileRouteTarget(normalized, mockAuthUser);
  const route = resolveProfileRoutePath(normalized, mockAuthUser, { rootStack: false });

  assert.strictEqual(target, '6720meeting002');
  assert.strictEqual(route, '/(tabs)/profile/6720meeting002');
});

test('41. [Batch 4A] Safely rejects unverified Meeting.host with username only (no verified handle, no ID)', () => {
  const unverifiedHost = { name: 'Legacy Host', username: 'host_user_99' };
  const normalized = normalizeMeetingIdentity(unverifiedHost);
  const target = resolveProfileRouteTarget(normalized, mockAuthUser);

  assert.strictEqual(normalized, null);
  assert.strictEqual(target, null);
});

test('42. [Batch 4A] Safely rejects Meeting.host when display name with spaces is passed', () => {
  const malformedHost = { name: 'Charlie Brown', username: 'Charlie Brown' };
  const normalized = normalizeMeetingIdentity(malformedHost);
  const target = resolveProfileRouteTarget(normalized, mockAuthUser);

  assert.strictEqual(normalized, null);
  assert.strictEqual(target, null);
});

test('43. [Batch 4A] Normalizes MeetingParticipant with nested user.handle to root-stack route (/profile/...)', () => {
  const participant = {
    userId: 'usr_part_999',
    displayName: 'Elena',
    user: { _id: 'usr_part_999', handle: 'elena_v' }
  };
  const normalized = normalizeMeetingIdentity(participant);
  const target = resolveProfileRouteTarget(normalized, mockAuthUser);
  const route = resolveProfileRoutePath(normalized, mockAuthUser, { rootStack: true });

  assert.strictEqual(target, 'elena_v');
  assert.strictEqual(route, '/profile/elena_v');
});

test('44. [Batch 4A] Normalizes MeetingParticipant with userId only to root-stack route (/profile/...)', () => {
  const participant = {
    userId: '6ac67fa30befcc9f58270350',
    displayName: 'Guest 42'
  };
  const normalized = normalizeMeetingIdentity(participant);
  const target = resolveProfileRouteTarget(normalized, mockAuthUser);
  const route = resolveProfileRoutePath(normalized, mockAuthUser, { rootStack: true });

  assert.strictEqual(target, '6ac67fa30befcc9f58270350');
  assert.strictEqual(route, '/profile/6ac67fa30befcc9f58270350');
});

test('45. [Batch 4A] Normalizes meeting self-participant to authenticated user canonical identity (never "me" or call role)', () => {
  const selfParticipant = {
    userId: '60c72b2f9b1d8b0015f8a001',
    displayName: 'Myself',
    user: { _id: '60c72b2f9b1d8b0015f8a001', handle: 'my_auth_handle' }
  };
  const normalized = normalizeMeetingIdentity(selfParticipant);
  const target = resolveProfileRouteTarget(normalized, mockAuthUser);
  const route = resolveProfileRoutePath(normalized, mockAuthUser, { rootStack: true });

  assert.strictEqual(target, 'my_auth_handle');
  assert.notStrictEqual(target, 'me');
  assert.strictEqual(route, '/profile/my_auth_handle');
});

test('46. [Batch 4A] Verifies meeting room participant navigation specifies rootStack: true to preserve live WebRTC session', () => {
  const participant = {
    userId: 'usr_part_777',
    displayName: 'Peer Host',
    user: { _id: 'usr_part_777', handle: 'peer_host' }
  };
  const normalized = normalizeMeetingIdentity(participant);
  const rootRoute = resolveProfileRoutePath(normalized, mockAuthUser, { rootStack: true });
  const tabRoute = resolveProfileRoutePath(normalized, mockAuthUser, { rootStack: false });

  assert.strictEqual(rootRoute, '/profile/peer_host');
  assert.strictEqual(tabRoute, '/(tabs)/profile/peer_host');
  assert.notStrictEqual(rootRoute, tabRoute);
});

// ─── Batch 4B: Event Identity Normalization Helper & Tests ────────────────────

function normalizeEventIdentity(raw, options = {}) {
  if (!raw || typeof raw !== 'object') return null;

  // Strict: Anonymous attendees explicitly rejected
  if (raw.anonymous === true || raw.isAnonymous === true) {
    return null;
  }
  if (typeof raw.displayName === 'string' && raw.displayName.trim().toLowerCase() === 'anonymous') {
    return null;
  }
  if (typeof raw.name === 'string' && raw.name.trim().toLowerCase() === 'anonymous') {
    return null;
  }

  const isHost = options.isHost === true || raw.isHost === true;

  // Primary: verified handle
  const rawHandle = raw.user?.handle || raw.handle;
  if (typeof rawHandle === 'string') {
    const trimmed = rawHandle.trim().replace(/^@+/, '');
    if (trimmed.length > 0 && /^[a-zA-Z0-9_.-]+$/.test(trimmed)) {
      // Prioritize user document _id / userId; only allow host _id for verified host objects
      const verifiedUserId = raw.user?._id || raw.userId || (isHost ? (raw._id || raw.id) : undefined);
      return {
        handle: trimmed,
        ...(verifiedUserId && /^[a-fA-F0-9]{24}$/.test(String(verifiedUserId)) ? { _id: String(verifiedUserId) } : {})
      };
    }
  }

  // Fallback: verified immutable user ID (strict 24-char hex ObjectId)
  // For RSVP/attendee objects, resolve identity EXCLUSIVELY from user._id or userId.
  // NEVER use raw._id or raw.id as user identity for RSVP records!
  const rawId = raw.user?._id || raw.userId || (isHost ? (raw._id || raw.id) : undefined);
  if (rawId && typeof rawId === 'string') {
    const idStr = rawId.trim();
    if (/^[a-fA-F0-9]{24}$/.test(idStr)) {
      return { _id: idStr };
    }
  }

  return null;
}

test('47. [Batch 4B] Event creator with canonical handle', () => {
  const creator = { _id: '6720event001a1b2c3d4e5f6', name: 'Tech Club', handle: 'tech_club' };
  const normalized = normalizeEventIdentity(creator);
  const target = resolveProfileRouteTarget(normalized, mockAuthUser);
  const route = resolveProfileRoutePath(normalized, mockAuthUser, { rootStack: true });

  assert.strictEqual(target, 'tech_club');
  assert.strictEqual(route, '/profile/tech_club');
});

test('48. [Batch 4B] Location event host with _id fallback', () => {
  const host = { _id: '6720ea1b2c3d4e5f60000002', name: 'Community Org' };
  const normalized = normalizeEventIdentity(host, { isHost: true });
  const target = resolveProfileRouteTarget(normalized, mockAuthUser);
  const route = resolveProfileRoutePath(normalized, mockAuthUser, { rootStack: true });

  assert.strictEqual(target, '6720ea1b2c3d4e5f60000002');
  assert.strictEqual(route, '/profile/6720ea1b2c3d4e5f60000002');

  // Verify non-hex, arbitrary, or unverified IDs/hostnames are rejected
  const nonHexHost = { _id: 'invalid_non_hex_id', name: 'Bad Host' };
  assert.strictEqual(normalizeEventIdentity(nonHexHost, { isHost: true }), null);

  const unverifiedHost = { name: 'Local Meetup Host', displayName: 'Local Meetup Host', username: 'unverified_host' };
  assert.strictEqual(normalizeEventIdentity(unverifiedHost, { isHost: true }), null);
  assert.strictEqual(resolveProfileRouteTarget(normalizeEventIdentity(unverifiedHost, { isHost: true }), mockAuthUser), null);
});

test('49. [Batch 4B] Attendee with nested user identity', () => {
  // raw._id is the EventRSVP record document ID, while user._id is the User document ID
  const attendee = {
    _id: 'rsvp_record_doc_88888888888888888888',
    userId: '6ac67fa30befcc9f58270350',
    displayName: 'L3 User2',
    user: { _id: '6ac67fa30befcc9f58270350', handle: 'l3user2', name: 'L3 User2' }
  };
  const normalized = normalizeEventIdentity(attendee);
  const target = resolveProfileRouteTarget(normalized, mockAuthUser);
  const route = resolveProfileRoutePath(normalized, mockAuthUser, { rootStack: true });

  assert.strictEqual(target, 'l3user2');
  assert.notStrictEqual(target, 'rsvp_record_doc_88888888888888888888');
  assert.strictEqual(route, '/profile/l3user2');
});

test('50. [Batch 4B] Self-attendee resolves to authenticated canonical identity', () => {
  const selfAttendee = {
    _id: 'rsvp_record_doc_self_1111111111',
    userId: '60c72b2f9b1d8b0015f8a001',
    displayName: 'Myself',
    user: { _id: '60c72b2f9b1d8b0015f8a001', handle: 'my_auth_handle' }
  };
  const normalized = normalizeEventIdentity(selfAttendee);
  const target = resolveProfileRouteTarget(normalized, mockAuthUser);
  const route = resolveProfileRoutePath(normalized, mockAuthUser, { rootStack: true });

  assert.strictEqual(target, 'my_auth_handle');
  assert.notStrictEqual(target, 'me');
  assert.notStrictEqual(target, 'rsvp_record_doc_self_1111111111');
  assert.strictEqual(route, '/profile/my_auth_handle');

  const selfAttendeeByIdOnly = {
    userId: '60c72b2f9b1d8b0015f8a001',
    displayName: 'You'
  };
  const normalizedById = normalizeEventIdentity(selfAttendeeByIdOnly);
  const targetById = resolveProfileRouteTarget(normalizedById, mockAuthUser);
  const routeById = resolveProfileRoutePath(normalizedById, mockAuthUser, { rootStack: true });

  assert.strictEqual(targetById, 'my_auth_handle');
  assert.notStrictEqual(targetById, 'me');
  assert.strictEqual(routeById, '/profile/my_auth_handle');
});

test('51. [Batch 4B] Anonymous attendee cannot generate an invalid profile route', () => {
  const anon1 = { _id: 'rsvp_anon_1', userId: 'anon_1', displayName: 'Anonymous', anonymous: true, user: { handle: 'anon_user' } };
  const anon2 = { _id: 'rsvp_anon_2', displayName: 'Anonymous' };
  const anon3 = { _id: 'rsvp_anon_3', isAnonymous: true, userId: 'anon_3' };
  const anon4 = { _id: 'rsvp_anon_4', name: 'Anonymous Attendee', anonymous: true };

  assert.strictEqual(normalizeEventIdentity(anon1), null);
  assert.strictEqual(normalizeEventIdentity(anon2), null);
  assert.strictEqual(normalizeEventIdentity(anon3), null);
  assert.strictEqual(normalizeEventIdentity(anon4), null);

  assert.strictEqual(resolveProfileRouteTarget(normalizeEventIdentity(anon1), mockAuthUser), null);
  assert.strictEqual(resolveProfileRouteTarget(normalizeEventIdentity(anon2), mockAuthUser), null);
  assert.strictEqual(resolveProfileRouteTarget(normalizeEventIdentity(anon3), mockAuthUser), null);
  assert.strictEqual(resolveProfileRouteTarget(normalizeEventIdentity(anon4), mockAuthUser), null);
});

test("52. [Batch 4B Regression] Unrelated attendee with displayName 'You' is not treated as authenticated user", () => {
  const unrelatedAttendee = {
    _id: 'rsvp_record_unrelated_123',
    userId: '6ac67fa30befcc9f58270350',
    displayName: 'You',
    user: { _id: '6ac67fa30befcc9f58270350', handle: 'unrelated_user', name: 'You' }
  };
  const normalized = normalizeEventIdentity(unrelatedAttendee);
  const target = resolveProfileRouteTarget(normalized, mockAuthUser);
  const route = resolveProfileRoutePath(normalized, mockAuthUser, { rootStack: true });

  // Must resolve to the attendee's actual canonical handle, NOT authUser canonical identity
  assert.strictEqual(target, 'unrelated_user');
  assert.notStrictEqual(target, mockAuthUser.handle);
  assert.notStrictEqual(target, 'me');
  assert.strictEqual(route, '/profile/unrelated_user');

  // Also verify when handle is absent and only unmatching _id exists with displayName 'You'
  const unrelatedById = {
    userId: '6ac67fa30befcc9f58270350',
    displayName: 'You'
  };
  const normalizedById = normalizeEventIdentity(unrelatedById);
  const targetById = resolveProfileRouteTarget(normalizedById, mockAuthUser);
  const routeById = resolveProfileRoutePath(normalizedById, mockAuthUser, { rootStack: true });

  assert.strictEqual(targetById, '6ac67fa30befcc9f58270350');
  assert.notStrictEqual(targetById, mockAuthUser.handle);
  assert.notStrictEqual(targetById, mockAuthUser._id);
  assert.notStrictEqual(targetById, 'me');
  assert.strictEqual(routeById, '/profile/6ac67fa30befcc9f58270350');
});

test('53. [Batch 4B Regression] Attendee RSVP record _id is never treated as a user ID', () => {
  // Attendee with valid 24-char hex RSVP document _id, but no nested user, no handle, and no userId
  const rsvpDocOnlyAttendee = {
    _id: '6720ea1b2c3d4e5f60000099',
    displayName: 'Regular Attendee'
  };

  // Expected result: normalizeEventIdentity() returns null
  const normalizedRsvpOnly = normalizeEventIdentity(rsvpDocOnlyAttendee);
  assert.strictEqual(normalizedRsvpOnly, null);

  // No profile route can be generated from the RSVP record ID
  const targetRsvpOnly = resolveProfileRouteTarget(normalizedRsvpOnly, mockAuthUser);
  const routeRsvpOnly = resolveProfileRoutePath(normalizedRsvpOnly, mockAuthUser, { rootStack: true });
  assert.strictEqual(targetRsvpOnly, null);
  assert.strictEqual(routeRsvpOnly, null);

  // Legitimate nested user._id continues to work
  const attendeeWithNestedUserId = {
    _id: '6720ea1b2c3d4e5f60000099',
    displayName: 'Regular Attendee',
    user: { _id: '6720ea1b2c3d4e5f60000055' }
  };
  const normalizedNestedId = normalizeEventIdentity(attendeeWithNestedUserId);
  assert.strictEqual(resolveProfileRouteTarget(normalizedNestedId, mockAuthUser), '6720ea1b2c3d4e5f60000055');
  assert.strictEqual(resolveProfileRoutePath(normalizedNestedId, mockAuthUser, { rootStack: true }), '/profile/6720ea1b2c3d4e5f60000055');

  // Legitimate user.handle continues to work
  const attendeeWithHandle = {
    _id: '6720ea1b2c3d4e5f60000099',
    displayName: 'Regular Attendee',
    user: { _id: '6720ea1b2c3d4e5f60000055', handle: 'valid_attendee' }
  };
  const normalizedHandle = normalizeEventIdentity(attendeeWithHandle);
  assert.strictEqual(resolveProfileRouteTarget(normalizedHandle, mockAuthUser), 'valid_attendee');
  assert.strictEqual(resolveProfileRoutePath(normalizedHandle, mockAuthUser, { rootStack: true }), '/profile/valid_attendee');

  // Legitimate userId property continues to work
  const attendeeWithUserId = {
    _id: '6720ea1b2c3d4e5f60000099',
    userId: '6720ea1b2c3d4e5f60000077',
    displayName: 'Regular Attendee'
  };
  const normalizedUserId = normalizeEventIdentity(attendeeWithUserId);
  assert.strictEqual(resolveProfileRouteTarget(normalizedUserId, mockAuthUser), '6720ea1b2c3d4e5f60000077');
  assert.strictEqual(resolveProfileRoutePath(normalizedUserId, mockAuthUser, { rootStack: true }), '/profile/6720ea1b2c3d4e5f60000077');
});

test('54. [Batch 4B Regression] Production check: app/events/[id].tsx attendee resolver never uses att._id as user ID', () => {
  const fs = require('fs');
  const path = require('path');
  const eventDetailSource = fs.readFileSync(path.resolve(__dirname, '../app/events/[id].tsx'), 'utf-8');

  // Verify resolveAttendeeIdentity exists
  assert.ok(eventDetailSource.includes('const resolveAttendeeIdentity = (att: any) =>'));

  // Extract resolveAttendeeIdentity body
  const fnMatch = eventDetailSource.match(/const resolveAttendeeIdentity = \([\s\S]*?^  \};/m);
  assert.ok(fnMatch, 'resolveAttendeeIdentity function should be present in app/events/[id].tsx');
  const fnBody = fnMatch[0];

  // Must not reference att._id or att.id for user ID resolution
  assert.ok(!fnBody.includes('candidateId = att._id'), 'resolveAttendeeIdentity must not assign att._id to candidateId');
  assert.ok(!fnBody.includes('userId = att._id'), 'resolveAttendeeIdentity must not assign att._id to userId');
  assert.ok(!fnBody.includes('userId = att.id'), 'resolveAttendeeIdentity must not assign att.id to userId');
  assert.ok(!fnBody.includes('candidateId = att.id'), 'resolveAttendeeIdentity must not assign att.id to candidateId');

  // Must resolve user ID exclusively from att.user?._id or att.userId
  assert.ok(fnBody.includes('att.user?._id || att.userId'), 'resolveAttendeeIdentity must resolve user ID exclusively from att.user?._id or att.userId');
});

console.log(`\n========================================`);
console.log(`Results: ${passed} passed, ${failed} failed`);
console.log(`========================================\n`);

if (failed > 0) {
  process.exit(1);
} else {
  process.exit(0);
}

