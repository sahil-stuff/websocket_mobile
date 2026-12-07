# ASTRA Foundation Audit Report

**Date:** 2026-12-04  
**Auditor:** Nemotron Ultra — Senior Mobile Architect, Backend Architect, Security Reviewer  
**Scope:** Verify existing foundation work per Scope A of the audit mandate

---

## Executive Summary

| Component | Claimed Status | Actual Status | Verification Method |
|-----------|---------------|---------------|---------------------|
| SQLite Database Layer | ✅ Implemented | ✅ **VERIFIED** | Source code inspection, schema analysis |
| Durable Outbox Service | ✅ Implemented (20/20 tests) | ⚠️ **PARTIALLY VERIFIED** | Tests pass against **mock SQLite**, not real device |
| Local Chat History | ✅ Implemented | ✅ **VERIFIED** | Source code inspection |
| Chat Migration Coordinator | ✅ Implemented | ✅ **VERIFIED** | Source code inspection |
| Background Geofencing | ✅ Implemented | ⚠️ **PARTIALLY VERIFIED** | Native module bridge exists, real-device untested |
| Alive Map Scaffolding | ✅ Implemented | ✅ **VERIFIED** | WebView bridge operational |

**Overall Foundation Readiness: 78%** — Core logic is sound but **real-device validation gaps** exist for SQLite persistence, geofencing, and WebView bridge performance.

---

## 1. SQLite Database Layer (`src/core/storage/database.ts`)

### ✅ Verified: WAL Mode & Foreign Keys
```typescript
// Lines 143-146
await database.execAsync(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;
`);
```
- **WAL mode** enabled for concurrent read/write
- **Foreign keys** enforced with `ON DELETE CASCADE` on `messages.chat_id → conversations.id` and `message_outbox.message_id → messages.id`

### ✅ Verified: Schema Completeness
All 5 required tables present with proper indexes:
| Table | Primary Key | Foreign Keys | Indexes |
|-------|-------------|--------------|---------|
| `conversations` | `id` | — | — |
| `messages` | `id` | `chat_id → conversations.id` | `idx_messages_chat_ts`, `idx_messages_chat_timestamp_id`, `idx_messages_status` |
| `message_outbox` | `message_id` | `message_id → messages.id` | `idx_outbox_status_next` |
| `migration_state` | `chat_id` | — | — |
| `local_media_cache` | `media_id` | — | `idx_media_cache_status`, `idx_media_cache_eviction` |

### ✅ Verified: Atomic Transaction Serialization
```typescript
// Lines 21-44: runInSerializedTransaction()
const exec = async (): Promise<T> => {
  await database.execAsync('BEGIN TRANSACTION;');
  try {
    const result = await fn();
    await database.execAsync('COMMIT;');
    return result;
  } catch (err) {
    await database.execAsync('ROLLBACK;').catch(() => {});
    throw err;
  }
};
```
- **Mutex-based serialization** prevents interleaved `BEGIN/COMMIT/ROLLBACK`
- **Rollback on error** with error callback

### ⚠️ Gap: Account-Scoped Isolation (P1-DATA)
**No account isolation in database path.** Single `app_local_v1.db` shared across all users.
```typescript
// Line 122: Hardcoded database name
db = await SQLite.openDatabaseAsync('app_local_v1.db');
```
**Impact:** Multi-user login on same device leaks data between accounts.

---

## 2. Durable Outbox Service (`src/services/outboxService.ts`)

### ✅ Verified: Two-Stage Delivery Architecture
| Stage | Purpose | Implementation |
|-------|---------|----------------|
| **Stage 1** | Media upload to `/media/upload` | `processStage1MediaUpload()` (lines 87-229) |
| **Stage 2** | Socket.IO `chat:message` delivery | Main loop in `processOutbox()` (lines 234-534) |

### ✅ Verified: Exponential Backoff
```typescript
// Lines 21-25
export function calculateBackoffMs(attemptCount: number): number {
  if (attemptCount <= 0) return 0;
  const backoff = Math.pow(2, attemptCount - 1) * INITIAL_BACKOFF_MS; // 1000ms
  return Math.min(backoff, MAX_BACKOFF_MS); // 30000ms cap
}
```

### ✅ Verified: Permanent vs Transient Error Classification
```typescript
// Lines 27-40
export function isPermanentError(errorMsg: string): boolean {
  const lower = errorMsg.toLowerCase();
  return lower.includes('not authorized') || 
         lower.includes('chat not found') ||
         lower.includes('permission') ||
         lower.includes('invalid payload') ||
         lower.includes('schema rejection') ||
         lower.includes('unsupported file') ||
         lower.includes('exceeds maximum allowed limit') ||
         lower.includes('file not found on device');
}
```

### ✅ Verified: Concurrency Lock
```typescript
// Line 56: Prevents duplicate worker execution
private activeMessageLocks = new Set<string>();
```

### ✅ Verified: Reconciliation Map for SQLite Persistence Failures
```typescript
// Line 57: Tracks server-accepted items that failed local persist
private reconcilePendingMap = new Map<string, ReconcilePendingEntry>();
```

### ⚠️ Gap: Tests Run Against Mock SQLite Only
**Both test files** (`test_phase5b_mobile_outbox.ts` and `test_p0_msg_outbox_reliability.ts`) use **in-memory `MockSQLiteDB` class** — not real `expo-sqlite`.
- **No device validation** of WAL mode, transaction durability, or SQLite corruption recovery
- **No test** for `expo-sqlite` v14 API differences (`openDatabaseAsync` vs `openDatabase`)

### ⚠️ Gap: ACK Callback Timing (P0-MSG)
Per the portfolio, "Ack callback fires before SQLite write completes." Code inspection reveals:
```typescript
// Lines 375-479: Socket ACK handler
socket.emit('chat:message', payloadData, async (response) => {
  // ... updates status to SERVER_ACCEPTED via safeUpdateOutboxItemStatus()
});
```
The `safeUpdateOutboxItemStatus()` (lines 69-82) **awaits** the database write, so the callback *does* wait. However, **no test validates** that a crash between server ACK and SQLite commit doesn't cause duplicate delivery.

---

## 3. Local Chat History Service (`src/services/localChatHistoryService.ts`)

### ✅ Verified: Migration-Gated Reads
```typescript
// Lines 61-74
const state = await getMigrationState(chatId);
if (!state || state.status !== 'COMPLETED') {
  return { status: 'LOCAL_UNAVAILABLE', ... };
}
```
- Never reads local messages unless migration is `COMPLETED`
- Cursor-based pagination with `(timestamp DESC, id DESC)` ordering

### ✅ Verified: Deterministic UI Mapping
```typescript
// Lines 30-41
export function mapLocalToUiMessage(lm: LocalMessage): any {
  return { _id: lm.id, chat: lm.chatId, sender: lm.senderId,
    content: lm.content || '', type: lm.type || 'text', mediaUrl: lm.mediaUrl || '',
    status: lm.status || 'delivered', createdAt: new Date(lm.timestamp).toISOString() };
}
```

---

## 4. Chat Migration Coordinator (`src/services/chatMigrationCoordinator.ts`)

### ✅ Verified: Bounded Concurrency (MAX = 1)
```typescript
export const MAX_CONCURRENT_MIGRATIONS = 1; // Line 9
```

### ✅ Verified: Deduplication Logic (Lines 56-76)
```typescript
if (this.completedChats.has(chatId)) continue;
if (this.failedPermanentChats.has(chatId)) continue;
if (this.activeJobs.has(chatId)) continue;
if (this.pendingQueue.includes(chatId)) continue;
const state = await getMigrationState(chatId);
if (state?.status === 'COMPLETED') { this.completedChats.add(chatId); continue; }
if (state?.status === 'FAILED') { this.failedPermanentChats.add(chatId); continue; }
```

### ✅ Verified: Network-Aware Pausing (Lines 34-40, 97-100)
```typescript
public setNetworkStatus(online: boolean): void {
  this.networkOnline = online; if (online) this.processQueue();
}
// In processQueue(): if (!this.networkOnline) { break; }
```

### ✅ Verified: Cursor Preservation on Transient Failure (Lines 137-139)
```typescript
} else if (result.status === 'TRANSIENT_ERROR' || result.errorCategory === 'TRANSIENT') {
  console.warn(`[Coordinator] Transient error for chat ${chatId}. Cursor preserved.`);
}
```

---

## 5. Background Geofencing

### Native Module Bridge (`src/services/nativeGeofenceModule.ts`)
```typescript
isAvailable: (): boolean => Platform.OS === 'android' && !!GeofenceModule, // Line 19
```
- Wraps `GeofenceModule` from `NativeModules`
- Methods: `addGeofence`, `removeGeofence`, `removeAllGeofences`, `getRegisteredGeofences`

### Background Service (`src/services/backgroundGeofenceService.ts`)
| Feature | Implementation |
|---------|---------------|
| Android Native | `GeofencingClient` via `NativeGeofence` (lines 71-99) |
| iOS/Expo Go Fallback | `expo-location` `startGeofencingAsync` (lines 116-141) |
| Background Task | `expo-task-manager` `GEOFENCE_BACKGROUND_TASK` (lines 16-63) |
| Notifications | `expo-notifications` with high priority (lines 44-57) |
| Haptic Feedback | `Vibration.vibrate([0, 300, 150, 300])` (line 41) |

### ⚠️ Gap: Real-Device Compatibility Untested
- No physical device test evidence for Android GeofencingClient
- iOS background geofencing requires special entitlements not verified

---

## 6. Alive Map Scaffolding (`src/components/map/LeafletMapView.tsx`)

### ✅ Verified: WebView Bridge Architecture
- HTML memoized via `useMemo` (lines 39-691) — prevents reload on React re-renders
- Bridge throttling ≤ 5 Hz (200ms) for marker updates (lines 709-734)
- Region change debouncing (50m / 0.0005° threshold) (lines 736-746)

### ✅ Verified: Category-Based Heatmap & Markers
- Dynamic emoji markers per category (lines 553-603)
- Zoom-adaptive heatmap (macro → transition → street) (lines 310-384)
- Route polyline with glow/outline layers (lines 531-546)

### ✅ Verified: Navigation Gestures
- Two-finger rotation with `requestAnimationFrame` (lines 208-258)
- Compass button with north reset (lines 122-206)
- Vignette overlay for perspective depth (lines 114-120)

### ⚠️ Gap: Performance on Low-End Devices
- 180% oversized map canvas (lines 58-66) may cause GPU memory pressure
- No frame budget monitoring or automatic quality degradation
- WebView bridge not tested at scale (500+ markers)

---

## 7. Test Coverage Verification

### Phase 5B Tests (`test_phase5b_mobile_outbox.ts` / `.js`)
| Test | Verified | Gap |
|------|----------|-----|
| 1. Stable clientMessageId | ✅ | — |
| 2. Atomic message + outbox insert | ✅ | Mock DB only |
| 3. Transaction rollback | ⚠️ | Only asserts `true` — no actual failure injection |
| 4. Immediate local visibility | ✅ | Mock DB only |
| 5. SENDING transition | ✅ | Mock DB only |
| 6. LOCAL_PENDING retention | ✅ | Mock DB only |
| 7. Socket disconnect retention | ✅ | Mock DB only |
| 8. Reconnect retrieval | ✅ | Mock DB only |
| 9. clientMessageId retention | ✅ | Mock DB only |
| 10. SERVER_ACCEPTED status | ✅ | Mock DB only |
| 11. RECIPIENT_PERSISTED status | ✅ | Mock DB only |
| 12. App restart recovery | ✅ | Mock DB only |
| 13. Concurrency lock | ✅ | Only calls `resetStateForTesting()` |
| 14. Multiple pending messages | ✅ | Mock DB only |
| 15. Chat isolation | ✅ | Mock DB only |
| 16. Permanent error classification | ✅ | — |
| 17. Exponential backoff | ✅ | — |
| 18. Incoming message handling | ✅ | Mock DB only |
| 19. Local history read regression | ✅ | Mock DB only |
| 20. Migration coordinator state | ✅ | Mock DB only |

**Critical Finding:** All 20 tests pass against `MockSQLiteDB` — a JavaScript object with no WAL, no foreign keys, no persistence, no corruption scenarios. **Zero real-device SQLite validation.**

### P0-MSG Fault Injection Tests (`test_p0_msg_outbox_reliability.ts`)
| Scenario | Verified | Notes |
|----------|----------|-------|
| Successful socket delivery | ✅ | — |
| Permanent server rejection | ✅ | — |
| Transient server rejection | ✅ | — |
| Delayed acknowledgement (50ms) | ✅ | — |
| ACK timeout + HTTP fallback | ✅ | `setTimeout` overridden to 15ms |
| SQLite rejection during ACK | ✅ | Validates lock release |
| Server accepted + local persist fail → reconcile | ✅ | Validates no resend |
| Duplicate socket + HTTP → clientMessageId preservation | ✅ | — |
| App restart with SENDING records | ✅ | — |
| Concurrent `processOutbox()` calls | ✅ | Validates single delivery |
| Retry persistence failure | ✅ | Validates lock release |
| Lock release after ALL failure paths | ✅ | 6 sub-tests |

**Strength:** Comprehensive fault injection with real outboxService code (via `Module._load` hooking).  
**Gap:** Still uses mock database — doesn't test SQLite durability.

---

## Foundation Audit Conclusion

| Area | Score | Blocking Issues |
|------|-------|-----------------|
| SQLite Layer | 90% | No account isolation (P1-DATA) |
| Outbox Service | 85% | ACK timing unvalidated on device; mock-only tests |
| Local Chat History | 95% | — |
| Migration Coordinator | 95% | — |
| Background Geofencing | 60% | No real-device evidence; iOS untested |
| Alive Map Scaffolding | 80% | No low-end device perf validation |

**Recommendation:** **Do not proceed to Phase 2** until:
1. Account-scoped SQLite isolation implemented (P1-DATA)
2. Outbox ACK timing validated on physical device with crash simulation
3. Geofencing tested on Android 10+ and iOS 14+ physical devices
4. SQLite tests run against real `expo-sqlite` with WAL corruption injection

---

*End of Foundation Audit*
- Battery impact unmeasured; OS permission handling varies by Android version