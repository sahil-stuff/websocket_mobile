# ASTRA Defect & Blocker Register

**Updated:** 2026-12-08

---

## 1. External Blockers (`BLOCKED_EXTERNAL` — Owner / Infrastructure Action Required)

| ID | Category | Description | Status | Owner Action Required |
|---|---|---|---|---|
| `BLK-01` | Security / Secrets | Historically exposed MongoDB Atlas credential in Git history requires password rotation in Atlas Console & deployment secret stores (Render, EAS/env). | `BLOCKED_EXTERNAL` | Rotate MongoDB Atlas DB user password in Atlas Console, update Render/deployment `MONGODB_URI`, and verify old password is invalid. |
| `BLK-02` | Hardware QA | No physical USB Android device attached (`adb devices -l` showed only `emulator-5554`). | `BLOCKED_EXTERNAL` | Attach physical Android device over USB and run release/dev-client smoke + GPS/call verification. |
| `BLK-03` | Infrastructure | No staging MongoDB replica-set available locally to verify multi-node transaction/failover & rotated Atlas URI connectivity. | `BLOCKED_EXTERNAL` | Verify connectivity against staging MongoDB replica-set after `BLK-01` rotation. |

---

## 2. Remediated Defects (Closed in Phase D)

| ID | Area | Issue | Resolution | Verification |
|---|---|---|---|---|
| `DEF-01` | `W/src/websocket/businessHandlers.js` | `business:notify_update` allowed any authenticated socket to broadcast `business:updated` without ownership check. | Added `Business.findById(businessId).select('owner')` verification; emits `business:error` on missing/non-owner. | `businessPhaseD.test.js` (2/2 WS tests pass) |
| `DEF-02` | `W/src/services/businessService.js` & `businessController.js` | `updateBusiness`/`deleteBusiness`/`addPromotion` returned `404` on ownership mismatch, lacked duplicate/concurrency guards, and didn't emit `marker:created`/`entity:revoked`. | Added `403` ownership errors, `409` duplicate active listing & `__v` optimistic concurrency guards, and `marker:created` / `business:updated` / `entity:revoked` emissions. | `businessPhaseD.test.js` (5/5 service/controller tests pass) |
| `DEF-03` | `M/src/hooks/map/useMapData.ts` | `All` layer bypassed `getMapDataV2` (missing `channels` & quota waterfall) and dropped `isApproximate`/`coarseRadiusMeters`. | Routed `all` through `getMapDataV2('businesses,groups,channels')` merged with v1 `friends,events`; preserved coarse metadata. | `npx tsc --noEmit` (0 errors) |
| `DEF-04` | `M/src/services/locationApi.ts` & `business.tsx` | Missing `update`/`delete`/`getNearby` client methods and owner edit/delete UI flows. | Added `businessesApi.update`, `delete`, `getNearby` and owner edit/delete actions in `business.tsx`. | `npx tsc --noEmit` (0 errors) |

---

## 3. Known Non-Blocking / Pre-Existing Issues (Tracked)

| ID | Area | Observation | Impact |
|---|---|---|---|
| `OBS-01` | `W/src/tests/security/p0_01_rateLimiting.test.js` | 3/29 tests in section 3 & 8 failed intermittently due to slow live Ethereal SMTP network latency (>4.8s–22s) during OTP send tests. | Pre-existing test harness timing sensitivity; core rate-limit & fail-closed checks (26/29) pass. |
| `OBS-02` | `W` & `W/client` Legacy Suites | 38 legacy `W` suites (e.g., `voice-channel-invitations`, `publicUserApi`, `ludoHandlers`) and 8 legacy `W/client` UI suites fail outside ASTRA scope. | Pre-existing legacy test drift; all 11 ASTRA Backend suites and 6 ASTRA client suites pass. |
| `OBS-03` | `M/tests/test_phase7b4_*` & `test_phase7b5_*` | Direct `tsx` / `node` invocation fails on `react-native/index.js` Flow `typeof` or TS import resolution. | Harness limitation; TypeScript (`tsc --noEmit`) and 13/15 `tsx` suites pass. |

