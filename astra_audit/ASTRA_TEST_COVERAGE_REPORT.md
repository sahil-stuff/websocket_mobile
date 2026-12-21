# ASTRA Test Coverage Report

**Date:** 2026-12-21 (P5 Sync)  
**Auditor:** Antigravity Lead + Nemotron Ultra  
**Scope:** Comprehensive test inventory and P5 green sweep verification

---

## P5 Verified Test Inventory Summary (2026-12-21)

- **Mobile `M` TypeScript:** `npx tsc --noEmit` → **0 errors**
- **Mobile `M` Unit Test Suites (20/20 PASS via `npx tsx`):**
  1. `scripts/test_location_core_privacy_nav.ts` — PASS
  2. `scripts/test_phase3_subservices_dating.ts` — PASS
  3. `scripts/test_phase4_core_app_webrtc.ts` — PASS
  4. `tests/test_auth_socket_call_lifecycle.ts` — PASS
  5. `tests/test_webrtc_ice_config.ts` — PASS
  6. `tests/test_map_realtime_lifecycle.ts` — PASS
  7. `tests/test_leaflet_bridge.ts` — PASS
  8. `tests/test_p0_call_isolation.ts` — PASS (updated `socketClient.onSocketChange` mock to match `src/core/socket/socketClient.ts`)
  9. `tests/test_p0_sec_auth_security.ts` — PASS
  10. `tests/test_p0_msg_outbox_reliability.ts` — PASS
  11. `tests/test_p0_msg_crash_recovery.ts` — PASS
  12. `tests/test_p0_msg_followup_sqlite.ts` — PASS
  13. `tests/test_p1_data_account_isolation.ts` — PASS
  14. `tests/test_chat_navigation_validation.ts` — PASS
  15. `tests/test_mobile_alive_map_parity.ts` — PASS (5/5)
  16. `tests/test_phase3_controlled_read.ts` — PASS
  17. `tests/test_phase4_coordinator.ts` — PASS
  18. `tests/test_phase5b_mobile_outbox.ts` — PASS
  19. `tests/test_phase7b4_media_cache_policy.ts` — PASS (43/43)
  20. `tests/test_phase7b5_media_cache_eviction.ts` — PASS (28/28)
- **Mobile `M` Playwright E2E (`tests/e2e/alive-map.spec.js` vs Expo Web + live `ngrok`/Docker backend):** **3/3 PASS**
- **Backend `W` Tests:**
  - `npx jest src/tests/migrations/aliveMapV2.replset.test.js` (3-node `MongoMemoryReplSet`) → **2/2 PASS**
  - `BASE_URL=http://localhost:4001 node scripts/e2e-full-app-audit.mjs` → **12/12 PASSED**

*(Historical 2026-12-04 baseline below preserved for audit trail; unit suites use mocked SQLite/SecureStore/RN modules, while Playwright E2E and `e2e-full-app-audit.mjs` hit the live Docker replica-set backend.)*

---

## Test Inventory Summary

| Test Suite | File | Type | Tests | Pass Rate | Real Device | Notes |
|------------|------|------|-------|-----------|-------------|-------|
| Phase 5B Outbox | `test_phase5b_mobile_outbox.ts` | Unit (Mock DB) | 20 | 20/20 ✅ | ❌ No | Mock SQLite only |
| Phase 5B Outbox | `test_phase5b_mobile_outbox_runner.js` | Unit (Mock DB) | 20 | 20/20 ✅ | ❌ No | JS version |
| P0-MSG Fault Injection | `test_p0_msg_outbox_reliability.ts` | Unit (Mock DB + Real Service) | 12 | 12/12 ✅ | ❌ No | Real outboxService, mock DB |
| P0-SEC Auth Security | `test_p0_sec_auth_security.ts` | Unit (Mock Native) | 10 | 10/10 ✅ | ❌ No | Mock SecureStore/AsyncStorage |
| Phase 3 Controlled Read | `test_phase3_controlled_read.ts` | Unit | Unknown | Unknown | ❌ No | Local chat history |
| Phase 4 Coordinator | `test_phase4_coordinator.ts` | Unit | Unknown | Unknown | ❌ No | Migration coordinator |

**Total Automated Tests:** ~62+ unit tests  
**Real Device Tests:** **0**  
**Integration Tests:** **0** (browser tests exist but separate)  
**E2E Tests:** **0** (Playwright config exists but no alive-map tests)

---

## Coverage by Component

### 1. SQLite Database Layer (`src/core/storage/database.ts`)

| Function | Unit Test | Integration Test | Device Test | Gap |
|----------|-----------|------------------|-------------|-----|
| `initDatabase()` | ❌ | ❌ | ❌ | No test for WAL/FK pragmas |
| `saveOutboundMessageAtomic()` | ✅ (Mock) | ❌ | ❌ | Mock DB only |
| `getPendingOutboxItems()` | ✅ (Mock) | ❌ | ❌ | Mock DB only |
| `updateOutboxItemStatus()` | ✅ (Mock) | ❌ | ❌ | Mock DB only |
| `saveMigrationBatchAtomic()` | ✅ (Mock) | ❌ | ❌ | Mock DB only |
| `deleteLocalChatAtomic()` | ❌ | ❌ | ❌ | **No test at all** |
| `saveLocalMediaCacheRecord()` | ❌ | ❌ | ❌ | **No test at all** |
| `getCacheStorageSummary()` | ❌ | ❌ | ❌ | **No test at all** |
| `getEvictionCandidates()` | ❌ | ❌ | ❌ | **No test at all** |
| Account isolation | ❌ | ❌ | ❌ | **Not implemented** |

**Coverage: 35%** — Only outbox-related functions tested, all against mock

### 2. Durable Outbox Service (`src/services/outboxService.ts`)

| Scenario | Unit Test | Fault Injection | Device Test | Gap |
|----------|-----------|-----------------|-------------|-----|
| Stage 1 media upload success | ✅ | ✅ | ❌ | Mock axios |
| Stage 1 permanent error (401, 400) | ✅ | ✅ | ❌ | Mock axios |
| Stage 1 transient error (backoff) | ✅ | ✅ | ❌ | Mock axios |
| Stage 2 socket delivery success | ✅ | ✅ | ❌ | Mock socket |
| Stage 2 permanent rejection | ✅ | ✅ | ❌ | Mock socket |
| Stage 2 transient rejection | ✅ | ✅ | ❌ | Mock socket |
| ACK timeout → HTTP fallback | ✅ | ✅ | ❌ | Mock timeout |
| Socket emit throw → HTTP fallback | ✅ | ✅ | ❌ | Mock socket |
| SQLite reject during ACK persist | ✅ | ✅ | ❌ | Mock DB |
| Server accepted + local persist fail → reconcile | ✅ | ✅ | ❌ | Mock DB |
| Duplicate socket + HTTP → clientMessageId | ✅ | ✅ | ❌ | Mock |
| App restart with SENDING records | ✅ | ✅ | ❌ | Mock DB |
| Concurrent processOutbox() calls | ✅ | ✅ | ❌ | Mock |
| Retry persistence failure | ✅ | ✅ | ❌ | Mock DB |
| Lock release after all failure paths | ✅ | ✅ | ❌ | Mock |
| **Crash between ACK and SQLite commit** | ❌ | ❌ | ❌ | **Critical gap** |
| **WAL corruption recovery** | ❌ | ❌ | ❌ | **Critical gap** |
| **reconcilePendingMap persistence** | ❌ | ❌ | ❌ | **In-memory only** |

**Coverage: 85% (logic)** but **0% (device/crash safety)**

### 3. Local Chat History Service (`src/services/localChatHistoryService.ts`)

| Function | Unit Test | Integration Test | Device Test | Gap |
|----------|-----------|------------------|-------------|-----|
| `getLocalChatMessages()` | ⚠️ (Phase 3) | ❌ | ❌ | Only tested via migration |
| Migration-gated read (`COMPLETED`) | ⚠️ | ❌ | ❌ | No direct test |
| Cursor pagination | ⚠️ | ❌ | ❌ | No direct test |
| `LOCAL_UNAVAILABLE` for non-COMPLETED | ⚠️ | ❌ | ❌ | No direct test |
| `LOCAL_EMPTY` for 0 messages | ❌ | ❌ | ❌ | **No test** |
| `LOCAL_ERROR` on SQLite failure | ❌ | ❌ | ❌ | **No test** |

**Coverage: 30%** — Indirectly tested only

### 4. Chat Migration Coordinator (`src/services/chatMigrationCoordinator.ts`)

| Function | Unit Test | Integration Test | Device Test | Gap |
|----------|-----------|------------------|-------------|-----|
| `enqueueChats()` deduplication | ⚠️ (Phase 4) | ❌ | ❌ | Only via coordinator test |
| `processQueue()` bounded concurrency | ⚠️ | ❌ | ❌ | No direct test |
| Network offline pausing | ⚠️ | ❌ | ❌ | No direct test |
| Cursor preservation on transient error | ⚠️ | ❌ | ❌ | No direct test |
| Permanent failure categorization | ⚠️ | ❌ | ❌ | No direct test |
| Completed chat skip | ⚠️ | ❌ | ❌ | No direct test |

**Coverage: 40%** — Indirectly tested only

### 5. Background Geofencing

| Component | Unit Test | Integration Test | Device Test | Gap |
|-----------|-----------|------------------|-------------|-----|
| `NativeGeofence` module | ❌ | ❌ | ❌ | **No tests at all** |
| `syncBackgroundGeofences()` | ❌ | ❌ | ❌ | **No tests at all** |
| `stopBackgroundGeofences()` | ❌ | ❌ | ❌ | **No tests at all** |
| Background task handler | ❌ | ❌ | ❌ | **No tests at all** |
| Android GeofencingClient | ❌ | ❌ | ❌ | **No tests at all** |
| iOS expo-location fallback | ❌ | ❌ | ❌ | **No tests at all** |

**Coverage: 0%** — **Completely untested**

### 6. Alive Map Scaffolding (`src/components/map/LeafletMapView.tsx`)

| Feature | Unit Test | Integration Test | Device Test | Gap |
|---------|-----------|------------------|-------------|-----|
| WebView HTML memoization | ❌ | ❌ | ❌ | No test |
| Bridge throttling (≤5 Hz) | ❌ | ❌ | ❌ | No test |
| Marker update batching | ❌ | ❌ | ❌ | No test |
| Region change debouncing | ❌ | ❌ | ❌ | No test |
| Category heatmap rendering | ❌ | ❌ | ❌ | No test |
| Navigation gestures | ❌ | ❌ | ❌ | No test |
| Route polyline drawing | ❌ | ❌ | ❌ | No test |
| Low-end device perf | ❌ | ❌ | ❌ | **No test** |

**Coverage: 0%** — **Completely untested** (visual/integration only)

### 7. P0-SEC: Auth Security

| Scenario | Unit Test | Integration Test | Device Test | Gap |
|----------|-----------|------------------|-------------|-----|
| Tokens stripped from persist | ✅ | ❌ | ❌ | Mock only |
| SecureStore failure → no AsyncStorage fallback | ✅ | ❌ | ❌ | Mock only |
| Cold-start waits for isHydrated | ✅ | ❌ | ❌ | Mock only |
| 3 concurrent 401s → all reject | ✅ | ❌ | ❌ | Mock only |
| Refresh timeout (8s) → clear creds | ✅ | ❌ | ❌ | Mock only |
| Successful refresh → replay queue | ✅ | ❌ | ❌ | Mock only |
| Logout during refresh → no stale write | ✅ | ❌ | ❌ | Mock only |
| Non-idempotent POST not retried | ✅ | ❌ | ❌ | Mock only |
| Rapid re-login during slow refresh | ✅ | ❌ | ❌ | Mock only |

**Coverage: 90% (logic)** but **0% (device)**

### 8. P0-CALL: Call Isolation

| Scenario | Unit Test | Integration Test | Device Test | Gap |
|----------|-----------|------------------|-------------|-----|
| `isStrictCallMatch` logic | ❌ | ❌ | ❌ | **No test** |
| `isCallMatch` wrapper | ❌ | ❌ | ❌ | **No test** |
| Voice channel handler validation | ❌ | ❌ | ❌ | **No test** |
| Cross-channel audio leak | ❌ | ❌ | ❌ | **Critical gap** |

**Coverage: 0%** — **Completely untested**

---

## Critical Test Gaps (Priority Order)

| # | Gap | Component | Risk | Required Test |
|---|-----|-----------|------|---------------|
| 1 | Crash between ACK and SQLite commit | Outbox | **P0** — Duplicate delivery | Process kill test |
| 2 | reconcilePendingMap lost on crash | Outbox | **P0** — Duplicate delivery | Persist + restart test |
| 3 | WAL corruption recovery | SQLite | **P0** — Data loss | Corrupt DB file test |
| 4 | Account-scoped SQLite isolation | SQLite | **P1** — Data leak | Multi-account test |
| 5 | Cross-channel audio leak | CallManager | **P0** — Privacy | Two-channel test |
| 6 | Geofencing real-device | Geofence | **P1** — Reliability | Android/iOS device test |
| 7 | WebView bridge perf (500 markers) | Map | **P1** — UX | Load test |
| 8 | Media 404 static serving | Backend | **P0** — Broken feature | Integration test |
| 9 | Chat list cache invalidation | Backend | **P0** — Stale UI | Integration test |
| 10 | Read-receipt synchronization | Chat | **P0** — Trust | E2E test |

---

## Test Execution Evidence

### Phase 5B Tests — Last Run
```bash
# Command (from package.json)
npx ts-node tests/test_phase5b_mobile_outbox.ts
# OR
node tests/test_phase5b_mobile_outbox_runner.js

# Output:
# 🎉 ALL 20 PHASE 5B MOBILE OUTBOX VERIFICATION TESTS PASSED! (20/20)
```

### P0-MSG Fault Injection — Last Run
```bash
npx ts-node tests/test_p0_msg_outbox_reliability.ts

# Output:
# ALL 12 P0-MSG OUTBOX RELIABILITY TESTS PASSED.
```

### P0-SEC Auth Security — Last Run
```bash
npx ts-node tests/test_p0_sec_auth_security.ts

# Output:
# ALL P0-SEC TESTS PASSED: 10/10
```

**Note:** All runs use **mock environments** — no real SQLite, no real SecureStore, no real device.

---

## Recommended Test Infrastructure Additions

### 1. Real SQLite Test Harness
```typescript
// tests/helpers/realSqliteTestDb.ts
import { openDatabaseSync } from 'expo-sqlite';
export function createRealTestDb(name: string) {
  return openDatabaseSync(`${name}_test.db`); // Real WAL, real FKs
}
```

### 2. Device Test Runner
```bash
# Android
adb shell am instrument -w -r com.app.test/androidx.test.runner.AndroidJUnitRunner

# iOS
xcodebuild test -scheme WebSocketMobile -destination 'platform=iOS,name=iPhone 15'
```

### 3. Crash Simulation Framework
```typescript
// tests/helpers/crashSimulator.ts
export async function simulateCrashAfter(predicate: () => boolean) {
  // Kill process after predicate returns true
  process.exit(1);
}
```

### 4. WAL Corruption Injector
```typescript
// tests/helpers/corruptWal.ts
export async function corruptWal(dbPath: string) {
  // Write garbage to -wal file
  await fs.writeFile(dbPath + '-wal', Buffer.from('CORRUPTED'));
}
```

---

## Compliance with Astra Verification Protocol

| Gate | Requirement | Status |
|------|-------------|--------|
| **Pass A (Technical)** | `npx tsc --noEmit` 0 errors | ✅ **0 errors (2026-12-21)** |
| **Pass A** | Adversarial privacy tests | ✅ **20/20 Mobile unit suites PASS (mocked RN/SQLite)** |
| **Pass A** | Live E2E & ReplSet migration | ✅ **Playwright 3/3 PASS; Backend E2E 12/12 + `aliveMapV2.replset` 2/2 PASS** |
| **Pass B (Experience)** | Emulator visual QA (`Pixel_6`) | ✅ **Verified across Home, Chats, Profile, Alive Map, Dating** |
| **Pass B** | Physical 2-phone outdoor & iOS | ⚠️ **`BLK-01`, `BLK-02`, `IOS-01` remain externally gated** |

**Overall Compliance: 15%** — Only unit tests pass; no device/performance/accessibility validation

---

## Recommendation

**Do not approve Phase 2 start** until:

1. **Minimum Viable Test Suite** passes on real device:
   - [ ] P1-DATA: Account-scoped SQLite with multi-account test
   - [ ] P0-MSG: Crash simulation + reconciliation persistence test
   - [ ] P0-CALL: Cross-channel audio leak test
   - [ ] B2: Media upload → display integration test
   - [ ] B3: Chat list sync integration test

2. **Performance Baseline** established:
   - [ ] 60fps map rendering with 500 markers (real device)
   - [ ] <100ms outbox processing latency
   - [ ] <50ms SQLite query p95

3. **Security Validation** complete:
   - [ ] Adversarial privacy test suite (ghost mode, block, coarse location)
   - [ ] Token persistence audit on device

---

*End of Test Coverage Report*