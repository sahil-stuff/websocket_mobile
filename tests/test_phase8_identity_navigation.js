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

console.log(`\n========================================`);
console.log(`Results: ${passed} passed, ${failed} failed`);
console.log(`========================================\n`);

if (failed > 0) {
  process.exit(1);
} else {
  process.exit(0);
}
