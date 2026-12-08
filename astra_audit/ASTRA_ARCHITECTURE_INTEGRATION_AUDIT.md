# ASTRA Architecture & Integration Audit (Phase B)

**Audit Date:** 2026-12-08  
**Integrated Heads Audited:**
- Backend (`W`): `/home/shahid/projects/WebSocket` (`main` @ `489a1e7`)
- Mobile (`M`): `/home/shahid/projects/WebSocket-Mobile` (`master` @ `79d6c626`)
- Auditor: `b9d9fcd2-3c0b-4411-a388-707dd46439d8` (read-only verification)

---

## 1. Cross-Component Contract Verification

### A. Auth & Session Lifecycle
- **Files**: `M/src/core/auth/sessionLifecycle.ts`, `M/src/core/api/axiosClient.ts`, `M/src/core/socket/socketEventBus.ts`, `W/src/websocket/index.js`
- **Verified Contracts**:
  - `activateAccountSession()` validates `accountId` with strict regex, increments `sessionGeneration`, initializes account-scoped SQLite + media cache before dispatching `auth/setCredentials`, and rolls back only its own generation on failure.
  - `performCoordinatedLogout()` / `clearSessionOnRefreshFailure()` drains `WorkerRegistry` via `invalidateAndAwaitWorkers(3000)`, resets `outboxService`, `chatMigrationCoordinator`, and `mediaCacheService`, closes SQLite, disconnects socket, and clears SecureStore tokens.
  - `W/src/websocket/index.js` authenticates handshake JWT, re-validates every 15m, and handles `auth:refresh` (rejecting identity mismatches) or emits `auth:token-expired`.
- **Identified Risks (Non-Blocking / Tracked)**:
  - `axiosClient.ts` maintains a module-local `sessionGeneration` independent of `sessionLifecycle.ts`.
  - `socketEventBus.ts` logs out immediately on `auth:token-expired` rather than attempting HTTP refresh + `auth:refresh`.

### B. SQLite, Outbox & Call Signaling
- **Files**: `M/src/core/storage/database.ts`, `M/src/services/outboxService.ts`, `M/src/hooks/useCallManager.ts`, `W/src/controllers/messageController.js`, `W/src/websocket/callHandlers.js`
- **Verified Contracts**:
  - `database.ts` isolates per-account DBs (`app_local_<sha256_32>.db`), verifies `db_metadata.account_id` on open, serializes operations via `withDbOperation` + `lifecycleMutex`, and checkpoints WAL on close.
  - `outboxService.ts` runs under `registerWorker('outbox:processOutbox', ...)` with `isSessionCurrent` guards, two-stage delivery (`MEDIA_UPLOAD` -> `SOCKET_SEND`), `outbox_reconcile` crash-recovery table, and 8s socket ACK timeout falling back to `POST /api/messages`.
  - `useCallManager.ts` uses `isStrictCallMatch`; `callHandlers.js` enforces `isAuthorizedCallParticipant` across all signaling events, 60s ring timeout, deterministic glare resolution, and 30s disconnect grace period.
- **Identified Risk**:
  - `useCallManager.ts` captures `socketClient.getSocket()` at render time; if socket reconnects without re-render, effect dependencies may not re-bind.

### C. Location & Alive Map
- **Files**: `M/src/hooks/map/useMapData.ts`, `M/src/services/locationApi.ts`, `M/src/components/map/LeafletMapView.tsx`, `M/src/hooks/map/useRealTime.ts`, `W/src/services/mapDataService.js`, `W/src/services/privacyService.js`, `W/src/services/realTimeService.js`, `W/src/websocket/locationHandlers.js`, `W/src/services/locationPersistenceWorker.js`, `W/src/services/mapOutboxWorker.js`
- **Verified Contracts**:
  - `locationHandlers.js` ingests `location:update`, publishes monotonic (`epoch`/`seq`) state to `locationPersistenceWorker.js` (Redis CAS Lua + coalesced `LocationCurrent.bulkWrite` every 2s), checks geofences, and broadcasts via `realTimeService.broadcastLocationUpdate`.
  - `privacyService.evaluateLocationAccess` enforces deny-first policy; `realTimeService` projects coarse coordinates and emits `location:update` to `user:${friendId}` with nested `location` object matching `useRealTime.ts`.
  - `mapOutboxWorker.js` provides deduplicated `MapOutbox` persistence with exponential backoff (max 5 attempts).
- **Contract Mismatches Targeted for Phase D Remediation**:
  1. `useMapData.ts` falls back to v1 `getMapData` when `activeLayer === 'All'` instead of using `getMapDataV2` with `businesses,groups,channels`.
  2. `useMapData.ts` drops `isApproximate` and `coarseRadiusMeters` when normalizing markers, whereas `LeafletMapView.tsx` reads them for dashed styling.
  3. `W/src/controllers/businessController.js` emits `map:marker-created` / `business:created` while `M/src/hooks/map/useRealTime.ts` listens for `marker:created` / `entity:revoked` (and `updateBusiness`/`deleteBusiness` emit no WebSocket events).

---

## 2. P1.02 Audit: Businesses, Groups & Channels

### Existing Capabilities
- **Backend**: `W/src/services/mapDataService.js` (`getMapDataV2` with `bbox`, antimeridian split, quota waterfall `businesses > groups > channels`, `maxTimeMS(2000)`, fail-closed visibility predicates); `business.routes.js`, `group.routes.js`, `voiceChannel.routes.js`.
- **Mobile**: `M/app/(tabs)/location/business.tsx` implements listing (`businessesApi.getAll`), search/category filtering, creation (`businessesApi.create`), and navigation launch.

### P1.02 Gaps Identified for Phase D
1. **Creation / Retrieval**: `business.tsx` lacks a detail modal/view and geo-bounded nearby query (`lat`/`lng`/`radius`).
2. **Updates / Deletion**: `business.tsx` lacks edit/delete flows; `M/src/services/locationApi.ts` (`businessesApi`) lacks `update` and `delete` methods.
3. **Permissions & WebSocket Auth**:
   - `W/src/services/businessService.js` (`updateBusiness`, `deleteBusiness`, `addPromotion`) returns `null`/`false` on ownership mismatch, causing `404` instead of `403` when the business exists but is owned by another user.
   - `W/src/websocket/businessHandlers.js` (`business:notify_update`) allows any authenticated socket to broadcast `business:updated` to `business:${businessId}` without verifying `business.owner === userId`.
4. **Concurrency / Idempotency**: No `Idempotency-Key` / duplicate detection on `createBusiness` and no optimistic concurrency (`__v`) guard on `updateBusiness`.
5. **Cross-User Visibility & Real-Time Consistency**: `updateBusiness` and `deleteBusiness` emit no WebSocket events; `createBusiness` emits `business:created`/`map:marker-created` instead of matching `useRealTime.ts` (`marker:created` / `entity:revoked`), and `useMapData.ts` does not request `channels` in `All` mode.

