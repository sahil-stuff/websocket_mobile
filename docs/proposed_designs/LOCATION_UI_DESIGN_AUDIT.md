# Proposed Astra Location Service UI — Comprehensive Design & Integration Audit

**Branch:** `docs/astra-location-ui-proposal-review` (branched from `feat/mobile-alive-map-p4-ui`)  
**Staged Package:** `docs/proposed_designs/location-service-astra-ui/` (16 files; live `app/` and `src/` untouched)  
**Specs Audited Against:**
1. `astra_plans/visual/01_design_system.md`
2. `astra_plans/ui/03_component_architecture.md`
3. Live `app/(tabs)/location/*`, `src/components/map/*`, `src/hooks/map/*`, `src/services/locationApi.ts`, `src/services/datingApi.ts`, and Backend `W` routes

---

## 1. Executive Summary

The proposed `location-service-astra-ui` package delivers a **clean, dark-first Astra UI** (`#09080f` canvas, `#12111a` surfaces, semantic category tokens, zero-overlap header/sheet/drawer geometry) that directly fixes several visual defects observed in our 2-device E2E QA (`E2E_QA_REPORT.md`), including the `DiscoverySheet` vs `FloatingMapHeader` overlap and the white-on-white Dating Profile modal inputs.

**However, it CANNOT be dropped in blindly.** Doing so would **delete critical existing features** (turn-by-turn voice navigation, IRC chat modal, `backgroundGeofenceService` OS sync, server-side `GET /location/settings` hydration, and 4 privacy controls) and introduce a **new `history.tsx` response-key bug** (`res.data?.history` missed).

---

## 2. File-by-File Mapping & Brutal Challenge

| Proposed File | Lines (Prop vs Live) | Improvements Over Current Code | Lost Functionality / Regressions if Dropped Blindly | API / Prop / Spec Mismatches |
|---|---|---|---|---|
| `src/theme/astraMapTokens.ts` | `71` vs *(new)* | Centralizes `01_design_system.md` tokens (`#09080f`, `#12111a`, `#7c3aed`, `#22d3ee`, `#10b981`, `#f59e0b`, `radiusCard: 8`). | None (additive). | `surface` alpha is `0.92` vs spec `0.88`; no `BlurView` (16/20px); `hotspot` `#f97316` is extra. |
| `src/components/map/FloatingMapHeader.tsx` | `334` vs `208` | Unifies search, Live/Ghost status dot, Ghost switch, GPS recenter, and multi-select `CategoryToolbar` with proper spacing (fixes `DiscoverySheet` overlap). | Removes `GhostModeBanner` full card (replaced by compact switch). | Search in `index.tsx` lacks `250ms` debounce and request-generation cancellation (`03_component_architecture.md §2`). |
| `src/components/map/DiscoverySheet.tsx` | `313` vs `136` | Bottom-anchored `COLLAPSED`/`PEEK`/`HALF` sheet + `HorizonIntelligenceBar` + `People`/`Activity`/`Now`/`Explore` tabs; fixes narrow `QA...` truncation. | None vs current P4 `DiscoverySheet`. | Tap-only `cycleSnap()` (no gesture drag/fling or `FULL` modal snap per `03_component_architecture.md §4`). |
| `src/components/map/QuickDetailDrawer.tsx` | `251` vs `164` | Clean Astra dark card, non-clipped primary/secondary buttons, auto-hides `DiscoverySheet`. | **Loses `IRC CHAT` and `ROUTE FROM` buttons** present in live `QuickDetailDrawer.tsx`. | No UUID idempotency key on RSVP/claim mutations; lacks `loadState` (`loading`/`forbidden`/`offline`). |
| `src/components/map/GhostModeBanner.tsx` | `154` vs `74` | Hydrates from `AsyncStorage` (`PRIVACY_STORAGE_KEY`) and syncs `updatePrivacy`. | None. | Does not hydrate from `GET /location/settings` on mount; hardcodes `fuzzyRadius: 1000`. |
| `src/hooks/map/useMapData.ts` | `179` vs `214` | Surfaces `error` state to `DiscoverySheet` + Retry button; zoom-aware (`latDelta`) cache invalidation. | Minor: simplifies layer normalization. | `bbox` + `v2` works (`200 OK`); `v1` events still hit backend `$geoNear` index error unless `W` adds `2dsphere` on `events.location.coordinates`. |
| `src/hooks/map/useMapState.ts` | `97` vs `154` | Emits normalized `{ location: { latitude, longitude } }` matching `useRealTime.ts`; fail-closed Ghost Mode guard. | **Loses `isBackgroundTracking` / foreground-service options** if any were tracked in `useMapState`. | Reads `AsyncStorage` on every GPS tick (works, though event/listener sync is cleaner). |
| `app/(tabs)/location/_layout.tsx` | `115` vs `71` | Dark Astra sub-tab bar with safe-area padding & scrollable pills (fixes `Geofences`/`Privacy` clipping). | None. | Verify `expo-router` tab route names match all 7 screens (`index`, `events`, `dating`, `business`, `geofences`, `history`, `privacy`). |
| `app/(tabs)/location/index.tsx` | `385` vs `1,982` | Eliminates 1,982-line monolith; zero-overlap layout; clean `QuickDetailDrawer` + `DiscoverySheet` wiring. | **CRITICAL LOSSES:** (1) Turn-by-turn navigation HUD & `speechHelper` voice guidance (`speakText`/`stopSpeech`), (2) In-map IRC chat modal, (3) Saved places (`@saved_places`) & `ROUTE FROM`, (4) Creator edit mode in details modal, (5) `LeafletMapView.tsx` (not in zip, must keep live file). | Search `handleSearchTextChange` fires un-debounced `searchPlaces` on every keystroke; `onSave` only shows a toast without persisting to `AsyncStorage`. |
| `app/(tabs)/location/events.tsx` | `394` vs `438` | Dark Astra cards, real `startTime` formatting, real venue address, RSVP & Create modal. | Minor: removes some category icons/filters if condensed. | Backend `getEvents` requires `2dsphere` index on `events.location.coordinates` in `W`. |
| `app/(tabs)/location/dating.tsx` | `411` vs `496` | Fixes white-on-white `Age`/`Gender` contrast defect in `My Dating Profile` modal; dark photo cards. | Check swipe/match/block/report modal parity against live `496`-line `dating.tsx`. | `GET /api/dating/discovery/feed` currently returns `HTTP 404` on backend `W` (`E2E_QA_REPORT.md`). |
| `app/(tabs)/location/business.tsx` | `247` vs `652` | Debounced search, dark cards, clean create modal. | **Loses interactive map picker / address geocoding** in create modal (falls back to current GPS or `28.6139, 77.209`). | Calls `businessesApi.getNearby` / `getAll` (`200 OK`). |
| `app/(tabs)/location/geofences.tsx` | `178` vs `1,121` | Removes contradictory privacy block from geofences screen. | **CRITICAL LOSS:** Drops `syncBackgroundGeofences` / `stopBackgroundGeofences` (`backgroundGeofenceService.ts`) — native OS geofencing stops working! | Also removes `Clear Location History` shortcut (moved to `history.tsx`). |
| `app/(tabs)/location/history.tsx` | `141` vs `295` | Removes fake San Francisco mock data; adds pull-to-refresh & server clear. | Loses any local/offline history fallback. | **BUG:** Parses `res.data` or `res.data?.data`, **missing `res.data?.history`** (backend `GET /api/location/history` returns `{ success, history, count }`), so list will render empty! |
| `app/(tabs)/location/privacy.tsx` | `192` vs `310` | Clean Astra dark controls for Ghost Mode, fuzzy radius, visibility. | **CRITICAL LOSS:** Drops `GET /location/settings` server hydration on mount AND drops `showDistance`, `trackHistory`, `discoveryEnabled`, `discoveryRadius` controls. | Only reads `AsyncStorage`, causing multi-device privacy drift. |

---

## 3. Recommended Merge / Integration Strategy (Do NOT Drop-In Overwrite)

1. **Adopt Directly (Safe & High Value):**
   - `src/theme/astraMapTokens.ts`
   - `src/components/map/FloatingMapHeader.tsx` + `DiscoverySheet.tsx` (add `250ms` debounce + search generation guard in `index.tsx`)
   - `app/(tabs)/location/_layout.tsx`
   - `app/(tabs)/location/events.tsx` and `app/(tabs)/location/dating.tsx` (after fixing backend `events` `2dsphere` index and `/api/dating/discovery/feed` 404)
2. **Merge Selectively (Preserve Existing Features):**
   - `app/(tabs)/location/index.tsx` + `QuickDetailDrawer.tsx`: Keep live `LeafletMapView.tsx` (P2 lerp + P3 `markercluster`), restore `IRC CHAT`, `ROUTE FROM`, `@saved_places`, and turn-by-turn `isNavigating` + `speechHelper` HUD into a dedicated `NavigationHud.tsx` or inside `index.tsx`.
   - `app/(tabs)/location/geofences.tsx`: Re-attach `syncBackgroundGeofences()` / `stopBackgroundGeofences()` from `src/services/backgroundGeofenceService.ts`.
   - `app/(tabs)/location/privacy.tsx`: Restore `GET /location/settings` hydration on mount and `showDistance` / `trackHistory` / `discoveryEnabled` / `discoveryRadius` toggles.
   - `app/(tabs)/location/history.tsx`: Fix response parsing to `res.data?.history ?? res.data?.data ?? res.data`.
   - `app/(tabs)/location/business.tsx`: Restore map/address picker in create modal.

