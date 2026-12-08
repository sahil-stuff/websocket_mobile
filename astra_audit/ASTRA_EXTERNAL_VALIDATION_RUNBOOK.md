# ASTRA External Validation Execution Runbook (`BLK-01`, `BLK-03`, `BLK-02`)

**Prepared:** 2026-12-08  
**Governance:** Zero secrets in chat/files/logs. Zero `git push`, deploy, or release without explicit Product Owner authorization.

---

## 1. `BLK-01` — MongoDB Atlas Credential Rotation & Secret Verification
- **Owner:** Product Owner / Operations
- **Prerequisites:** MongoDB Atlas Console admin access; Render / staging dashboard secret access.
- **Acceptance Criteria:**
  1. New password generated and applied to the Atlas DB user.
  2. Render production/staging `MONGODB_URI` and local `.env` (gitignored) updated with the new URI.
  3. Old credential fails authentication (`Authentication failed` / exit non-zero).
  4. New credential connects cleanly and `/health` reports database `connected`.
- **Executable Procedure (Never echo or log secrets):**
  ```bash
  # 1. After rotating password in Atlas Console and updating Render/staging env vars:
  # Verify OLD URI is rejected (export OLD_MONGODB_URI and NEW_MONGODB_URI in your shell only):
  node -e "const m=require('mongoose'); m.connect(process.env.OLD_MONGODB_URI).then(()=>{console.error('UNEXPECTED_SUCCESS');process.exit(1)}).catch(()=>console.log('OLD_CREDENTIAL_REJECTED_OK'))"

  # 2. Verify NEW URI connects cleanly:
  node -e "const m=require('mongoose'); m.connect(process.env.NEW_MONGODB_URI).then(async()=>{await m.disconnect();console.log('NEW_CREDENTIAL_OK')}).catch(e=>{console.error(e.message);process.exit(1)})"

  # 3. Verify staging/Render health endpoint:
  curl -sf https://<render-or-staging-host>/health
  ```
- **Current Status:** `READY_FOR_OWNER_EXECUTION` (`BLOCKED_EXTERNAL` — Atlas Console & Render dashboard access required).

---

## 2. `BLK-03` — Staging MongoDB Replica-Set Migration, Transaction & Failover Validation
- **Owner:** Product Owner / SRE
- **Prerequisites:** `BLK-01` complete; staging MongoDB replica-set URI (`STAGING_MONGODB_URI`) and Redis (`STAGING_REDIS_URL`).
- **Acceptance Criteria:**
  1. `W/src/migrations/aliveMapV2.js` executes `--dry-run` with 0 errors, then applies cleanly (`dryRun: false`) with resumable cursor and no legacy collection/index drops.
  2. Multi-node transaction / `LocationCurrent` epoch-guarded upsert preserves monotonicity across primary stepdown.
  3. Server reconnects and drains cleanly within 5s on `SIGTERM`.
- **Executable Procedure:**
  ```bash
  cd /home/shahid/projects/WebSocket

  # 1. Dry-run P1.09 additive migration:
  MONGODB_URI="$STAGING_MONGODB_URI" node -e "const mongoose=require('mongoose'); const {runAliveMapV2Migration}=require('./src/migrations/aliveMapV2'); mongoose.connect(process.env.MONGODB_URI).then(async()=>{console.log(await runAliveMapV2Migration({dryRun:true})); await mongoose.disconnect();})"

  # 2. Apply P1.09 additive migration & sync LocationCurrent indexes:
  MONGODB_URI="$STAGING_MONGODB_URI" node -e "const mongoose=require('mongoose'); const {runAliveMapV2Migration}=require('./src/migrations/aliveMapV2'); mongoose.connect(process.env.MONGODB_URI).then(async()=>{console.log(await runAliveMapV2Migration({dryRun:false})); await mongoose.disconnect();})"

  # 3. Verify replica-set failover (in Atlas/Mongo shell: rs.stepDown(60)) and re-check /health + epoch monotonicity.
  ```
- **Current Status:** `READY_FOR_OWNER_EXECUTION` (`BLOCKED_EXTERNAL` — staging MongoDB replica-set cluster required; `aliveMapV2.js` syntax verified).

---

## 3. `BLK-02` — Physical Android Device Validation (`OnePlus 9R` / `897f17df`)
- **Owner:** QA / Product Owner
- **Prerequisites:** Physical USB Android device (`897f17df` `OnePlus9R_IND` / `LE2101`, Android 14, `com.websocket.app` installed).
- **Automated Smoke Baseline Executed (2026-12-08, `task-1913`):**
  - **Device:** `897f17df` (`LE2101`, Android 14, USB powered, battery 41%).
  - **ADB Reverse:** `tcp:4000 -> tcp:4000`, `tcp:8081 -> tcp:8081`.
  - **Launch:** `com.websocket.app/.MainActivity` via Metro `:8081` (`Status: ok`, `TotalTime: 221ms`, PID `23908`, `mCurrentFocus=Window{5330ed9 u0 com.websocket.app/com.websocket.app.MainActivity}`).
  - **Telemetry:** `0` `FATAL EXCEPTION` / `AndroidRuntime` / `ReactNativeJS` errors; `gps`, `fused`, and `network` location providers active; initial `gfxinfo` `50th: 5ms`, `90th: 32ms` (31 frames).
- **Remaining Interactive Acceptance Criteria (Requires Human Operator on Device):**
  1. **60fps Map Pan/Zoom Profile:** Capture `dumpsys gfxinfo com.websocket.app` after 60s continuous pan/select/filter (`p95 <= 18ms`, `p99 <= 33.3ms`, `<1% frames >50ms`).
  2. **Real GPS Walk & Geofence:** Walk outdoors for 30 minutes with Location tab active; verify smooth marker updates, Ghost Mode immediate removal, and single deduplicated geofence trigger.
  3. **Live P0-CALL & P0-MSG:** Complete two-device audio/video call + background/kill outbox message recovery.
  4. **Battery Profiling:** Compare `adb -s 897f17df shell dumpsys batterystats com.websocket.app` before vs after 30-min foreground walk (`<= 10%` relative energy delta).
- **Executable Procedure:**
  ```bash
  adb -s 897f17df reverse tcp:4000 tcp:4000
  adb -s 897f17df reverse tcp:8081 tcp:8081
  adb -s 897f17df shell dumpsys gfxinfo com.websocket.app reset
  adb -s 897f17df shell dumpsys batterystats --reset
  # Perform 60s map pan/zoom + 30-min GPS walk + live call on device, then capture:
  adb -s 897f17df shell dumpsys gfxinfo com.websocket.app > /tmp/oneplus9r_gfxinfo.txt
  adb -s 897f17df shell dumpsys batterystats com.websocket.app > /tmp/oneplus9r_battery.txt
  ```
- **Current Status:** **Smoke Baseline PASS** (`task-1913`); Interactive 60s GPU / 30-min GPS walk / two-device call / battery profiling **`BLOCKED_EXTERNAL`** (requires human operator physical interaction & second peer device).

