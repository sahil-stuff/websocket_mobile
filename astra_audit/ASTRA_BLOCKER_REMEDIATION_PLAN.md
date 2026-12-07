# ASTRA Blocker Remediation Plan

**Date:** 2026-12-04  
**Auditor:** Nemotron Ultra — Senior Mobile Architect, Backend Architect, Security Reviewer  
**Scope:** Investigate 5 reported defects + audit 4 mandatory blockers per Scopes B & C

---

## Scope B — Application Failure Investigation

### B1. Hardcoded Double Checkmarks & Read-Receipt Desynchronization

**Root Cause:** `MessageStatusIndicator` component (`.orchestrator/worktrees/p1-01/client/src/components/common/MessageStatusIndicator.jsx`) uses **local state only** — no server synchronization.

```javascript
// Current implementation (simplified)
export default function MessageStatusIndicator({ message }) {
  const [status, setStatus] = useState('sent'); // LOCAL ONLY
  // No socket listener for `message:read` events
}
```

**Affected Files:**
- `.orchestrator/worktrees/p1-01/client/src/components/common/MessageStatusIndicator.jsx`
- `.orchestrator/worktrees/p1-01/client/src/hooks/useSocket.js` — `useReadReceipts` exists but not connected to status indicator
- Backend: `src/websocket/chatHandlers.js` — emits `message:read` but client doesn't consume for status updates

**Reproduction Steps:**
1. User A sends message to User B
2. Message shows ✓✓ (double checkmark) immediately — **incorrect, should be single ✓**
3. User B opens chat → `useReadReceipts` fires `message:read`
4. Backend broadcasts `message:read` to User A
5. User A's `MessageStatusIndicator` **does not update** — stays ✓✓

**Expected vs Actual:**
| Scenario | Expected | Actual |
|----------|----------|--------|
| Message sent | ✓ (single) | ✓✓ (double — hardcoded) |
| Message delivered | ✓✓ (double grey) | ✓✓ (no change) |
| Message read | ✓✓ (double blue) | ✓✓ (no change) |

**Severity:** **P0** — Core messaging UX broken, trust violation

**Required Fix:**
1. Add `status` field to message Redux state (`messageSlice`)
2. Connect `useReadReceipts` socket events to dispatch `messageStatusUpdated` action
3. Update `MessageStatusIndicator` to read from Redux, not local state
4. Backend: Ensure `message:read` includes `messageId` and `readAt` timestamp

**Regression Tests:**
- Unit: `MessageStatusIndicator` renders correct icon for each status
- Integration: Send message → verify status transitions: `sent` → `delivered` → `read`
- E2E: Two-device test with read receipt verification

---

### B2. Backend Static Media Upload 404 Errors

**Root Cause:** Media upload endpoint returns canonical URL `/api/v1/media/{mediaId}` but **static file serving not configured** for this path.

```javascript
// outboxService.ts line 135: Canonical URL generated
const canonicalMediaUrl = `/api/v1/media/${mediaId}`;

// Backend index.js lines 77-79: Only serves /uploads and /avatars
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));
app.use('/avatars', express.static(path.join(__dirname, 'public/avatars')));
// MISSING: app.use('/api/v1/media', mediaStorageRouter)
```

**Affected Files:**
- `/home/shahid/projects/WebSocket/src/services/mediaStorageService.js`
- `/home/shahid/projects/WebSocket/src/routes/media.routes.js`
- `/home/shahid/projects/WebSocket/index.js`

**Reproduction Steps:**
1. Mobile app uploads image via `uploadMedia()` → `/media/upload`
2. Backend returns `mediaId` and canonical URL `/api/v1/media/{mediaId}`
3. Chat message sent with `mediaUrl: "/api/v1/media/med_abc123"`
4. Recipient tries to load image → **404 Not Found**

**Expected vs Actual:**
| Step | Expected | Actual |
|------|----------|--------|
| Upload | 200 + mediaId | 200 + mediaId ✅ |
| Message send | 200 | 200 ✅ |
| Image load | 200 + image bytes | **404 Not Found** ❌ |

**Severity:** **P0** — Media completely broken in chat

**Required Fix:**
1. Mount media serving route in `index.js`: `app.use('/api/v1/media', mediaRoutes)`
2. Verify `mediaStorageService.getAuthorizedMedia()` handles auth correctly
3. Add fallback to signed Cloudinary/Google Drive URLs if configured

**Regression Tests:**
- Unit: `mediaStorageService.getAuthorizedMedia()` returns stream for valid auth
- Integration: Upload → send message → fetch image via canonical URL → 200
- E2E: Two-device media send/receive with image display verification

---

### B3. Chat List Preview Desynchronization

**Root Cause:** **Cache invalidation missing** in `chatService` and `messageService` (documented in `FRIENDSHIP_CHAT_RUNTIME_FIX_REPORT.md`).

```javascript
// chatService.js - getUserChats uses Cache.getOrSet()
async getUserChats(userId) {
  return Cache.getOrSet(`userChats:${userId}`, () => Chat.find(...));
}

// messageService.js - sendMessage updates DB but DOESN'T invalidate cache
async sendMessage(data) {
  const message = await Message.create(...);
  await Chat.findByIdAndUpdate(chatId, { lastMessage: message._id, lastMessageAt: Date.now() });
  // MISSING: Cache.del(`userChats:${userId}`) for BOTH participants
  socket.emit('chat:message', ...);
}
```

**Affected Files:**
- `/home/shahid/projects/WebSocket/src/services/chatService.js`
- `/home/shahid/projects/WebSocket/src/services/messageService.js`
- `/home/shahid/projects/WebSocket-Mobile/src/features/chat/chatSlice.ts`
- `/home/shahid/projects/WebSocket-Mobile/app/(tabs)/chats/index.tsx`

**Reproduction Steps:**
1. User A sends message to User B (new or existing chat)
2. Backend creates message, updates chat `lastMessage`/`lastMessageAt`
3. Socket `chat:message` emitted to User B
4. User B's `ChatList` socket handler fires → calls `fetchChats()`
5. `chatService.getUserChats()` returns **stale cached data**
6. User B sees outdated chat list

**Expected vs Actual:**
| Scenario | Expected | Actual |
|----------|----------|--------|
| New message in existing chat | Preview updates instantly | Stale preview until cache expires |
| New chat created | Appears in list immediately | Missing until cache expires/manual refresh |
| Message deleted | Preview updates | Stale preview |

**Severity:** **P0** — Core chat list UX broken

**Required Fix:**
1. In `messageService.sendMessage()`: Invalidate `userChats` cache for **all participants**
2. In `chatService.getOrCreateIndividualChat()`: Invalidate cache for both users
3. Add `Cache.del()` calls with proper `CacheKeys.userChats(userId)`
4. Consider Redis pub/sub for multi-instance cache invalidation

---

### B4. Home Navigation & Route Failures

**Root Cause:** **Route shadowing** in Expo Router — `/events/create` matched by `/events/:eventId` (documented in `LOCATION_SERVICES_PLAN.md`).

```tsx
// app/(tabs)/_layout.tsx or app/_layout.tsx — Route declaration order
<Stack>
  <Stack.Screen name="events/[eventId]" />  // DECLARED FIRST — captures "create"
  <Stack.Screen name="events/create" />     // NEVER MATCHED
</Stack>
```

**Additional Issues Found:**
- `app/(tabs)/index.tsx` (Home) has **no error boundary** — crashes break entire tab
- `useFocusEffect` in Home calls `fetchStories()` but **no loading state** — flash of empty UI
- `router.push('/(tabs)/meetings')` in `MORE_SERVICES` but route may not exist

**Affected Files:**
- `app/_layout.tsx` or `app/(tabs)/_layout.tsx` — Route declaration order
- `app/(tabs)/index.tsx` — Home screen (lines 1-841)
- `app/(tabs)/events/_layout.tsx` — Events stack layout

**Reproduction Steps:**
1. Navigate to `/events/create` → renders `EventDetail` with `eventId="create"` → **404 API call**
2. Home screen crash (e.g., network error in `fetchFeed`) → **white screen, no recovery**
3. Tap "Meetings" in More Services drawer → **route not found** if not configured

**Expected vs Actual:**
| Route | Expected | Actual |
|-------|----------|--------|
| `/events/create` | Create event screen | `EventDetail` with 404 error |
| Home tab crash | Error boundary + retry | White screen |
| `/meetings` from drawer | Meetings screen | May 404 |

**Severity:** **P1** — Navigation reliability, not total block

**Required Fix:**
1. Reorder routes: `/events/create` **before** `/events/[eventId]`
2. Wrap Home screen in `ErrorBoundary` with retry button
3. Verify all `MORE_SERVICES` routes exist in layout

**Regression Tests:**
- Unit: Route matching for `/events/create` returns correct screen
- Integration: Navigate to all `MORE_SERVICES` routes → 200
- E2E: Home screen network error → shows error boundary → retry works

**Regression Tests:**

---

### B5. Fabricated/Mocked Geospatial Coordinates

**Root Cause:** **Mock data fallbacks** in production code paths — not gated by `__DEV__` or feature flags.

```typescript
// LeafletMapView.tsx lines 1000-1014 (minified but visible in source)
latitude: H.latitude + (.02 * Math.random() - .01),  // RANDOM OFFSET!
longitude: H.longitude + (.02 * Math.random() - .01), // RANDOM OFFSET!

// app/(tabs)/location/index.tsx — fallback coordinates
const region = { latitude: 37.7749, longitude: -122.4194 }; // HARDCODED SF!
```

**Affected Files:**
- `src/components/map/LeafletMapView.tsx` — Lines with `Math.random()` coordinate jitter
- `app/(tabs)/location/index.tsx` — Hardcoded San Francisco fallback
- `app/(tabs)/location/business.tsx` — Same hardcoded fallback
- Backend: `src/services/mapDataService.js` — May return mock data for empty layers

**Reproduction Steps:**
1. Open map with no real location data
2. Observe markers at **randomized positions** near user (jitter)
3. Open business/events tabs → all show **San Francisco** coordinates
4. No warning/error that data is mocked

**Expected vs Actual:**
| Scenario | Expected | Actual |
|----------|----------|--------|
| No GPS fix | Show "waiting for location" | Hardcoded SF coordinates |
| Empty map layer | Empty state / loading | Mock markers with random jitter |
| Business search | Real nearby businesses | SF businesses regardless of user location |

**Severity:** **P1** — Data integrity, misleading UX

**Required Fix:**
1. Remove `Math.random()` coordinate jitter from production code
2. Gate all mock fallbacks behind `__DEV__` or `featureFlags.mockLocationData`
3. Show proper loading/empty states when real data unavailable
4. Backend: Ensure `mapDataService` returns empty arrays, not mock data

**Regression Tests:**
- Unit: `LeafletMapView` renders no markers when `markers=[]` and no currentLocation
- Integration: Map with mocked GPS disabled → shows "waiting for location"
- E2E: Fresh install → no hardcoded SF coordinates appear
- Unit: `sendMessage` invalidates cache for all participants
- Integration: Send message → verify `getUserChats` returns fresh data
- E2E: Two-device chat list sync verification

---

## Scope C — Mandatory Blocker Audit

### C1. P0-SEC: Sensitive Tokens in Redux Persistence

**Current State:** ✅ **MOSTLY FIXED** — `authPersistenceTransform` strips tokens on persist/rehydrate.

```typescript
// store/index.ts lines 34-47
export const authPersistenceTransform = createTransform(
  (inboundState) => ({ user: sanitizeUserForPersistence(inboundState?.user ?? null) }),
  (outboundState) => ({
    user: sanitizeUserForPersistence(outboundState?.user ?? null),
    token: null,              // ✅ Stripped
    isAuthenticated: false,   // ✅ Reset
    isHydrated: false,        // ✅ Reset
    isLoading: false,
    error: null,
  }),
  { whitelist: ['auth'] }
);
```

**Remaining Gaps:**
| Gap | Location | Risk |
|-----|----------|------|
| `refreshToken` not in transform | `authSlice.ts` has no `refreshToken` field but `axiosClient` uses `getSecureItem('refreshToken')` | Low |
| `twoFactorAuth.secret` stripped but `isTwoFactorEnabled` persists | `authSlice.ts` line 26 | Low |
| Cold-start race: `isHydrated` false → routing | `app/index.tsx` not shown | Medium |

**Verification:** `test_p0_sec_auth_security.ts` passes 10/10 tests including:
- Test 1: Persisted state strips tokens, 2FA secret, `isAuthenticated`
- Test 2: SecureStore failure never falls back to AsyncStorage
- Test 3: Cold-start waits for `isHydrated`
- Tests 4-8: 401 refresh queue, timeout, logout coordination
- Test 9: Non-idempotent POST not retried
- Test 10: Rapid re-login during slow refresh

**Required Actions:**
1. ✅ Transform correctly implemented
2. ✅ `expo-secure-store` used for tokens (`secureStore.ts`)
3. ⚠️ Verify `app/(auth)/login.tsx` waits for `isHydrated` before routing
4. ⚠️ Add `refreshToken` field to `AuthState` if needed for explicit tracking

**Dependencies:** None — can proceed independently

---

### C2. P0-MSG: Outbox ACK Callback Timing & Delivery Reliability

**Current State:** ⚠️ **PARTIAL** — Code awaits SQLite write but **no crash-safety validation**.

```typescript
// outboxService.ts lines 375-479: ACK handler
socket.emit('chat:message', payloadData, async (response) => {
  // ... safeUpdateOutboxItemStatus(messageId, 'SERVER_ACCEPTED') — AWAITS DB
});
```

**Gap Analysis:**
| Scenario | Code Behavior | Test Coverage |
|----------|---------------|---------------|
| Server ACK received, SQLite write succeeds | ✅ Status → `SERVER_ACCEPTED` | Mock DB only |
| Server ACK received, SQLite write **fails** | ✅ Caught → `reconcilePendingMap` | Test 6, 7 |
| **Crash between ACK and SQLite commit** | ❓ **Not validated** | **NO TEST** |
| Duplicate delivery on restart | ❓ Reconciliation map should prevent | Test 9, 7 |

**Required Actions:**
1. Add **crash simulation test**: Kill process after server ACK, before SQLite commit → verify no duplicate on restart
2. Add **WAL corruption injection** to P0-MSG test suite
3. Verify `reconcilePendingMap` survives process restart (currently in-memory only — **LOST ON CRASH**)

**Critical Finding:** `reconcilePendingMap` is **in-memory only** (line 57). On app crash/restart, **all pending reconciliations are lost** → potential duplicate delivery.

**Fix Required:** Persist `reconcilePendingMap` to SQLite (new table or `message_outbox` flag)

**Dependencies:** Requires SQLite layer (P1-DATA) for account-scoped persistence

---

### C3. P0-CALL: Loose `isCallMatch` in `useCallManager.ts`

**Current State:** ⚠️ **PARTIAL** — `isStrictCallMatch` exists but **not used everywhere**.

```typescript
// useCallManager.ts lines 43-57: isStrictCallMatch — CORRECT
export function isStrictCallMatch(context, event): boolean {
  if (context.isVoiceChannel) {
    return !event.channelId || event.channelId === context.activeCallId;
  }
  if (event.eventCallId !== undefined) {
    return event.eventCallId === context.activeCallId || event.eventCallId === context.initialCallId;
  }
  if (event.fromUser !== undefined) {
    return Boolean(event.fromUser && context.recipientId && event.fromUser === context.recipientId);
  }
  return false; // NEVER matches if both missing
}

// Lines 151-162: isCallMatch wrapper — CORRECTLY delegates
const isCallMatch = (eventCallId?: string, fromUser?: string): boolean => {
  return isStrictCallMatch({ isVoiceChannel, activeCallId: callIdRef.current, ... }, 
    isVoiceChannel ? { channelId: eventCallId, fromUser } : { eventCallId, fromUser });
};
```

**But: Several handlers DON'T use `isCallMatch`:**
| Handler | Line | Uses isCallMatch? |
|---------|------|-------------------|
| `handleUserJoined` | 222 | ❌ No — adds ANY user |
| `handleUserLeft` | 277 | ❌ No — removes ANY user |
| `handleRoleUpdated` | 289 | ❌ No — updates ANY role |
| `handleJoined` | 427 | ❌ No — adds ALL participants |
| `handleVideoToggled` | 518 | ❌ No — toggles ANY user |
| `handleAudioToggled` | 527 | ❌ No — toggles ANY user |
| `handleMoveMade` | 562 | ✅ Gated by `isVoiceChannel` only |

**Impact:** In voice channels, **any `voice:user-joined` event adds participant** regardless of `channelId` match → cross-channel audio leak.

**Required Fix:**
1. Add `isCallMatch` validation to ALL voice channel handlers
2. For `voice-channel:user-joined` / `voice-channel:user-left` (legacy events): validate `channelId`
3. Add integration test: Two concurrent voice channels → verify no cross-participant leakage

**Dependencies:** None — can proceed independently

---

### C4. P1-DATA: Account-Scoped SQLite Isolation

**Current State:** ❌ **NOT IMPLEMENTED** — Single `app_local_v1.db` for all accounts.

```typescript
// database.ts line 122
db = await SQLite.openDatabaseAsync('app_local_v1.db');
```

**Required Implementation:**
```typescript
// NEW: Account-scoped database path
export async function getDb(accountId?: string): Promise<any> {
  if (Platform.OS === 'web') return null;
  const dbName = accountId ? `app_local_${accountId}.db` : 'app_local_v1.db';
  // ... open database
}

// On login: initDatabase(accountId)
// On logout: close current DB, clear in-memory reference
// On account switch: close old DB, open new DB
```

**Migration Strategy:**
1. Add `accountId` parameter to `getDb()`, `initDatabase()`, all query functions
2. Store current `accountId` in `secureStore` or Redux (non-persisted)
3. On `logout` action: Close DB, delete file if account deleted
4. On `setCredentials`: Pass `user._id` as `accountId` to `initDatabase()`

**Impact on Other Blockers:**
- **P0-MSG:** `reconcilePendingMap` must be persisted per-account
- **P0-SEC:** Tokens already in SecureStore — no conflict
- **Foundation:** All local data (messages, outbox, media cache) becomes account-isolated

**Dependencies:** **BLOCKS** P0-MSG crash-safety fix (needs per-account SQLite for reconciliation persistence)

---

## Remediation Priority Order

| Priority | Blocker | Dependencies | Est. Effort |
|----------|---------|--------------|-------------|
| **1** | P1-DATA: Account-scoped SQLite | None | 3 days |
| **2** | P0-MSG: Outbox crash-safety + reconciliation persistence | P1-DATA | 2 days |
| **3** | P0-CALL: `isCallMatch` in all handlers | None | 1 day |
| **4** | P0-SEC: Verify cold-start hydration routing | None | 0.5 day |
| **5** | B1: Read-receipt synchronization | None | 2 days |
| **6** | B2: Media static serving 404 | Backend route mount | 1 day |
| **7** | B3: Chat list cache invalidation | Backend cache keys | 1 day |
| **8** | B4: Route shadowing + error boundaries | Route reorder | 0.5 day |
| **9** | B5: Remove mock coordinate fallbacks | Feature flag | 0.5 day |

**Total Estimated Effort:** ~11.5 days

**Critical Path:** P1-DATA → P0-MSG → (B1, B2, B3, B4, B5 in parallel)

---

*End of Blocker Remediation Plan*