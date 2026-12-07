# Alive Map & Location Service: Master Implementation Blueprint

Date: 2026-10-01. Status: architectural proposal; implementation NOT authorized by this document.

## 1. Scope and Reading Order

Deliver one usable, full-viewport social map for authorized people discovery, dating, live events, business deals, geofences, and real-time motion. Keep web Leaflet, mobile Leaflet/WebView, and Three.js as renderers of the same versioned data contract. Do not make the standalone 3D service a second authority for privacy or location.

1. [Visual and spatial design](visual/01_design_system.md): tokens, raster/vector tiles, marker grammar, layout and accessibility.
2. [Motion and interaction](motion/02_motion_interaction.md): coordinates, interpolation, prediction, spiderfy physics, camera behavior.
3. [UI component architecture](ui/03_component_architecture.md): props, state ownership, sheets, search, actions, web/mobile/3D adapters.
4. [Backend and pipeline](backend/04_data_pipeline.md): models, indexes, Redis, filtering, authorization, REST and socket contracts.
5. [Execution and verification](delivery/05_roadmap_verification.md): file-by-file phases, trackable work, tests, performance and rollout gates.

## 2. Repository Path Convention

All implementation paths in these documents are prefixed with an ownership alias, not relative to this document:

| Alias | Absolute repository root |
|---|---|
| W | /home/shahid/projects/WebSocket |
| M | /home/shahid/projects/WebSocket-Mobile |
| W3 | /home/shahid/projects/WebSocket/location-service-3d |

`MODIFY` denotes a verified existing file; `NEW` denotes a proposed file, not code already present. Proposed test files follow the current repo runner after checking its configuration; no new runner is mandated. Markdown is the only artifact created in this task. Do not alter the emulator, runtime settings, databases, or application dependencies while preparing this blueprint.

## 3. Verified Baseline and Limits of Evidence

Source inspection, not runtime certification:

| Existing owner | Observed behavior | Architectural consequence |
|---|---|---|
| W/src/services/mapDataService.js | Parallel layer queries; aliases such as event/events; per-layer failures become empty arrays | Preserve adapters; introduce explicit partial-error metadata and canonical layer names |
| W/src/websocket/locationHandlers.js | Accepts nested lat/lng and legacy flat inputs; updates MongoDB; checks geofences and nearby events per update; checks ghostMode before broadcast | Consolidate ingestion, coalesce writes, keep private processing separate from discovery publication |
| W/src/models/Location.js | GeoJSON Point plus duplicated latitude/longitude; existing 2dsphere, time, discovery and TTL indexes; multiple location types | Do not blindly add a unique user index or delete existing indexes; separate current-state projection from history |
| W/src/config/redis.js | Shared Redis client; connection can fail without stopping the app | Define an explicit degraded mode instead of assuming Redis is always present |
| W/client/src/components/map/v3/AvatarMarker.jsx | Leaflet divIcon; comparator omits position; useEffect appears after a conditional return; string-built HTML uses display values | Add coordinate-update, hook-order and HTML-safety regression gates before visual changes |
| W/client/src/components/map/v3/DiscoverySheet.jsx | Four sheet states and internal tab state; swipe and click behavior | Retain controlled sheet semantics; add accessible keyboard and scroll/drag arbitration |
| W3/frontend/src/services/MapEngine.js | Three.js renderer, OrbitControls, continuous animation, shadows and marker registry | Reuse renderer; cap expensive effects and implement clean lifecycle and context-loss recovery |
| W/client/src/services/location3d/MapEngine.js | Separate engine path exists | Inventory API differences before sharing adapter; do not infer equivalent implementations |
| M/src/components/map/LeafletMapView.tsx | WebView Leaflet implementation with OSM primary tiles and ArcGIS dark fallback | Do not apply a global inversion to already-dark tiles; use provider-specific styling |
| W/src/controllers/mapController.js | getMapData and getRoutePreview exist; routing tries local engine before external providers | Routing exists. Audit road-network validity; a returned polyline is not proof of routability |

Earlier conversation claims of complete correctness, proven OOM causation, fully working geofencing, or nonexistent in-app routing are not certification evidence. A Ghost Mode guard in one handler is not proof that every query, cache, count, and socket path enforces it. This plan requires tests for those boundaries.

## 4. Target Architecture

```mermaid
flowchart LR
  GPS[Device GPS and permission gate] --> ING[Authenticated location ingestion]
  ING --> FILTER[Quality filter and session ordering]
  FILTER --> PRIVATE[Private ephemeral current state]
  PRIVATE --> DURABLE[Coalesced MongoDB projection]
  PRIVATE --> FENCE[Private geofence evaluator]
  PRIVATE --> POLICY[Audience and precision policy]
  POLICY --> SNAP[Authorized viewport snapshot]
  POLICY --> DELTA[Authorized socket deltas]
  SNAP --> STORE[Normalized client entity store]
  DELTA --> STORE
  STORE --> MOTION[One motion clock]
  MOTION --> WEB[Leaflet web adapter]
  MOTION --> MOBILE[Leaflet WebView adapter]
  MOTION --> THREE[Three.js adapter]
  STORE --> UI[Header filters horizon drawer]
```

The REST snapshot and socket deltas use the same policy service and normalized entity shape. A socket room is a routing optimization, never authorization. Only permissioned location is delivered to clients. UI motion must never feed geofence decisions, route guidance, or analytics.

## 5. Decisions and Product Defaults

- Default renderer: 2D. 3D is opt-in, feature-flagged, and automatically falls back on context loss or sustained poor performance.
- Default public experience excludes private people. Dating is adult-only, opt-in, coarse location, and never described as a confirmed match unless a match exists.
- Ghost Mode means hidden from other users, counts, and heatmaps. Private navigation can continue locally. Server geofence/history processing requires separately stated consent; no hidden assumption that Ghost Mode stops all collection.
- Live means server-authorized sample age <= 10 seconds; stale after 10 seconds; remove public people after 30 seconds without accepted refresh. A heartbeat does not make old GPS fresh.
- Location wire units: longitude/latitude degrees; accuracy/distance meters; speed meters/second; time UTC milliseconds; heading clockwise from true north.
- Snapshot limits: 500 point entities total, 100 per requested layer by default, 200 aggregate clusters maximum. Mark truncation explicitly; never present capped counts as complete totals.
- Performance is a measured target, not a claim: 60fps on the reference mid-tier device, explicit 30fps degraded mode, and correctness preserved at either rate.
- GPS plus WebSockets cannot guarantee physical truth, instantaneous delivery, or universal background execution. Fraud checks and platform restrictions remain part of acceptance.

## 6. Requirement Traceability

| ID | Requirement | Specification | Release evidence |
|---|---|---|---|
| VIS-01 | Exact palette, blur, border and halos | Visual sections 1-3 | Token assertions and contrast measurements |
| VIS-02 | Dark raster matrix and vector rules | Visual section 4 | Tile/provider screenshots, attribution and failure tests |
| MOT-01 | Lerp, cubic easing, velocity, dead reckoning | Motion sections 1-4 | Deterministic fake-clock packet tests |
| MOT-02 | Radial spiderfy and camera focus | Motion sections 5-6 | Collision, edge, keyboard and touch tests |
| UI-01 | Header, filters, horizon, drawer | UI sections 2-6 | Responsive end-to-end scenarios |
| DATA-01 | Spatial schemas/indexes and bounded queries | Backend sections 2-3 | Explain plans and migration rehearsal |
| NET-01 | Throttle, payloads, recovery and delivery | Backend sections 4-6 | Two-client and multi-node tests |
| GPS-01 | Drift filter and geofence hysteresis | Backend sections 7-8 | Recorded/synthetic track replay |
| PRIV-01 | Ghost, block, coarse visibility and consent | Backend sections 1, 4-6 | Adversarial privacy tests; zero unauthorized deliveries |
| DEL-01 | File-by-file phases and trackable updates | Delivery sections 1-4 | Reviewable evidence per gate |
| QA-01 | Native/WebGL/60fps verification | Delivery sections 5-7 | Device/browser profiles and screenshots |

## 7. Approval and Completion Rules

Implementation starts only with a new user authorization. Product/security must approve privacy semantics and retention; operations must confirm Redis durability/HA, map-provider license/quotas, and load targets. Defaults are specified in the linked plans so work can be estimated, but approval gates are not silently marked complete.

Each task uses Planned -> In Progress -> Implemented -> Verified, or Blocked with a concrete prerequisite. Verified requires recorded commands, environments, outcomes and artifact paths, not just editor diagnostics. All implementation tasks currently remain Planned. No live API, database, native background, or performance tests were run to author this plan.