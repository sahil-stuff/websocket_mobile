# 5. Phased Implementation and Verification Roadmap

Status: every implementation task below is Planned. This document does not authorize production edits. [Master index](../00_master_plan.md).

## 1. Delivery Rules and Dependency Order

Order: Phase 1 contracts/privacy -> Phase 2 motion -> Phase 3 visual markers -> Phase 4 overlays -> Phase 5 integrated performance/release. Each phase includes its own tests; testing is not deferred until phase 5. UI fixtures can be built against approved schemas, but no live publishing before the phase-1 privacy gate.

Primary owners: backend lead for policy/storage/protocol; frontend lead for web render/state/UI; mobile lead for native permissions/WebView; graphics lead for Three.js; QA for evidence; security/product for consent/retention/action semantics; SRE for rollout/metrics. One person may fill multiple roles, but acceptance ownership remains explicit.

For each task record status, owner, commit/PR, test command, environment, evidence artifact, known limitations and next prerequisite. Never mark Verified from editor diagnostics alone. Proposed evidence root: M/verification/alive-map/{phase}/{run-id}/, with sanitized fixtures and no precise real-user data. Do not create implementation artifacts during the planning task.

## 2. Phase 1: Backend Data and WebSocket Refinements

Goal: one validated, policy-safe ingestion and delivery boundary, backward-compatible rollout, bounded database load.

| ID | Files and operation | Required work | Exit check |
|---|---|---|---|
| P1.01 | READ W/index.js, W/src/websocket/index.js, W/client/src/components/map/v2/MapModal.jsx; MODIFY only after binding confirmed | Backend implementation committed at `2ecc68c5` (`src/websocket/roomConvention.js`). Record server init/shutdown owner, user-room registrations, current map import graph and duplicate renderer resolution. Full package acceptance remains pending: client-side room convention verification in live staging unexecuted. | One diagram ties app entry to exact map host and one authenticated room convention |
| P1.02 | MODIFY W/src/controllers/mapController.js, W/src/routes/map.routes.js, W/src/services/mapDataService.js | Backend implementation committed at `d45b4fb7` (`GET /api/map/data?schemaVersion=2`). Active layers: `businesses`, `groups`, `channels`. Implement bbox validation, bounded layer projections, count completeness and partial failures. Full package acceptance remains pending: mobile and web v2 integration remains pending; P1.03 and deferred privacy-sensitive layers (`events`, `friends`, `userLocation`, `dating`, `stories`) remain unresolved. | Existing v1 consumers unchanged; invalid/anonymous/dense/date-line fixtures pass |
| P1.03 | MODIFY W/src/services/privacyService.js, W/src/services/datingPrivacyService.js, W/src/controllers/locationController.js | Central deny-first policy, precision, revision and durable Ghost acknowledgement | A blocked/ghost user appears in no snapshots/deltas/counts/caches |
| P1.04 | NEW W/src/services/locationIngestionService.js, W/src/services/locationFilterService.js; MODIFY W/src/websocket/locationHandlers.js, W/src/routes/location.js | Unified socket/REST validation, lease/epoch/sequence, filter and token bucket | Duplicate REST/socket sample accepted only once; malformed/spoofed/old epoch rejected |
| P1.05 | NEW W/src/models/LocationCurrent.js, W/src/services/locationPersistenceWorker.js; MODIFY W/src/config/redis.js | Redis latest-state, atomic version comparison, coalesced flush, explicit failure mode | Worker races never regress state; Redis outage preserves privacy and bounded Mongo work |
| P1.06 | NEW W/src/services/mapProjectionService.js; MODIFY W/src/services/realTimeService.js | Shared authorized DTO for REST/deltas, versioned legacy adapter, revocations and scoped subscriptions | Two clients with different audiences cannot receive each other's restricted fields |
| P1.06a | MODIFY W/src/websocket/mapMarkerHandlers.js and W/src/websocket/geofenceHandlers.js | Remove bypasses around central audience policy; reconcile owner-only transitions and verify subject/viewer policy revisions | Global marker broadcasts cannot leak private entities; forged geofence notifications cannot authorize actions |
| P1.07 | MODIFY W/src/services/geofencingService.js; NEW W/src/models/MapOutbox.js, W/src/services/mapOutboxWorker.js, W/src/services/eventActivationService.js | Hysteresis, transition dedupe, durable outbox, event clock lifecycle | Restart/retry produces one user-visible transition; cancelled event cannot reactivate |
| P1.08 | MODIFY W/index.js and W/src/websocket/index.js | Wire worker lifecycle after DB/Redis readiness; leadership/partitioning; shutdown drains | SIGTERM stops accepting work, flushes within 5s budget, leaves recoverable outbox work |
| P1.09 | NEW W/src/migrations/aliveMapV2.js | Resumable additive schema/index/projection migration, dry-run report and version checkpoints | Rehearsal on staging copy; no legacy deletion or unapproved index drop |
| P1.10 | MODIFY W/src/tests/controllers/mapController.test.js, W/src/tests/services/mapDataService.test.js; NEW ingestion/filter tests specified in backend plan | Tests for new behavior and explicit separation from routing legacy expectations | Focused suites green; unrelated baseline failures documented, not silently rewritten |

Candidate model changes for Event, Business, DatingProfile and Geofence must be limited to necessary normalized read projection/revision fields. Inspect actual nested geo fields before migration: an assumed `location.coordinates` path may mean an array rather than a GeoJSON object in a different model. Never point a 2dsphere index at the wrong structure.

### Phase-1 Migration Procedure

1. Inventory existing indexes, schema versions and location consumers; take approved backup/restore evidence in staging. Planning does not perform database operations.
2. Deploy tolerant v2 readers/adapters with all new user-facing flags off. Add validators initially in audit mode, then enforce after existing data is reconciled. Do not silently reject legacy coordinate aliases.
3. Create new current-state collection/indexes under an approved migration. Backfill the latest legitimate location per user in pages of 500 with a persisted resume key; mark backfill epoch below live publisher epochs so live writes always win.
4. Dual-read comparison on internal accounts only: compare normalized, policy-filtered results without logging raw precise coordinates. No second public broadcast stream.
5. Enable Redis ingest and coalesced persistence for an internal cohort. Verify stale/epoch/privacy semantics under multi-node failures.
6. Publish v2 only to negotiated clients. Retain v1 decoder and adapter until supported mobile versions are migrated; removal requires a separate approval.

### Phase-1 Hard Gates

- MongoDB replica-set transaction support and Redis topology/persistence are confirmed, not presumed.
- No unauthorized location delivery in adversarial tests, including privacy change while a delta is queued.
- API map p95 < 300ms warm and < 800ms cold for the launch fixture; ingest ack p95 < 150ms under healthy local-region load. Budgets are targets to verify, not guaranteed production SLOs.
- Coalesced writes follow configured limits; no unbounded queue or per-packet nearby-event scan remains in the common high-frequency path.
- Privacy, claim and RSVP semantics receive security/product sign-off before visual status can imply success.

## 3. Phase 2: Frontend Interpolation and Motion Utilities

Goal: deterministic motion from approved v2 display data, with one render clock and no exact-data leakage.

| ID | Files and operation | Work | Gate |
|---|---|---|---|
| P2.01 | NEW W/client/src/components/map/utils/spatialMath.js | Metric projection, inverse, longitude wrap, heading and origin rebasing | Zero/dateline/high-latitude fixtures |
| P2.02 | NEW W/client/src/components/map/utils/motionEngine.js | Eight-sample buffers, adaptive delay, linear interpolation, Bezier corrections, bounded prediction | Fake-clock 30/60/120Hz equivalence |
| P2.03 | NEW W/client/src/components/map/v3/useAliveMotion.js; MODIFY W/client/src/components/map/v3/useAnimationBudget.js | One scheduler, lifecycle, quality adaptation and handle registry | No RAF or listeners after map unmount; no per-frame global React updates |
| P2.04 | MODIFY W/client/src/components/map/v3/AvatarMarker.jsx | Fix ignored-coordinate memo behavior, consistent hook order and safe display construction before animation | Same entity/new coordinate moves; missing-position transition never violates Hooks |
| P2.05 | MODIFY M/src/hooks/map/useRealTime.ts, M/src/services/locationApi.ts, M/src/components/map/LeafletMapView.tsx | v2 adapter and bounded bridge batches, immediate tombstone purge | Same replay outcomes as web; no 60Hz native bridge chatter |
| P2.06 | MODIFY W3/frontend/src/services/MapEngine.js and W/client/src/services/location3d/MapEngine.js | Same metric axes/clock, Leaflet-to-perspective scale mapping, zoom-derived camera limits, disposal and context-loss fallback | Identical track endpoints, origin rebase without visual jump, city-scale geometry not clipped |
| P2.07 | NEW motionEngine.test.js and interactionGeometry.test.js under W/client/src/components/map/utils/ | Executable numeric fixtures | Prediction cap, ordering, removal and reduced motion all pass |

Avoid creating a publishable shared package prematurely. Initially share protocol fixtures and pure-algorithm contract tests across adapters. If bundlers can consume one existing source without cross-repo coupling, reuse it; otherwise explicitly version the small adapter implementations and require identical fixture outputs. A reusable package is a later decision backed by actual dependency/build constraints.

## 4. Phase 3: Visual Marker and Beacon Redesign

Goal: meaningful category styling without destroying map readability or performance.

| ID | Exact owners | Work and exit condition |
|---|---|---|
| P3.01 | NEW W/client/src/components/map/v3/alive-map-tokens.css; MODIFY W/client/src/components/map/v3/v3-social-presence.css | Implement scoped tokens, stable geometry and semantic states; contrast fixture passes |
| P3.02 | MODIFY W/client/src/components/map/v3/AvatarMarker.jsx and W/client/src/components/map/v3/TieredMarker.jsx | Authorized photos, safe initials, distinct event/deal forms, stale state and capped halos |
| P3.03 | NEW W/client/src/components/map/utils/interactionGeometry.js | Radial targets, safe-rectangle/list fallback and camera offset formula; no target collisions |
| P3.04 | MODIFY W/client/src/components/map/v3/useV3MarkerRenderer.jsx or active .js variant | Bind clustering/spiderfy and hit-testing to registered entity identity; do not maintain two conflicting render paths |
| P3.05 | NEW W/client/src/components/map/utils/basemapStyle.js; MODIFY M/src/components/map/LeafletMapView.tsx | Provider-specific tile transforms, unfiltered labels/UI, licensed attribution; optional vector descriptor kept disabled |
| P3.06 | MODIFY both existing MapEngine.js files listed in P2.06 | Match category palette and camera scale; disable excessive shadows on low quality; verify actual rendered assets |

No vector renderer migration is required for launch. Introducing MapLibre, a new tile provider, or a new geodesic library requires dependency/license/compatibility approval and lockfile updates only during implementation. Do not add custom raw WebGL for effects Three.js already supports.

## 5. Phase 4: Glass UI and Horizon Assembly

Goal: an ergonomic, accessible map with truthful counts and actionable detail.

| ID | Exact owners | Work and exit condition |
|---|---|---|
| P4.01 | NEW W/client/src/components/map/v3/AliveMapOverlay.jsx, useAliveMapState.js | Composition and bounded state; mount once in active host |
| P4.02 | MODIFY W/client/src/components/map/v2/MapModal.jsx; W/client/src/components/map/UniversalMapModal.jsx only where its route needs the same adapter | Wire approved host(s), preserve shell/API compatibility; no duplicate GPS/socket connections |
| P4.03 | NEW W/client/src/components/map/v3/FloatingMapHeader.jsx, CategoryToolbar.jsx | Search cancellation, availability, committed Ghost state and per-layer transitions |
| P4.04 | MODIFY W/client/src/components/map/v3/DiscoverySheet.jsx and v3-discovery-sheet.css; NEW HorizonIntelligenceBar.jsx in same directory | Measured snap points, count grammar, keyboard/focus/drag behavior |
| P4.05 | NEW W/client/src/components/map/v3/QuickDetailDrawer.jsx; NEW W/client/src/components/map/utils/mapActionAdapter.js | One drawer, authorized action adapters, idempotency and error mapping |
| P4.06 | MODIFY M/app/(tabs)/location/index.tsx | Equivalent native gestures/safe areas and permission states; reuse native APIs, not DOM code |
| P4.07 | NEW W/client/src/components/map/v3/AliveMapOverlay.test.jsx | Required journeys, stale-response races, privacy and action states |

Dependencies before P4.05: enumerate existing Connect/RSVP/Claim APIs and verify method, auth, idempotency and error semantics. Do not guess endpoints from labels. If an existing domain action lacks server support, expose its unavailable state and treat enabling it as a separately scoped backend prerequisite; the blueprint does not authorize inventing transactional product logic.

## 6. Phase 5: Testing, Performance and Release

### 6.1 Focused Commands to Run During Implementation

Commands below are proposed execution gates, not commands executed while preparing these plans. Use the repository's installed lockfile/runtime. No package installation is required for the documentation task.

| Working directory | Command | Evidence |
|---|---|---|
| W | npm test -- --runInBand --runTestsByPath src/tests/controllers/mapController.test.js src/tests/services/mapDataService.test.js | Existing controller/service baseline and new v2 cases |
| W | npm test -- --runInBand --runTestsByPath src/tests/services/locationIngestionService.test.js src/tests/services/locationFilterService.test.js | New files after implementation only |
| W/client | npm test -- --run src/components/map/utils/motionEngine.test.js src/components/map/utils/interactionGeometry.test.js src/components/map/v3/AliveMapOverlay.test.jsx | Vitest focused math/UI suite |
| W/client | npm run build | Web production bundle |
| W3/frontend | npm run build | Standalone 3D bundle; no test script was found here |
| M | npx tsc --noEmit | Mobile compile baseline; record pre-existing errors separately |
| M | npx playwright test tests/alive-map.spec.js | Proposed file; wire into existing Playwright config after checking testDir |

Proposed new test owner: M/tests/alive-map.spec.js, reusing M/playwright.config.js and existing browser fixtures. It may target configured web and mobile-web base URLs, but browser tests do not validate native geofence background behavior. Baseline note: the inspected mapController test assumes ORS-first behavior while current controller tries the local engine first; determine current baseline before assigning regressions. Do not rewrite unrelated routing expectations to conceal a failure.

### 6.2 Functional and Adversarial Matrix

| Area | Cases | Required outcome |
|---|---|---|
| Ingestion | Wrong user ID, invalid GeoJSON, 0 coordinates, old seq, new epoch, same update over REST/socket | Reject abuse; accept valid zero; no duplicate side effects |
| GPS | Stationary 5m jitter, slow accumulated walk, 100m outlier, tunnel, 359/1 heading | Stable display; no lost genuine movement; bounded recovery |
| Privacy | Ghost toggled mid-flight, block/unfriend, logout, coarse mode, stale cache, direct room join | No newly unauthorized entity/precise field/count after policy enforcement |
| Snapshot | Fast pan, dateline, truncation, partial service error, refresh race | Latest generation wins; counts/markers use same policy; honest completeness |
| Socket | Duplicate, loss, reordering, 5s outage, queue overflow, reconnect | Monotonic entity state or explicit resnapshot; no stale GPS replay |
| Distributed state | Two publishers, two ingestion nodes, Redis partition, delayed flush, worker restart | One current publisher; no regression; fail-closed public presence |
| Geofence | Edge noise, polygon hole, initial-inside, edit/revision, native+server duplicate | Hysteresis and one deduplicated notification; no invented proof of presence |
| Event/deal | Activation while offline, cancellation, expiry, sold out, duplicate claim | Durable revised state; authoritative inventory/capacity |
| UI | Keyboard, reader, reduced motion, 200% text, RTL, long names, empty/error/offline | All controls usable, no overlap, no false success |
| Lifecycle | Tab hide, route remount x20, WebGL context loss, rotate, native background | No leaked RAF/listeners/resources; safe fallback and fresh resume |

Synthetic deterministic fixtures only in CI. Real-world trace collection requires consent, redaction and retention controls. Never commit precise user journeys as golden test data.

### 6.3 Performance Scenario and Frame Budget

Reference release device: physical Pixel 6 class hardware plus a low-tier Android and one supported iPhone; emulator is useful for functionality, not a GPU/battery performance substitute. Browser matrix: current supported Chrome, Firefox and Safari with recorded versions. Test both cold and warm map loads at 390x844 and 1440x900, plus 320x568 accessibility stress.

Reference scene: 500 authorized points, 200 moving, 8 pulsing, 20 labels, 20 geofences with <=100 vertices each; packets every 2s with 250ms jitter and 1% loss. Dense case: 5,000 eligible server entities represented by bounded aggregates, not 5,000 DOM markers. Capture a 60s pan/select/filter run after warmup, repeat three times.

Frame target at 60Hz: 16.67ms. Initial allocation: socket/store 1ms, motion/culling 2ms, renderer update 3ms, layout/style 2ms, paint/composite/GPU 5ms, reserve 3.67ms. CPU/GPU work overlaps in reality; allocation is a profiling guide, not an additive hardware guarantee. Accept reference p95 frame interval <=18ms, p99 <=33.3ms, and <1% frames >50ms; explicitly label degraded 30fps devices. The nominal target remains 60fps; p95 18ms allows measured jitter, not a promise of locked refresh.

- Main-thread long tasks >50ms: fewer than one per 10s steady state; selection-to-drawer p95 <150ms excluding network detail load.
- Motion preparation and position writes combined p95 <5ms at the reference actor count.
- Memory plateau after warmup and <=10MB retained growth after 20 open/close cycles; investigate slope rather than requiring impossible bit-identical garbage collection.
- Three.js initial budget <=100 draw calls and <=250k visible triangles; instance repeated markers; DPR <=2, lower on adaptive mode. Measure actual GPU cost before treating counts as sufficient.
- Mobile WebView bridge <=5 batches/s; native JS not responsible for every visual frame.
- Battery: compare a 30-minute foreground walk scenario against the current baseline under equal screen/network conditions; target <=10% relative energy increase, not an unmeasured universal battery claim.

### 6.4 Two-Pass Release Verification

Pass A, technical: focused tests, schema validation, explain plans, ordering/expiry math, multi-node failure tests, migration rollback rehearsal, build/typecheck and performance traces. Attach command output with exit status; baseline failures remain visible.

Pass B, experience: screenshots and interaction recordings at all target viewports; inspect text fitting, safe areas, contrast, focus restoration, category meaning and stale/error states. Playwright screenshot checks include meaningful nonblank canvas-pixel variance, expected assets, stable framing, camera interaction and actual position change between replay frames. A nonblank canvas alone is insufficient: assert semantic markers and selectable hit targets. Native background/geofence/permissions require physical-device evidence outside Playwright.

For the planning task, two-pass verification means document consistency/links/math plus a walkthrough against these UI journeys. No UI screenshot or runtime correctness is claimed from Markdown validation.

## 7. Operational Rollout and Rollback

Proposed flags, server-controlled per account/cohort: alive_map_v2, alive_map_motion, alive_map_visuals, alive_map_overlay, alive_map_3d. Privacy enforcement is never a disposable feature flag. Reverting visual or transport features must not restore previously identified unsafe policy bypasses.

Sequence: internal accounts 48h -> 1% 24h -> 10% 48h -> 50% 48h -> 100%, advancing only with gates met and no severe incidents. 3D rolls out separately after 2D stability. During implementation choose exact flag configuration owner from the existing deployment system; proposed fallback NEW W/src/config/aliveMap.js centralizes defaults if no system exists.

Observe low-cardinality metrics: ingest accepted/rejected by reason, ack latency, policy denied, stale drops, current-state flush lag, Redis errors, outbox lag/retries, viewport latency/result limits, subscriptions/connections, bytes per viewer, frame-time histograms and quality tier. Do not put user IDs or coordinates into metric labels.

Rollback triggers: any confirmed unauthorized disclosure immediately disables affected people delivery and starts incident response; >1% map 5xx over 5min, p95 API latency >2x budget for 10min, flush lag >30s for 5min, or materially increased crash rate halts rollout. UI regressions can disable overlays/motion independently. Never roll back a privacy fix to regain frame rate.

Schema rollback is additive: old readers remain supported; disable new readers/writers under controlled drain; retain new projection/outbox for investigation and reconciliation. No DROP/TRUNCATE/history erasure is part of rollback. A separate approved cleanup migration follows the retention window. Mobile store releases cannot be instantly recalled, so server adapters must remain compatible with supported versions.

## 8. Open Gates, Defaults and Completion Ledger

| Decision | Default / required confirmation | Blocks |
|---|---|---|
| Map provider | Existing licensed provider after quota/attribution verification; filter only light tiles | VIS-02 production release |
| Privacy and retention | Coarse dating 250m, k=5 counts, private current 24h, optional history 7d; legal/product/security approval required | People discovery and history enablement |
| Domain actions | Bind existing verified Connect/RSVP/Claim APIs; unavailable if not implemented | Action activation, not map browsing |
| Multi-node topology | Redis coordination + Mongo replica-set transactions required for specified durability | Phase-1 production deployment |
| Active map host | Wrapper imports V2 MapModal; trace route and duplicate hook imports before edit | Correct frontend wiring |
| 3D ownership | Both engine paths retained with explicit adapters; no unreviewed repository merge | 3D opt-in rollout |
| Native background | Supported OS permission policy and physical-device verification | Geofence reliability claims |
| Load target | Initial example 10k publishers / 5k ingests per second; SRE validates real audience/fanout model | Capacity certification |

| Phase | Implementation | Verification |
|---|---|---|
| 1 Backend/contracts | In Progress (P1.01 committed @ `2ecc68c5`; P1.02 committed @ `d45b4fb7`) | Partial (backend unit suites green; client v2 integration, live staging dual-run & P1.03–P1.10 pending) |
| 2 Motion | Planned | Not run |
| 3 Visual markers | Planned | Not run |
| 4 Overlay UI | Planned | Not run |
| 5 Integrated release | Planned | Not run |

Blueprint completeness does not eliminate the need to verify live schemas, route bindings, licensing and product policy. These are explicit measurable prerequisites, not hidden assumptions or claims that the current system already implements the target architecture.