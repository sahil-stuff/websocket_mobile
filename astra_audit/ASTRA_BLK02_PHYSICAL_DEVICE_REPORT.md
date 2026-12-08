# ASTRA `BLK-02` Physical Android Device Validation Report (`OnePlus 9R` / `897f17df`)

**Date:** 2026-12-08  
**Device:** Physical USB `OnePlus 9R` (`LE2101`, serial `897f17df`, Android 14, USB powered)  
**App Build:** `app-debug.apk` (`com.websocket.app`) connected via Metro `:8081` to local Backend `:4000` (`adb reverse tcp:4000 tcp:4000`, `tcp:8081 tcp:8081`)

---

## 1. Requirement-to-Test Traceability Matrix

| Requirement | Actual Implementation Exercised | Test Procedure | Expected Result | Actual Result | Evidence Location | Status | Defects & Remediation |
|---|---|---|---|---|---|---|---|
| `P0-SEC` Auth & Local Backend Routing | `M` Login UI + `FastEndpointProbe` + `W` `/api/auth/login` + Socket.IO JWT | Register `astra_phys_1796713498@example.com`, log in via UI on `897f17df` | `200` login, JWT Socket.IO auth, `[Presence] ONLINE` | Confirmed `[API Config] http://localhost:4000/api`, `WebSocket authentication successful`, `ASTRA Physical QA ● Online` | `task-1962.log`, `/tmp/astra_blk02_backend.log` | **PASS** | Initial run hit release APK pointing to Render; switched to `app-debug.apk` + Metro `:8081` |
| `P1-DATA` Account-Scoped SQLite + WAL | `M/src/core/storage/database.ts` | Login + `am force-stop` + cold relaunch | `app_local_<hash>.db` opened with WAL, session restored without re-login | `[SQLite Database] Initialized account-scoped DB (app_local_43b7181f229987d1ca4ba54839042d85.db) with WAL and metadata identity`, cold launch `802ms`, `ASTRA Physical QA ● Online` | `task-1962.log`, `task-1990.log` | **PASS** | None |
| `P0-MSG` Outbox Sync & Chats Tab | `SocketEventBus` + `Chats` tab | Cold relaunch -> tap `Chats` tab (`324, 2322`) | Socket reconnect triggers outbox/chat sync; Chats UI mounts | `[SocketEventBus] Socket connected/reconnected. Processing pending outbox & chat sync...`, Chats UI (`Messages`, `Groups`) rendered | `task-1990.log` | **PASS (Reconnect & UI)** | Live 2-user message exchange requires 2nd peer device (`BLOCKED_EXTERNAL`) |
| `P1.03–P1.07` GPS Acquisition & Geofence | `LocationManagerService` (`fused`/`network`) -> `W` `locationHandlers` -> `geofencingService` -> `Notification` | Open `Location` tab (`756, 2322`), grant fine/coarse location | Real GPS/fused sample ingested, cached, geofence evaluated without DB error | `incoming location from: network/fused`, `Location updated successfully`, `Location cached`; **caught `ValidationError: type: 'geofence' is not a valid enum value`** | `task-1970.log`, `/tmp/astra_blk02_backend.log` | **PASS (After Fix)** | **Fixed** `W/src/models/Notification.js:48` (`'geofence'` added to `type` enum, committed on `W/main`) |
| `P1.02` & `P4` Map Layers & Ghost Mode | `Ghost Mode` switch (`946, 390`) + layer pills (`340, 560, 800, 122, 662`) | Toggle Ghost Mode ON/OFF; tap Businesses/Groups/Channels/All pills | Zero crashes, WebSocket stays healthy, UI responsive | `0` `FATAL EXCEPTION` / `ReactNativeJS Error`; WebSocket heartbeat active | `task-1985.log`, `/tmp/astra_blk02_logcat.txt` | **PASS** | None |
| `P5` Sustained 60fps Map Pan Telemetry | `LeafletMapView.tsx` WebView (`20` continuous swipes) | `dumpsys gfxinfo reset` -> 20 swipes -> `dumpsys gfxinfo` | `p95 <= 18ms`, `p99 <= 33.3ms`, `0` missed vsync | **`2158` frames**, `50th: 9ms`, `90th: 12ms`, **`95th: 14ms`**, **`99th: 19ms`**, **`Number Missed Vsync: 0`**, `Janky: 3.89%` | `task-1985.log`, `/tmp/astra_blk02_gfxinfo.txt` | **PASS** | None |
| `P5` Outdoor 30-min GPS Walk & Battery | Physical outdoor walk + `dumpsys batterystats` | 30-min outdoor foreground walk vs baseline (`<= 10%` delta) | Requires human outdoor walk | Not executed (stationary USB desk) | `ASTRA_EXTERNAL_VALIDATION_RUNBOOK.md` | **BLOCKED_EXTERNAL** | Requires human outdoor walk |
| `P0-CALL` Live 2-Device Audio/Video Call | WebRTC + `callHandlers.js` | Two physical devices in live call | Audio/video media & teardown | Not executed (only 1 physical device `897f17df` attached) | `ASTRA_EXTERNAL_VALIDATION_RUNBOOK.md` | **BLOCKED_EXTERNAL** | Requires 2nd physical peer device |

---

## 2. Independent Challenge Findings (`qa-ux-reviewer` `684afb20` & `cline` Nemotron `task-2000`)

1. **`Notification.js` Post-Fix E2E Re-Trigger (`684afb20`):**
   - `W/src/models/Notification.js:48` (`'geofence'` enum) passed `validateSync()` (`NOTIFICATION_GEOFENCE_VALID_OK`) and is committed at `W/main` (`2e8af02`). However, `/tmp/astra_blk02_backend.log` did not record a second live geofence-enter after the `12:38:46` restart because `GeofenceEvent` had already set `wasInside=true` for `astra_phys_1796713498`.
2. **Android `gfxinfo` vs Leaflet Internal JS FPS (`task-2000`):**
   - `dumpsys gfxinfo` (`2,158` frames, `p95=14ms`, `p99=19ms`, `0` missed vsync) proves the Android View / WebView compositor meets the 60fps frame budget, but does not directly instrument Leaflet's internal `requestAnimationFrame` JS loop or cold tile decode spikes.
3. **Indoor Fused/Network vs Outdoor GNSS & Battery (`684afb20`, `task-2000`):**
   - Desk testing exercised indoor `fused`/`network` location providers only; outdoor GNSS accuracy, cold-start TTFF, and un-tethered 30-min battery drain (`<= 10%` delta) remain **`BLOCKED_EXTERNAL`**.
4. **Multi-Account & Offline Cold-Start on Physical Device (`684afb20`):**
   - Single-account force-stop restoration passed, while physical-device Account A -> Logout -> Account B switching and airplane-mode offline cold-start remain unexecuted on `897f17df`.
5. **Backend Socket Listener Warning (`684afb20`):**
   - `backend.log` recorded `MaxListenersExceededWarning: 11 disconnect listeners added to [Socket]` (non-blocking, tracked for cleanup).


