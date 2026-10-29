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

console.log(`\n========================================`);
console.log(`Results: ${passed} passed, ${failed} failed`);
console.log(`========================================\n`);

if (failed > 0) {
  process.exit(1);
} else {
  process.exit(0);
}
