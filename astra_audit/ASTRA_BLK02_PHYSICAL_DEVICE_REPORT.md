# ASTRA `BLK-02` Final Evidence Challenge & Acceptance Closure

**Date:** 2026-12-08  
**Tested Commits:**
- Backend (`W`): `main` @ `2a84b77204e4eb562a98496463b5ad19835818e4`
- Mobile (`M`): `master` @ `9d09ccd27621ca76d632111c726de571a75e4569` (docs updated on `master` only)

---

## 1. Account Isolation (`P1-DATA` — PASS)
- **Automated Verification at `9d09ccd2`:** `npx tsx tests/test_p1_data_account_isolation.ts` (**PASS**), `test_p0_msg_outbox_reliability.ts` (**PASS**), `test_p0_msg_crash_recovery.ts` (**PASS**), `test_p0_sec_auth_security.ts` (**PASS**).
- **Physical Device (`OnePlus 9R` / `897f17df`):**
  - Account A (`ASTRA Physical QA`) -> `app_local_43b7181f229987d1ca4ba54839042d85.db` -> Sign Out (`io client disconnect`) -> Account B (`ASTRA User B2`) -> `app_local_0df89c6484413fcf1c4e72fb5d9f6974.db`.
  - Offline cold start (`:4000` stopped): preserved token (`[AppInitializer] Network error during session restore, preserving token`) and hydrated `ASTRA User B2` with zero Account A exposure.

## 2. Messaging & Idempotency (`P0-MSG` — PASS Single-Device / BLOCKED_EXTERNAL 2-Device Peer)
- **Physical Device Trace:** `OnePlus 9R` sent `ASTRA_MSG_BLK02` (`clientMessageId: msg_mxedda6w_emp8dcq`) -> Backend `[ChatHandlers]` processed -> `[Store-and-Forward] Recipient ACK` -> Mobile `RECIPIENT_PERSISTED` ACK & `[Coordinator] Pending: []`.
- **Backend Idempotency at `2a84b77`:** Two `POST /api/messages` calls with identical `clientMessageId` returned `201`/`201` with **`dbCount=1`** in MongoDB.
- **Distinction:** Server persistence & ACK are verified; live 2-device recipient delivery remains **`BLOCKED_EXTERNAL`** (requires 2nd physical peer device).

## 3. Ghost Mode & Location Privacy (`PRIV-01` — PASS)
- `PUT /api/location/privacy` (`{ ghostMode: true }`) -> `200`; `GET /api/location/nearby` (`inNearby=false`), `GET /api/location/user/:id` (`altUserLocStatus=404`), and post-reconnect `GET /api/location/nearby` (`inNearby=false`).
- Backend `aliveMapPhase1.test.js` & `mapDataService.test.js` (**PASS** at `2a84b77`) cover deny-first policy & default-deny behavior.

## 4. Disconnect Registry Architecture (`W/src/websocket/disconnectRegistry.js` — PASS)
- `grep -rn "socket.on('disconnect'" src/websocket/` confirms ONLY `index.js:389` and `disconnectRegistry.js:44` register `disconnect` directly; all 12 handler modules use `registerDisconnectHandler`.
- Direct verification on `2a84b77`: duplicate registration on `s1` (`LISTENER_COUNTS 1 1`), isolated exactly-once execution (`c1=1 c2=0 postCleanupListeners=0`), and clean re-registration on the same socket instance (`REREGISTER_LISTENER_COUNT 1`, `c1=2 c2=0`).

## 5. Physical-Device Performance & Memory (`P5`)
- **Measured on `OnePlus 9R` (`897f17df`):** `gfxinfo` `2,158` frames (`p95=14ms`, `p99=19ms`, `0` missed vsync); `[LeafletPerf]` `p50Ms=8.3`, `p95Ms=8.4–16.6`, `tilesLoaded=44`, `tileErrors=0`; `CPU=14.2%`; `TOTAL PSS=493,764 KB` (~482 MB, comparable to `emulator-5554` `492,953 KB` baseline).
- **Comparative Multi-Stage Memory Plateau on `897f17df`:** **`BLOCKED_EXTERNAL`** (`897f17df` was disconnected over USB before multi-stage idle/pan/nav memory sampling could be re-run).

## 6. Final-HEAD Regression Summary
- **Backend (`2a84b77`):** `8/8` ASTRA Jest suites (**125/125 tests PASS** in 6.18s: `geofenceAndSocketDisconnect`, `businessPhaseD`, `aliveMapPhase1`, `mapDataService`, `p0_01_otpLogging`, `p0_01_redisStartup`, `callHandlers.p0`, `p1_01_roomConvention`).
- **Mobile (`9d09ccd2`):** `npx tsc --noEmit` (**0** errors) + `5/5` core suites (`test_p1_data_account_isolation`, `test_p0_msg_outbox_reliability`, `test_p0_msg_crash_recovery`, `test_p0_sec_auth_security`, `test_mobile_alive_map_parity`) **PASS**.

## 7. Independent Review Artefacts
- `qa-ux-reviewer` (`45f9d3aa`): **`CONDITIONAL PASS`** — verified `Notification.js:48`, `notificationService.js:679`, `geofencingService.js`, `disconnectRegistry.js`, `sessionLifecycle.ts`, `database.ts`, `axiosClient.ts`, `app/_layout.tsx`; noted minor non-blocking offline DB catch fallback in `app/_layout.tsx:70-76`.
- `cline` Nemotron (`task-2134`): Flagged `zoomend` rAF leak in `LeafletMapView.tsx` and `WeakSet`/`Set` re-registration edge case in `disconnectRegistry.js` — both remediated and verified in `2a84b77` & `9d09ccd2`.

## 8. Remaining External Gates (`BLOCKED_EXTERNAL`)
- `BLK-01`: MongoDB Atlas credential rotation & Render/staging secret updates.
- `BLK-03`: Staging MongoDB replica-set migration, transaction & failover validation.
- `BLK-02` External Items: Re-attach `OnePlus 9R` (`897f17df`) for comparative multi-stage memory plateau + outdoor 30-min GNSS/battery walk, and 2nd physical peer device for live 2-device `P0-CALL` & `P0-MSG` delivery.
