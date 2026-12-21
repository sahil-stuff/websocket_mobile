# ASTRA Defect & Blocker Register

**Updated:** 2026-12-21 (P5 Sync)

---

## 1. External Blockers (`BLOCKED_EXTERNAL` — Owner / Infrastructure Action Required)

| ID | Category | Description | Status | Owner Action Required |
|---|---|---|---|---|
| `BLK-01` | Security / Secrets | Historically exposed MongoDB Atlas credential in Git history requires password rotation in Atlas Console & deployment secret stores (Render, EAS/env). | `BLOCKED_EXTERNAL` | Rotate MongoDB Atlas DB user password in Atlas Console, update Render/deployment `MONGODB_URI`, and verify old password is invalid. |
| `BLK-02` | Hardware QA | No physical USB Android device attached (`emulator-5554` & `emulator-5556` verified locally; OnePlus 9R `897f17df` indoor checks passed earlier). | `BLOCKED_EXTERNAL` | Attach OnePlus 9R + 2nd physical device for outdoor 30-min GNSS/battery, multi-stage memory plateau, and physical peer media/audio call QA. |
| `BLK-03` | Infrastructure | Local 3-node `MongoMemoryReplSet` transaction/failover tests (`aliveMapV2.replset.test.js`, 2/2 PASS) passed; staging MongoDB replica-set not available locally. | `BLOCKED_EXTERNAL` | Run `aliveMapV2` migration & failover check against staging MongoDB replica-set after `BLK-01` rotation. |
| `VIS-02` | Map Licensing / Quota | Web (`basemapStyle.js` ArcGIS-first, OSM fallback) and Mobile (`LeafletMapView.tsx` OSM-first, ArcGIS fallback) preserve attribution, but production tile quota/licensing sign-off is open. | `BLOCKED_EXTERNAL` | Obtain commercial/quota sign-off for ArcGIS `World_Dark_Gray_Base` and OSM tile usage before production rollout. |
| `IOS-01` | iOS Platform QA | Host is Linux `x86_64` with no `xcodebuild`/`xcrun`/`pod`; `M/ios/` & `M/app.json` checked structurally only. | `BLOCKED_EXTERNAL` | Run iOS Simulator & physical iPhone verification on macOS/Xcode. |

---

## 2. Remediated Defects (Closed in Phase D)

| ID | Area | Issue | Resolution | Verification |
|---|---|---|---|---|
| `DEF-01` | `W/src/websocket/businessHandlers.js` | `business:notify_update` allowed any authenticated socket to broadcast `business:updated` without ownership check. | Added `Business.findById(businessId).select('owner')` verification; emits `business:error` on missing/non-owner. | `businessPhaseD.test.js` (2/2 WS tests pass) |
| `DEF-02` | `W/src/services/businessService.js` & `businessController.js` | `updateBusiness`/`deleteBusiness`/`addPromotion` returned `404` on ownership mismatch, lacked duplicate/concurrency guards, and didn't emit `marker:created`/`entity:revoked`. | Added `403` ownership errors, `409` duplicate active listing & `__v` optimistic concurrency guards, and `marker:created` / `business:updated` / `entity:revoked` emissions. | `businessPhaseD.test.js` (5/5 service/controller tests pass) |
| `DEF-03` | `M/src/hooks/map/useMapData.ts` | `All` layer bypassed `getMapDataV2` (missing `channels` & quota waterfall) and dropped `isApproximate`/`coarseRadiusMeters`. | Routed `all` through `getMapDataV2('businesses,groups,channels')` merged with v1 `friends,events`; preserved coarse metadata. | `npx tsc --noEmit` (0 errors) |
| `DEF-04` | `M/src/services/locationApi.ts` & `business.tsx` | Missing `update`/`delete`/`getNearby` client methods and owner edit/delete UI flows. | Added `businessesApi.update`, `delete`, `getNearby` and owner edit/delete actions in `business.tsx`. | `npx tsc --noEmit` (0 errors) |
| `DEF-05` | `W/src/controllers/locationController.js`, `discoveryService.js`, `realTimeService.js`, `locationHandlers.js` | New user without `Location` doc failed `PUT /api/location/privacy` with HTTP 500; partial-write could leave stale `Location` permissive. | Enforced deny-first `User.locationPrivacy` across all location/discovery/WS consumers and omitted unavailable distances on swipe/match (`W` @ `fe1962c`). | 7/7 backend Jest suites (91/91 PASS) + Nemotron/auditor review + `:4000` live smoke (`200`) |
| `DEF-06` | `W/src/migrations/aliveMapV2.js` | `LocationCurrent` upsert filter `{ user, epoch: { $lte: 0 } }` caused `E11000` when `epoch > 0` existed. | Changed upsert filter to `{ user: loc.user }` with `$setOnInsert` (`W` @ `7bcc5bd`). | `aliveMapV2.replset.test.js` (2/2 PASS on 3-node `MongoMemoryReplSet`) |

---

## 3. Known Non-Blocking / Pre-Existing Issues (Tracked)

| ID | Area | Observation | Impact |
|---|---|---|---|
| `OBS-01` | `W/src/tests/security/p0_01_rateLimiting.test.js` | 3/29 tests in section 3 & 8 failed intermittently due to slow live Ethereal SMTP network latency (>4.8s–22s) during OTP send tests. | Pre-existing test harness timing sensitivity; core rate-limit & fail-closed checks (26/29) pass. |
| `OBS-02` | `W` & `W/client` Legacy Suites | 38 legacy `W` suites (e.g., `voice-channel-invitations`, `publicUserApi`, `ludoHandlers`) and 8 legacy `W/client` UI suites fail outside ASTRA scope. | Pre-existing legacy test drift; all 11 ASTRA Backend suites and 6 ASTRA client suites pass. |
| `OBS-03` | `M/tests/test_phase7b4_*` & `test_phase7b5_*` | **Resolved in P5:** Updated to `require()` after `Module.prototype.require` RN/Expo mocks. | `npx tsx tests/test_phase7b4_media_cache_policy.ts` (**43/43 PASS**) & `test_phase7b5_media_cache_eviction.ts` (**28/28 PASS**). |
| `OBS-04` | `M` Dual-Emulator Calls (`P0-CALL`) | In two-emulator call QA, callee accepted/declined & tore down cleanly, while caller UI (`5554`) stayed on `"Ringing..."` until manual dismiss/End; glare rejection also observed on stale call state (`[CallHandlers] Glare detected`). | Observed in `5554`+`5556` QA (`PARTIAL PASS`); requires follow-up caller-side terminal state sync verification on physical devices. |
| `OBS-05` | `M` Offline Outbox Flush (`P0-MSG`) | Offline message queued locally on `5554` during network loss; initial 13s post-reconnect window did not auto-flush `OutboxService`, flushing after reconnect/relaunch. | Observed in `5554`+`5556` QA (`PARTIAL PASS`). |
| `OBS-06` | `M` Alive Map Overlay Spacing (`Workstream B`) | **Resolved in Slice 2 / P3:** `FloatingMapHeader` + `DiscoverySheet` + `ASTRA_MAP` dark UI eliminated pill/chip overlap and clipped drawers on `897f17df` and `emulator-5554`. | Verified via live `Pixel_6` & `897f17df` screenshots and Playwright E2E (**3/3 PASS**). |

