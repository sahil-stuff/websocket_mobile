# ASTRA `BLK-02` Physical Android Device & Gap-Closure Report (`OnePlus 9R` / `897f17df`)

**Date:** 2026-12-08  
**Device:** Physical USB `OnePlus 9R` (`LE2101`, serial `897f17df`, Android 14, USB powered)  
**App Build:** `app-debug.apk` (`com.websocket.app`) via Metro `:8081` -> local Backend `:4000` (`adb reverse tcp:4000 tcp:4000`, `tcp:8081 tcp:8081`)

---

## 1. Consolidated Acceptance Matrix (A–H)

| Area | Requirement / Scope | Actual Implementation Exercised | Actual Result & Evidence | Status |
|---|---|---|---|---|
| **A. Backend Geofence Regression** | `Notification.js` `type: 'geofence'`, `notificationService.getCategoryForType('geofence')`, enter->dup->exit->re-entry | `W/src/models/Notification.js:48`, `notificationService.js:679`, `geofencingService.js` | Unit: `geofenceAndSocketDisconnect.test.js` (**3/3 PASS**). Live `:4000`: `6` geofence notifications persisted (`GET /api/notifications` 200, 0 `ValidationError`). | **PASS** |
| **B. Socket Listener `MaxListenersExceededWarning`** | Eliminate `11 disconnect listeners` warning without `setMaxListeners` | `W/src/websocket/disconnectRegistry.js` (`WeakMap` + `Set` + `WeakSet`) + 12 WS handlers | Unit: `socket.listenerCount('disconnect') === 1` across 10 cycles x 15 handlers. Live `:4000`: 5 reconnect cycles + physical device sessions -> **`0` `MaxListenersExceededWarning`** in `/tmp/astra_blk02_gap_backend.log`. | **PASS** |
| **C. Messaging (`P0-MSG`)** | Send, ACK, outbox sync, kill/restart persistence | `OnePlus 9R` `Chats` -> `ASTRA User B2` -> `ASTRA_MSG_BLK02` | Rendered `ASTRA_MSG_BLK02` + checkmark; `RECIPIENT_PERSISTED` ACK (`clientMessageId: msg_mxedda6w_emp8dcq`), `[Coordinator] Pending: []`, Backend `[ChatHandlers]` + `[Store-and-Forward] Recipient ACK`. *(2-device peer delivery remains `BLOCKED_EXTERNAL`.)* | **PASS (Single-Device) / BLOCKED (2nd Peer)** |
| **D. Account Isolation & Offline Recovery (`P1-DATA`)** | Account A -> Logout -> Account B, isolated SQLite, offline cold start, reconnect | `sessionLifecycle.ts`, `database.ts`, `axiosClient.ts`, `app/_layout.tsx` | Account A (`app_local_43b7181f229987d1ca4ba54839042d85.db`) -> Sign Out (`io client disconnect`) -> Account B (`app_local_0df89c6484413fcf1c4e72fb5d9f6974.db`, `ASTRA User B2`); offline cold start (`:4000` stopped) preserved token & mounted `ASTRA User B2`. *(Non-blocking QA note: `app/_layout.tsx:70-76` offline DB catch logs only.)* | **PASS** |
| **E. Alive Map Privacy & Ghost Mode** | Ghost Mode visibility enforcement & layer filtering | `PUT /api/location/privacy` (`ghostMode: true`) + `GET /api/location/nearby` | `5_GHOST_MODE=200 visibleToA=false`; layer pills + Ghost Mode toggle on `897f17df` with `0` crashes. | **PASS** |
| **F. Map Performance (`P5`)** | Compositor `gfxinfo` + Leaflet JS frame instrumentation + tile loads + CPU + memory | `LeafletMapView.tsx` (`[LeafletPerf]`, `zoomend` cleanup) + `dumpsys gfxinfo/meminfo` + `top` | `gfxinfo`: `2158` frames, `p95=14ms`, `p99=19ms`, `0` missed vsync; `[LeafletPerf]`: `p50Ms=8.3`, `p95Ms=8.4–16.6`, `tilesLoaded=44`, `tileErrors=0`; `TOTAL PSS=493,764 KB`; `CPU=14.2%`. | **PASS (Indoor/Compositor+JS)** |
| **G. Independent Review** | QA/UX (`45f9d3aa`) & Nemotron (`task-2134`) challenges | `qa-ux-reviewer` (`CONDITIONAL PASS`), `cline` Nemotron (`disconnectRegistry` & `LeafletPerf` `zoomend`) | Nemotron's `zoomend` rAF leak and `disconnectRegistry` `Set`/`WeakSet` re-registration findings fixed & re-verified (`12/12` Jest + `0` `tsc` errors). | **PASS** |
| **External Physical / Infra Gates** | Outdoor 30-min GNSS walk, un-tethered battery delta (`<=10%`), 2-device `P0-CALL`, `BLK-01`, `BLK-03` | External equipment / human walk / Atlas & staging access | Not locally executable with single tethered USB device & local MongoDB. | **BLOCKED_EXTERNAL** |
