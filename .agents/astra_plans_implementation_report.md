# Astra Plan: Complete Implementation & Execution Report

**Date**: 2026-10-15 (Updated: 2026-11-09)  
**Scope**: Strictly derived from [**`astra_plans`**](file:///home/shahid/projects/WebSocket-Mobile/astra_plans)  
**Target Repositories**: 
- `W`: `/home/shahid/projects/WebSocket` (Backend & Web)
- `M`: `/home/shahid/projects/WebSocket-Mobile` (Mobile Client)
- `W3`: `/home/shahid/projects/WebSocket/location-service-3d` (Three.js Service)

---

## 🌟 Executive Status & Interim Maintenance Addendum (November 2026)

> [!NOTE]
> **Interim Maintenance Status**: A comprehensive source-level audit identified critical enterprise reliability issues across the core messaging, media delivery, navigation, and map layers (hardcoded double checkmarks, backend static upload 404s, chat list preview desynchronization, home route errors, and geospatial coordinate fabrication). By user directive, active implementation of Astra Stage 1 / Stage 2 is temporarily gated while these foundational fixes are applied and verified.

### Summary of Completed Astra Foundation Work
- **Phase 5B Mobile Durable Outbox**: Implemented in `src/services/outboxService.ts` and `src/core/storage/database.ts` with atomic SQLite insertion (`saveOutboundMessageAtomic`), transaction rollback protection, and retry backoff. Verified with 100% pass rate in `tests/test_phase5b_mobile_outbox.ts` (20/20 tests passed).
- **SQLite Local Data Layer**: `initDatabase()` initializes WAL mode, foreign keys, and tables for `messages`, `message_outbox`, `conversations`, and `media_cache_records`.
- **Local Chat History & Migration Coordinator**: Built in `src/services/localChatHistoryService.ts` and `src/services/chatMigrationCoordinator.ts`.
- **Background Geofencing**: Built in `src/services/nativeGeofenceModule.ts` and `src/services/backgroundGeofenceService.ts`.
- **Initial Alive Map Scaffolding**: Leaflet WebView bridge initialized in `src/components/map/LeafletMapView.tsx` with category markers and location tracking hooks (`useMapState`, `useMapData`, `useRealTime`).

### Pending Astra Implementation Milestones (Resuming Post-Fixes)
1. **Phase 2 (Stage 1 Backend)**: Deploy Unified Location Ingestion (`locationIngestionService.js`), Redis ephemeral latest-state cache (`loc:user:{id}`), write coalescing worker flushes to MongoDB `LocationCurrent`, and Deny-First privacy engine (`privacyService.js`).
2. **Phase 3 (Client Motion Dynamics Engine)**: Local Tangent Plane metric Cartesian projection (`src/utils/map/spatialMath.ts`), 8-sample sliding ring buffer with cubic Hermite spline interpolation (`src/utils/map/motionEngine.ts`), and WebView bridge throttling ($\le 5$ batches/sec).
3. **Phase 4 (Visual System & Spiderfy)**: Dark CartoDB/ArcGIS basemap styling, Radial Spiderfy dispersal math (`src/utils/map/spiderfyGeometry.ts`) for overlapping cluster expansion.
4. **Phase 5 (Glass UI Overlays)**: Floating header with 1-tap Ghost Mode switch, multi-snap gesture `DiscoverySheet`, and `QuickDetailDrawer`.

---

## 1. Executive Summary

The **Astra Plan** is composed of two unified blueprints:
1. **[The Alive Map & Location Service Master Blueprint](file:///home/shahid/projects/WebSocket-Mobile/astra_plans/00_master_plan.md)**: A production-grade, privacy-first real-time spatial engine for people discovery, dating, live events, business deals, and geofences.
2. **[The Application Improvement Portfolio](file:///home/shahid/projects/WebSocket-Mobile/astra_plans/application_improvements/00_improvement_portfolio.md)**: Foundational P0/P1 reliability, security, and data integrity fixes across session storage, SQLite outbox, and WebRTC calls.

```mermaid
flowchart TD
    subgraph Foundation ["0. Application Hardening Portfolio"]
        SEC["Session Security & Isolated Storage"]
        OUT["Durable SQLite Outbox & Retries"]
        RTC["WebRTC Call Isolation & Teardown"]
    end

    subgraph Backend ["1. Backend & Pipeline (WebSocket Repo)"]
        ING["Unified Socket & REST Ingestion"]
        PRIV["Deny-First Policy & Coarse Fuzzing"]
        REDIS["Redis Ephemeral Cache & Write Coalescing"]
        TOMB["Atomic Ghost Mode & Tombstone Broadcasts"]
    end

    subgraph Motion ["2. Motion & Spatial Engine"]
        PROJ["Metric Tangent Plane Projection"]
        LERP["8-Sample Window & Cubic Lerp"]
        DEAD["Velocity Dead-Reckoning"]
        THROT["WebView Native Bridge Throttling (&le;5/s)"]
    end

    subgraph VisualUI ["3. Visual Markers & Glass UI"]
        TOK["Dark Theme Tokens & Base Maps"]
        SPIDER["Radial Spiderfy Pin Dispersal"]
        HEAD["FloatingMapHeader & Quick Ghost Toggle"]
        SHEET["DiscoverySheet & Virtualized Tabs"]
        DRAW["QuickDetailDrawer & Idempotent Actions"]
    end

    Foundation --> Backend
    Backend --> Motion
    Motion --> VisualUI
```

---

## 2. What We Have To Do (Requirements Breakdown)

Derived strictly from the 7 documents in [`astra_plans`](file:///home/shahid/projects/WebSocket-Mobile/astra_plans):

### A. Application Improvement Portfolio Requirements
*Source: [`application_improvements/00_improvement_portfolio.md`](file:///home/shahid/projects/WebSocket-Mobile/astra_plans/application_improvements/00_improvement_portfolio.md)*

| ID | Domain | Requirement | Specific Problem in Current Code |
| :--- | :--- | :--- | :--- |
| **P0-SEC** | **Session Security** | Move credentials out of persisted Redux storage; coordinate logout across accounts. | `AsyncStorage` persists raw auth tokens via Redux whitelist in `authSlice.ts`. Unhandled 401 refresh queues can freeze network requests. |
| **P0-MSG** | **Message Delivery** | Durable outbox retry with rejection recovery; idempotent server mutation. | Ack callback in `outboxService.ts` fires before SQLite write completes; unhandled promise rejections cause stuck messages. |
| **P0-CALL** | **Call Isolation** | Strict session match predicate; deterministic audio/peer teardown. | `isCallMatch` in `useCallManager.ts` loosely matches any incoming signal once a call ID is active, causing audio cross-talk. |
| **P1-DATA** | **Data Integrity** | Account-scoped local storage and media cleanup. | Multi-user logins share the same local SQLite database path without isolation. |

---

### B. Alive Map & Location Service Requirements
*Source: [`00_master_plan.md`](file:///home/shahid/projects/WebSocket-Mobile/astra_plans/00_master_plan.md), [`backend/04_data_pipeline.md`](file:///home/shahid/projects/WebSocket-Mobile/astra_plans/backend/04_data_pipeline.md), [`motion/02_motion_interaction.md`](file:///home/shahid/projects/WebSocket-Mobile/astra_plans/motion/02_motion_interaction.md), [`visual/01_design_system.md`](file:///home/shahid/projects/WebSocket-Mobile/astra_plans/visual/01_design_system.md), [`ui/03_component_architecture.md`](file:///home/shahid/projects/WebSocket-Mobile/astra_plans/ui/03_component_architecture.md)*

1. **Authority, Consent & Privacy Invariants (PRIV-01)**:
   - **Deny-First Precedence**: `blocked -> Ghost/nobody -> expired consent -> domain eligibility -> explicit audience -> precision -> field projection`.
   - **Atomic Ghost Mode**: Activating Ghost Mode must synchronously revoke public Redis keys and dispatch `location:removed` tombstones to all current subscribers.
   - **Dating Privacy**: Coarse 250m metric grid cell center; refresh $\le 1$ per 60s; never broadcast exact heading, velocity, or raw distance.
   - **Crowd Counts**: Suppress hotspot/dating counts when $k < 5$; round down to multiples of 5 to prevent spatial differencing attacks.

2. **Backend Data Pipeline & Write Coalescing (DATA-01, NET-01)**:
   - Unified validation across REST (`POST /api/location/update`) and Socket (`location:update`).
   - Ephemeral latest-state cached in Redis (`loc:user:{id}`); worker flushes coalesced writes to MongoDB (`LocationCurrent` collection) on an adaptive cycle (e.g., 5s).
   - Eliminates per-packet database queries and high-frequency nearby-event scans.

3. **Motion Dynamics & Smooth Rendering (MOT-01)**:
   - **Local Tangent Projection**: Transform WGS84 $(\phi, \lambda)$ into metric Cartesian meters $(x, y)$ around a local tangent origin $(\phi_0, \lambda_0)$ for zero-distortion interpolation:
     $$x = R\cos\phi_0 \cdot \operatorname{wrap}(\lambda - \lambda_0), \quad y = R(\phi - \phi_0), \quad R = 6371008.8\text{ m}$$
   - **Sliding Buffer**: 8 accepted samples or 10s window; discard older epochs and duplicate sequence numbers.
   - **Adaptive Delay**: $D = \operatorname{clamp}(\text{p95 arrival interval} + 200\text{ms}, 2200\text{ms}, 4000\text{ms})$.
   - **Cubic Interpolation & Dead Reckoning**: Smooth velocity integration over time $t_r = t_{\text{server}} - D$.

4. **Visual Grammar & Spiderfy Clustering (VIS-01, MOT-02)**:
   - Dark theme canvas (`#09080f`), glassy tinted surfaces (`rgba(18, 17, 26, 0.88)`), high-contrast borders (`rgba(221, 214, 254, 0.16)`).
   - Radial Spiderfy: Overlapping markers disperse in a radial ring with collision-free hit targets when tapped.

5. **Glass UI & Horizon Assembly (UI-01)**:
   - Single mounting overlay (`AliveMapOverlay`) hosting:
     - `FloatingMapHeader`: Autocomplete search, availability status, instant Ghost Mode toggle, GPS recenter.
     - `CategoryToolbar`: Quick layer filters (Hotspots, Dating, Events, Deals).
     - `DiscoverySheet` & `HorizonIntelligenceBar`: Multi-snap bottom sheet with virtualized tabs (People, Activity, Now, Explore).
     - `QuickDetailDrawer`: Idempotent action drawer for Connect, RSVP, and Claim actions.

---

## 3. How We Would Do That (Implementation Methodology)

We execute strictly against the phased delivery roadmap in [**`delivery/05_roadmap_verification.md`**](file:///home/shahid/projects/WebSocket-Mobile/astra_plans/delivery/05_roadmap_verification.md).

### Phase 1: P0 Mobile Stability & Security (Immediate)
*Goal: Fix compilation blockers, sanitize token persistence, and isolate state before receiving high-frequency location data.*

1. **Compilation Resolution**:
   - `src/core/api/uploadMedia.ts`: Fix import to use `prepareLocalMedia` from `mediaManager`.
   - `src/core/storage/fileManager.ts`: Fix `makeDirectoryAsync` options to match Expo SDK 51 signatures.
   - `src/features/chat/chatSlice.ts`: Add typed properties for `mediaId` and `contentHash`.
2. **Session Security & Storage Isolation**:
   - `src/features/auth/authSlice.ts`: Strip `token` and `refreshToken` from the Redux Persist whitelist. Store credentials in `expo-secure-store`.
   - `src/core/api/axiosClient.ts`: Add timeout to refresh calls; drain `failedQueue` with rejection if refresh fails; prevent retrying non-idempotent POST requests.
3. **Outbox Reliability**:
   - `src/services/outboxService.ts`: Ensure transaction callbacks settle only after SQLite `INSERT`/`UPDATE` resolves; catch rejections cleanly.
4. **Call Signaling**:
   - `src/hooks/useCallManager.ts`: Refactor `isCallMatch` to require exact match on `callId` or active `channelId`.

---

### Phase 2: Backend Data Pipeline & v2 Contracts
*Goal: Deploy the deny-first privacy engine and high-efficiency Redis coalescing on the backend (`WebSocket`).*

1. **Location Ingestion Service** (`NEW W/src/services/locationIngestionService.js`):
   - Single ingestion validator for REST and Socket.
   - Monotonic sequence checks, epoch validation, and rate-limiting.
2. **Privacy Service Hardening** (`MODIFY W/src/services/privacyService.js` & `datingPrivacyService.js`):
   - Implement coarse 250m metric grid rounding for dating profiles.
   - Implement $k \ge 5$ thresholding for crowd and hotspot counts.
3. **Latest-State Projection & Coalescing** (`NEW W/src/models/LocationCurrent.js` & `locationPersistenceWorker.js`):
   - Write latest position to Redis `loc:user:{id}` with atomic revision checks.
   - Background worker flushes dirty records to MongoDB every 5 seconds.
4. **Atomic Ghost Mode**:
   - `MODIFY W/src/websocket/locationHandlers.js`: When Ghost Mode is set, immediately delete Redis keys and emit `location:removed` to the room.

---

### Phase 3: Client Motion Dynamics & Smoothing Engine
*Goal: Transform jumpy 2-second GPS markers into 60fps fluid motion inside mobile Leaflet.*

1. **Spatial Math Utility** (`NEW M/src/utils/map/spatialMath.ts`):
   - Implement WGS84 to metric tangent plane and inverse projection.
2. **Interpolation Engine** (`NEW M/src/utils/map/motionEngine.ts`):
   - Maintain 8-sample sliding ring buffer per active entity.
   - Evaluate cubic Hermite spline interpolation at render clock $t_r = t_{\text{clock}} - D$.
   - Apply bounded linear extrapolation up to 3 seconds if packets drop.
3. **WebView Leaflet Bridge Throttling** (`MODIFY M/src/components/map/LeafletMapView.tsx`):
   - Send entity deltas across the React Native WebView bridge in batched payloads at $\le 5$ batches/sec.
   - Run the interpolation and marker animation loop strictly inside the WebView's native `requestAnimationFrame` loop to keep the React Native JS thread completely unblocked.

---

### Phase 4: Visual System & Radial Spiderfy
*Goal: Dark theme tokens, distinct category beacons, and overlapping cluster dispersal.*

1. **Design Tokens & Dark Basemap** (`MODIFY M/src/components/map/LeafletMapView.tsx`):
   - Apply dark canvas `#09080f` and CartoDB Dark Matter / ArcGIS fallback tiles with licensed attribution.
2. **Radial Spiderfy Math** (`NEW M/src/utils/map/spiderfyGeometry.ts`):
   - For $N$ overlapping pins within radius $R_{\text{detect}} = 25\text{px}$:
     $$\theta_i = \frac{2\pi \cdot i}{N}, \quad r = R_{\text{base}} + 10\sqrt{N}$$
     $$\Delta x_i = r \cos\theta_i, \quad \Delta y_i = r \sin\theta_i$$
   - Disperse markers along the radial ring with SVG connecting legs and touch-accessible bounding boxes.

---

### Phase 5: Glass UI Overlays & Component Assembly
*Goal: Ergonomic spatial controls and bottom sheet.*

1. **Header & Category Bar** (`app/(tabs)/location/index.tsx`):
   - Mount floating header with search input, 1-tap Ghost Mode switch, and GPS recenter.
   - Mount horizontal category pills (Hotspots, Dating, Events, Deals).
2. **DiscoverySheet**:
   - Gesture-driven bottom sheet with 3 snap points (minimized, half, expanded).
   - Virtualized lists for People, Activity, and Explore tabs.
3. **QuickDetailDrawer**:
   - Single active entity preview card with idempotent Connect/RSVP buttons.

---

## 4. Verification & Testing Protocol

Every milestone requires passing the **2-Pass Verification Protocol**:

```mermaid
flowchart LR
    A["Pass A: Technical Verification"] --> B["Pass B: Experience & Performance"]
    A -->|"Fail"| FIXA["Fix Logic / Schema"]
    B -->|"Fail"| FIXB["Fix Layout / FPS"]
    FIXA --> A
    FIXB --> B
    B -->|"Pass"| SHIP["Ship Milestone Release"]
```

* **Pass A (Technical)**:
  - `npx tsc --noEmit` must pass with **0 errors**.
  - Adversarial privacy tests: Verify that a user who enables Ghost Mode receives zero subsequent updates and has no residual location in cache.
  - Outbox failure recovery: Offline queue drained without duplicate delivery upon reconnect.
* **Pass B (Experience & Performance)**:
  - Stable 60fps on reference hardware; explicit 30fps degraded mode on budget devices.
  - Zero memory leaks over 20 sheet open/close or tab-switch cycles.
  - WCAG AA contrast compliance across all text and category markers.

---

## 5. Artifact Reference Ledger

| Plan File | Direct Link | Key Reference in Astra Plans |
| :--- | :--- | :--- |
| Master Blueprint | [`00_master_plan.md`](file:///home/shahid/projects/WebSocket-Mobile/astra_plans/00_master_plan.md) | Architectural invariants, repository aliases, and reading order |
| Design System | [`visual/01_design_system.md`](file:///home/shahid/projects/WebSocket-Mobile/astra_plans/visual/01_design_system.md) | Color tokens, dark tile matrices, marker forms |
| Motion Dynamics | [`motion/02_motion_interaction.md`](file:///home/shahid/projects/WebSocket-Mobile/astra_plans/motion/02_motion_interaction.md) | Tangent projection, lerp math, spiderfy geometry |
| Component Architecture | [`ui/03_component_architecture.md`](file:///home/shahid/projects/WebSocket-Mobile/astra_plans/ui/03_component_architecture.md) | Component hierarchy, sheet snap states, drawer |
| Backend & Pipeline | [`backend/04_data_pipeline.md`](file:///home/shahid/projects/WebSocket-Mobile/astra_plans/backend/04_data_pipeline.md) | Redis caching, coalesced persistence, privacy policy |
| Roadmap & Verification | [`delivery/05_roadmap_verification.md`](file:///home/shahid/projects/WebSocket-Mobile/astra_plans/delivery/05_roadmap_verification.md) | Milestone phases P1 through P5, exit gates |
| App Improvements | [`application_improvements/00_improvement_portfolio.md`](file:///home/shahid/projects/WebSocket-Mobile/astra_plans/application_improvements/00_improvement_portfolio.md) | Session security, outbox reliability, WebRTC isolation |
