# End-to-End (E2E) 2-Device QA & Performance Audit Report

**Date:** 2026-12-18  
**Branch:** `feat/mobile-alive-map-p4-ui` (`72106c90`)  
**Backend:** Local Docker Replica Set (`docker-compose.replica.yml`, `websocket-backend-rs` on `:4001`, `mongo:7.0 rs0`, `redis:7-alpine`)  
**Tunnel:** Live `ngrok` (`https://unobstinate-unsignificative-ressie.ngrok-free.dev` -> `http://localhost:4001`)  
**Devices Tested:**
1. **Physical USB Android:** OnePlus 9R (`LE2101`, serial `897f17df`, logged in as `qa_phone1@local.test`)
2. **Android Studio Emulator:** `Pixel_6` (`emulator-5554`, `swiftshader_indirect`, logged in as `qa_phone2@local.test`)

---

## 1. Executive Pass/Fail Matrix

| Flow / Surface | Physical (`897f17df`) | Emulator (`emulator-5554`) | Verdict | Key Evidence / Notes |
|---|---|---|---|---|
| **Cold Start & Bundle Load** | `778ms` DevLauncher cold launch | `6334ms` DevLauncher cold launch + SystemUI ANR | **PARTIAL** | Physical fast; Emulator slow (`>1.5s`) with initial SystemUI ANR dialog. |
| **Auth & Login over ngrok** | Logged in (`QA Phone 1`) | Logged in (`QA Phone 2`) | **PASS (with UX defect)** | `ngrok-skip-browser-warning` bypassed interstitial cleanly; `FastEndpointProbe` still fires a false warning toast for `:4000`. |
| **Socket.io over ngrok** | Connected | Connected | **PASS** | `SocketClient` connected to `https://unobstinate-unsignificative-ressie.ngrok-free.dev` (`logcat`). |
| **Alive Map (`LeafletMapView`)** | Dark map + `37` tiles (`0` errors), `60fps` WebView (`p50=8.3ms`) | Dark map + seeded `QA Test Cafe` / `QA Test Gym` pins | **PARTIAL (UI Overlap)** | Map & pins render cleanly, **but** `DiscoverySheet` (`2 nearby`) overlaps `All` & `Users` filter chips in `FloatingMapHeader`. |
| **`DiscoverySheet` & `QuickDetailDrawer`** | N/A (only 0-nearby on real GPS in Lajpat Nagar) | Expanded list + opened `QA Test Cafe` drawer | **PARTIAL (UI Defects)** | Drawer width truncates titles to `QA...`; `ROUTE TO` button clipped at right edge of `QuickDetailDrawer`. |
| **GPS Movement (`emu geo fix`)** | N/A | Arrow moved `28.6139,77.2090` -> `28.6160,77.2110` | **PASS** | Live location arrow updated cleanly. |
| **Events Sub-Service** | Rendered `QA Tech Meetup` (`0.3 mi away`) | Not separately captured | **PARTIAL (Data + DB Error)** | Displays `TBD` / `Point` instead of address; backend logs `MongoServerError: unable to find index for $geoNear query` on `events`. |
| **Dating Sub-Service** | Auto-opened `My Dating Profile` modal | Not separately captured | **FAIL (404 + Contrast)** | `GET /api/dating/discovery/feed` returned `HTTP 404`; `Age`/`Gender` inputs have invisible white-on-white borders/text. |
| **Geofences / Privacy Sub-Screens** | Intercepted by Dating modal | Not executed | **NOT EXECUTED** | Blocked by auto-opening Dating profile modal during tab tap sequence. |
| **Chats & Profile Tabs** | Rendered empty Chats & Profile | Rendered empty Chats | **PARTIAL (UI Defects)** | Profile `QA` avatar is half-clipped by white card; Chats empty state says `"No direct found"`. |
| **1:1 Messaging & 2-Device WebRTC Call** | Native `WebRTCModule` initialized | Native `WebRTCModule` initialized | **NOT EXECUTED LIVE** | Seeded QA accounts have `0` friends/conversations; live DM & call not placed (covered by unit tests `7/7` and `3/3`). |

---

## 2. Measured API & Screen Load Latencies + `gfxinfo` Jank

### API Latency Benchmark (`./scripts/run-full-e2e-audit.sh benchmark`)

| Endpoint | Local (`:4001`) | Live `ngrok` | Threshold (`>500ms`) | Status |
|---|---|---|---|---|
| `GET /health` | `HTTP 200` — `0.0027s` (`2.7ms`) | `HTTP 200` — `0.1296s` (`130ms`) | OK | PASS |
| `POST /api/auth/login` | `HTTP 200` — `0.1101s` (`110ms`) | `HTTP 200` — `0.4035s` (`403ms`) | OK | PASS |
| `GET /api/map/data?lat=28.6139&lng=77.2090` | `HTTP 200` — `0.0349s` (`35ms`) | `HTTP 200` — `0.2329s` (`233ms`) | OK | PASS |
| `GET /api/events/nearby?lat=28.6139&lng=77.2090` | `HTTP 200` — `0.0233s` (`23ms`) | `HTTP 200` — `0.1451s` (`145ms`) | OK | PASS |
| `GET /api/businesses` | `HTTP 200` — `0.0101s` (`10ms`) | `HTTP 200` — `0.1266s` (`127ms`) | OK | PASS |
| `GET /api/dating/discovery/feed` | `HTTP 404` — `0.0097s` (`10ms`) | `HTTP 404` — `0.1116s` (`112ms`) | OK (latency) | **FAIL (404)** |

### Android Frame Jank (`adb shell dumpsys gfxinfo com.websocket.app framestats`)

| Device | Screen / Phase | Total Frames | Janky Frames | 90th / 95th / 99th Pct |
|---|---|---|---|---|
| **OnePlus 9R (`897f17df`)** | Home / Login | `644` | `160 (24.84%)` | `23ms / 26ms / 73ms` |
| **OnePlus 9R (`897f17df`)** | Map (`LeafletMapView`) | `1018` | `179 (17.58%)` | `19ms / 25ms / 61ms` |
| **OnePlus 9R (`897f17df`)** | WebView `LeafletPerf` JS | `60` | — | `p50=8.3ms`, `p95=8.4ms` (`0` tile errors) |
| **Pixel_6 Emu (`emulator-5554`)** | Home / Login (`swiftshader`) | `767` | `718 (93.61%)` | `150ms / 250ms / 550ms` |
| **Pixel_6 Emu (`emulator-5554`)** | Map + `geo fix` (`swiftshader`) | `1020` | `937 (91.86%)` | `200ms / 250ms / 550ms` |

---

## 3. UI/UX Defects Found (Observed in Screenshots & UI Dumps)

1. **`DiscoverySheet` overlaps `FloatingMapHeader` filter chips** (`screen_897f17df_map3.png`, `screen_emulator-5554_map3.png`):
   - `2 nearby` pill (`[42,757][345,838]`) sits directly on top of `All` (`[42,748][201,833]`) and `Users` (`[222,748][425,833]`).
2. **`DiscoverySheet` expanded drawer truncates entity titles** (`screen_emulator-5554_discovery.png`):
   - Expanded list items show `QA...` instead of `QA Test Cafe` / `QA Test Gym` due to narrow container sizing.
3. **`QuickDetailDrawer` clips `ROUTE TO` button** (`screen_emulator-5554_detail.png`):
   - Horizontal action bar clips `ROUTE TO` to a thin blue sliver on the right and slightly overlaps the Leaflet attribution bar.
4. **Profile header `QA` avatar clipped** (`screen_897f17df_profile.png`):
   - Bottom half of the `QA` avatar circle is covered by the white profile card, leaving `QA` half-cut-off with a floating green dot.
5. **Dating Profile modal inputs invisible** (`screen_897f17df_dating.png`):
   - `Age *` (`25`) and `Gender` (`other`) fields render white-on-white with no visible border or text contrast.
6. **Home `+ Create Post` FAB overlaps `App Hub` `Communities` icon** (`screen_897f17df_home2.png`, `screen_emulator-5554_home2.png`).
7. **Location sub-tab bar clips `Geofences` & hides `Privacy`** (`screen_897f17df_map3.png`) with no scroll indicator.
8. **LogBox warning toast overlaps bottom tab bar & Login `"Sign Up"` link** (`screen_emulator-5554_ready.png`, `screen_897f17df_home2.png`).
9. **Chats empty state copy** (`screen_897f17df_chats.png`): reads `"No direct found"`.

---

## 4. Runtime, Logcat, & Backend Errors Found

1. **Backend `$geoNear` missing `2dsphere` index on `events`** (`docker logs websocket-backend-rs`):
   ```text
   error: Error in getEvents: error processing query: ns=websocket_chat.events limit=100Tree: $and
       GEONEAR field=location.coordinates maxdist=50000 isNearSphere=0
    planner returned error :: caused by :: unable to find index for $geoNear query
   ```
2. **Dating Discovery `HTTP 404`** (`GET /api/dating/discovery/feed` -> `404` on both local and ngrok).
3. **`FastEndpointProbe` false warning when using `EXPO_PUBLIC_API_BASE_URL` (ngrok)** (`logcat_emulator-5554_login2.txt`):
   ```text
   W/ReactNativeJS: [FastEndpointProbe] Local candidates unreachable (http://10.0.2.2:4000/api). Retaining local dev target: http://10.0.2.2:4000/api
   ```
   `probeAndSelectActiveEndpoint()` probes `CANDIDATE_API_URLS[0]` (`:4000`) instead of `getApiBaseUrl()` (which is set to the ngrok URL).
4. **Push Notifications dev-build warning** (`ui_897f17df_home2.xml`):
   ```text
   java.lang.IllegalStateException: Default FirebaseApp is not initialized in this process com.websocket.app
   ```
5. **Metro Linux `ENOSPC` watcher limit** when running `npx expo start` without `CI=1` (`fs.inotify.max_user_watches=65536` exhausted).

---

## 5. Prioritized Fix List

| Priority | Item | Location |
|---|---|---|
| **P0** | Add `2dsphere` index on `events.location.coordinates` (fixing `$geoNear` `MongoServerError` in `getEvents`). | Backend `W`: `src/models/Event.js` / `scripts/seed-replica-qa.js` |
| **P1** | Move `DiscoverySheet` below `FloatingMapHeader` (`top: ~248` or render inside `FloatingMapHeader` flow) and give expanded drawer `minWidth: 260`. | `src/components/map/DiscoverySheet.tsx` |
| **P1** | Update `probeAndSelectActiveEndpoint()` to skip/target `getApiBaseUrl()` when `EXPO_PUBLIC_API_BASE_URL` is an active ngrok/dev tunnel URL. | `src/core/api/endpoints.ts` |
| **P1** | Fix `GET /api/dating/discovery/feed` 404 (or empty-profile handling) and fix `Age`/`Gender` white-on-white input contrast in Dating Profile modal. | `app/(tabs)/location/dating.tsx` & Backend `W` |
| **P1** | Fix Profile avatar `zIndex`/overflow clipping on `Profile` screen. | `app/(tabs)/profile/` |
| **P1** | Seed friend relationship between `qa_phone1` and `qa_phone2` in `seed-replica-qa.js` so live 1:1 chat + WebRTC call can be placed in 1 tap. | Backend `W`: `scripts/seed-replica-qa.js` |
| **P2** | Make `QuickDetailDrawer` action buttons fit/wrap cleanly without clipping `ROUTE TO`; fix Events card `TBD`/`Point` formatting; change `"No direct found"` to `"No conversations yet"`. | `QuickDetailDrawer.tsx`, `events.tsx`, `chats` |

