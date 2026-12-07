# 4. Backend, Spatial Logic and Real-Time Pipeline

Status: proposed contracts, not deployed behavior. Requirement IDs: DATA-01, NET-01, GPS-01, PRIV-01. [Master index](../00_master_plan.md).

## 1. Authority, Consent and Privacy Invariants

One authenticated ingestion service handles POST updates and socket updates. Derive actor identity from the authenticated session, never userId in the payload. Enforce schema, session ownership, location-lock setting, consent, device-source policy, monotonic ordering and limits before accepting a sample. GPS is untrusted input even after authentication.

Three distinct states:

1. Private measured/filtered position for the owner and explicitly consented geofencing/navigation. Never publish this through a public viewport cache.
2. Viewer-specific display position, precision and permitted actions computed by privacyService plus datingPrivacyService for dating eligibility. Exact sharing requires an explicit allowed audience; accepted friendship alone must not bypass block or privacy settings.
3. Public aggregate activity, generated only from eligible public records and protected against small-count disclosure.

Policy precedence: blocked -> Ghost/nobody -> expired consent -> domain eligibility -> explicit audience -> precision -> field projection. A failure to read authoritative policy denies people delivery. Anonymous map requests return only public events/deals/aggregates; authenticated users do not inherit unrestricted people discovery.

Privacy update increments policyRevision in a durable transaction. Before acknowledgement, suppress publications, invalidate viewer/person cache versions, remove public Redis membership, and enqueue a location:removed tombstone to all prior authorized recipients. Other nodes must validate the current policy revision before dispatching queued frames; revocations outrank coalesced movement. If revocation propagation cannot be confirmed, keep publication suspended and privacy UI pending/error. Already-delivered data cannot be recalled from a malicious client; disclose this limitation rather than promising erasure from others' devices.

Revision scope is explicit: subjectPolicyRevision describes the publishing person's visibility/precision, and viewerPolicyRevision describes the recipient's authorization context, including block and relationship changes. Existing policyRevision is a compatibility alias for subjectPolicyRevision on entity deltas and viewerPolicyRevision on snapshot envelopes; v2 carries both named values when applicable. A relationship mutation invalidates affected viewer contexts even when neither person edits their own privacy settings. Cached audience lists and already-enqueued deliveries must be rechecked against both revisions. A recipient-specific revocation tombstone advances the viewer authorization revision; older queued messages cannot recreate the marker.

Coarse dating default: stable 250m grid cell center computed server-side in a metric projection, update no faster than once per 60s, advertise precision=coarse and a conservative uncertainty radius covering the cell and measurement error. No raw heading, velocity, exact distance, route-to-person, or timestamped path. Use the same coarse cell across viewers to avoid averaging independent random offsets into an exact position. This reduces precision but is not formal differential privacy; repeated boundary observations remain a risk. Ghost removes contribution entirely.

General dating/hotspot counts: release only at k>=5, round down to multiples of 5, refresh on 60s epochs, query fixed spatial cells and limit viewport queries to deter differencing. Empty/suppressed counts are indistinguishable at the public interface. Personal confirmed-match counts may be exact only within the authorized relationship scope. Do not claim thresholding prevents all reidentification.

## 2. Domain Models and Retention

Do not add a unique index on Location.user: the existing model also stores history/static/live records. Preserve current documents and introduce an explicit current-state projection rather than ambiguous get-latest semantics.

| Model/path | Proposed fields / constraints | Retention |
|---|---|---|
| NEW W/src/models/LocationCurrent.js | userId unique; position GeoJSON Point; accuracyM; speedMps/headingDeg nullable; observedAt; receivedAt; sessionEpoch; sequence; policyRevision; filterStateVersion | Private latest projection; expiresAt default receivedAt+24h; configurable only with consent review |
| Existing W/src/models/Location.js | Keep current legacy API/model behavior during migration; write legacy location projection only as needed for compatibility, without duplicating unbounded history | Existing settings respected; explicit backfill plan required |
| Existing W/src/models/Event.js | Normalize read projection to public displayPosition, visibility/status, startsAt/endsAt and revision; map actual schema fields through adapter | Business-owned event lifecycle, not location TTL |
| Existing W/src/models/Business.js | Business display position and public metadata; attach eligible offers through existing domain association | Business-owned lifecycle |
| Existing W/src/models/DatingProfile.js | Read only opt-in eligible profile projection; private location cannot become a raw DTO field | Account/consent policy |
| Existing W/src/models/Geofence.js | Owner/authorized audience, circle or polygon, enabled, revision; max 100 vertices and radius 25m-50km | Until owner deletion/expiry |
| Existing W/src/models/GeofenceEvent.js | Transition ID, fence revision, user, state, observed/processed times, source, idempotency key | Proposed default 30 days; approval gate |

All positions: GeoJSON type Point and coordinates [longitude,latitude], finite numbers, longitude [-180,180], latitude [-90,90]. Reject NaN, strings pretending to be numbers, arrays of wrong length, excessive precision payload abuse and extra unrecognized properties. Zero is valid. Altitude is optional and never used as a privacy substitute.

Do not store GPS samples in an unbounded embedded array. History remains an independent, consent-controlled stream; proposed sampling at most one point per minute and default seven-day retention only after explicit retention approval. No history opt-in means no new history writes. TTL deletion is asynchronous; all reads enforce expiresAt regardless of physical deletion. Account deletion and consent withdrawal require a separately reviewed deletion workflow, not a TTL-only promise.

## 3. Query Shapes and Index Candidates

These are source-based candidate indexes, not measured production recommendations. No live MongoDB explain or index inspection was performed. Existing Location already has a coordinates 2dsphere index and several time/discovery indexes; inventory names, cardinalities and query plans before adding anything. Geospatial indexes cannot be assumed to cover an entire projected document.

| Query | Operator / shape | Candidate index | Bound |
|---|---|---|---|
| Private current position | userId equality | Unique userId on NEW LocationCurrent only | One document |
| Nearest authorized eligible entities | GeoJSON $near with $maxDistance in meters; audience/active predicates | Existing geo index or measured compound active/visibility + actual geo path | radius <= 50km, limit <= 100/layer |
| Viewport snapshot | $geoWithin with closed polygon; no implicit distance ordering | 2dsphere on actual geometry path; optional selective equality prefix | 500 points total, 200 clusters |
| Event time/visibility + viewport | public, not cancelled, eligible interval, geo shape | Candidate visibility/isActive + actual location point 2dsphere; time index separately if scheduler needs it | Query deadline 300ms |
| Private geofence candidates | owner + enabled; small owner list, exact circle/polygon test | owner/enabled and polygon geo index if large shared set merits it | 100 active fences/user launch limit |
| Expired projection cleanup | expiresAt date | Single-field TTL expiresAt, expireAfterSeconds=0 | Read-time expiry required |
| Event activation worker | lifecycle status and next transition time | status + nextTransitionAt, if these normalized fields are introduced | 100-item batches |

For distance-ranked results use $near in find, or $geoNear first in aggregation when calculated distance is needed; distanceField is meters for GeoJSON. Do not combine $near with a competing sort and assume both orderings survive. For bounds use $geoWithin because distance sorting is unnecessary. Antimeridian crossing splits into two non-crossing polygons, queried separately and deduplicated; $near is not placed inside an unsupported $or construction. Geometry rings must be closed and valid. For world-scale or zoom < 12, return coarse aggregates rather than millions of points.

Ranking within a viewport uses a bounded candidate set: selected/authorized entity, live status, category priority, last activity, stable ID; return a truncation flag and opaque signed cursor tied to snapshot/filter/policy. Counts run from the same predicate, independent of point limits, with privacy buckets where applicable. Use projection allowlists and lean reads. Return per-layer partial errors instead of converting all failures into valid empty layers.

Evidence gate: explain representative rural, dense-city, empty and date-line queries with executionStats on a staging-size dataset. Require geo index use, bounded runtime/memory and no unexpected broad collection scan. Scan/return ratio is diagnostic, not a universal pass/fail constant for spatial queries. Never delete an existing index just because the new design suggests overlap.

## 4. Redis, Write Coalescing and Failure Modes

Redis reduces write amplification, query load and document/index contention; MongoDB does not acquire one universal database lock for every GPS update. Do not justify Redis using that incorrect model.

| Key family | Value | TTL / lifecycle |
|---|---|---|
| loc:private:{userId}:current | Current accepted sample, epoch/seq and private filter state | 60s; never shared publicly |
| loc:private:{userId}:publisher | Server-issued device lease, epoch | 30s renewed by accepted sample/heartbeat |
| loc:public:cell:{cellId} | Authorized public display entity membership only | GEO/set members need explicit expiry cleanup, not just key TTL |
| loc:expiry:{partition} | Sorted set entityId -> expiry millis | Sweep once per second; reads also check expiry |
| map:public:{schema}:{cell}:{filters}:{epoch} | Public static/aggregate candidates without private people | 15s, negative result 3s, +/-20% jitter |
| map:viewer:{viewerId}:{policyRevision}:{viewportHash} | Final authorized response, if caching is enabled | 2s; no shared key across viewers |
| loc:dirty:{partition} | Latest dirty version per actor for flush work | Worker-maintained bounded set |
| loc:events:{partition} | Transition/revocation stream | Bounded by retention + consumer watermark, not blind trim |

Public cache keys never contain precise private positions or raw tokens. Do not assume Redis GEO supports the poles: use a geodesic/grid fallback above its supported latitude range (approximately +/-85.05 degrees). Redis GEO members have no individual TTL; expiry sorted sets and read-time validation are mandatory.

Atomic acceptance compares lease epoch and sequence, then updates current/filter state and marks dirty. In Redis Cluster, all keys participating in one atomic script use the same user hash tag; cross-partition publication occurs after commit and is idempotent. Store operations atomically rather than read/modify/write from multiple Node processes.

Flush dirty latest state every 10s, max 500 actors per bulk write, with version-guarded updates. With 10,000 active users publishing every 2s, ingestion is about 5,000/s; coalesced durable writes are about 1,000/s at 10s cadence, excluding exceptional consent events/history. These are sizing examples, not a capacity claim. Dispatch workers by actor hash; after writing version V, clear dirty only if no newer version exists. Retry transient errors with capped backoff and preserve dirty state; do not let an older worker overwrite a newer epoch/sequence.

Redis latest-state loss can lose up to the flush interval of ephemeral movement. Accept this only for ordinary map motion. Privacy changes, claims/RSVPs and committed geofence transitions use MongoDB durability and a transactional outbox; they do not rely on lossy Redis Pub/Sub. Proposed outbox owner W/src/models/MapOutbox.js and W/src/services/mapOutboxWorker.js, with idempotent event IDs and at-least-once delivery. Verify MongoDB replica-set transaction support before rollout; no silent nontransactional substitute.

Redis failure: stop live public people fanout across nodes and report realtimeDegraded; continue static map reads and local navigation. REST fallback may persist own private sample at most once per 10s with direct MongoDB version checks, bounded concurrency and 503/Retry-After under pressure. Do not fail open to per-process audience/session caches. Ghost/privacy updates stay durable and keep publication disabled. Reconnect requires new server publisher lease and snapshot; do not replay a backlog of stale GPS fixes. Cache misses use single-flight query coalescing, not an unbounded thundering herd.

## 5. REST Contract and Snapshot Consistency

Preserve existing v1 endpoints and payloads behind adapters. New clients opt in with schemaVersion=2; no forced flag-day upgrade.

| Endpoint | Existing/new | Proposed extension |
|---|---|---|
| GET /api/map/data | Existing | v2 bbox=west,south,east,north; zoom; layers; limit; cursor; filtersHash; generation; optional radius fallback |
| POST /api/location/update | Existing | Same validated ingest service as socket; returns accepted seq, epoch, serverTime, nextPublishAfterMs |
| POST /api/location/session | NEW | Authenticated publisher-lease acquisition/renewal/takeover; same contract as location:session socket request |
| PUT /api/location/privacy | Existing | Conditional policyRevision, requested policy; returns committed revision and revocation state |
| GET /api/location/current | Existing | Owner-only current projection; received/observed time and precision explicit |
| GET /api/location/search | Existing | Bounded place suggestions; remains separate from private people search |
| GET /api/map/route | Existing | Preserve from/to/profile; expose provider and routability classification honestly |

v2 map response schema:

| Field | Type / rule |
|---|---|
| schemaVersion | integer 2 |
| requestId, viewportKey, generation | bounded strings / nonnegative generation, echoed for race protection |
| snapshotId, cursor | opaque signed IDs, bound to viewer/policy/filter and 30s lifetime |
| serverTime, policyRevision | UTC millis; committed viewer policy revision |
| entities | normalized authorized EntityView array, max 500 |
| counts | per category value or bucket, completeness, exact viewport scope |
| layers | status ok/empty/error/truncated per requested layer |
| expiresAt, realtimeDegraded | millis; boolean |

Reject unknown layer/filter names with 400; bounds not finite or out of range with 422; invalid cursor scope with 409 resync_required; abusive queries with 429 and Retry-After. Do not pass arbitrary JSON filters into Mongo queries. Anonymous response contains no people identifiers. User responses use Cache-Control private, no-store unless an explicit client caching policy has passed security review; never shared CDN caching.

Snapshot/socket handshake: socket map:subscribe carries viewportKey, generation, enabled layers and protocol version; server authenticates and starts buffering authorized deltas before acknowledging subscription. Fetch snapshot, apply it, then buffered deltas with entity revision greater than snapshot versions. Movement events carry epoch/seq, static entities carry increasing domain revision. Buffer limit 1,000 deltas or 5s; overflow forces resnapshot. Deleted entities need tombstones with revisions. A snapshot is not claimed to be a globally atomic Mongo/Redis point-in-time view; per-entity monotonic revisions plus replay/resnapshot provide convergence.

Viewport rooms are server-chosen spatial cells with a maximum 32 per socket; oversized region requests return aggregates. Keep at most one active viewport generation per map instance. Replace old memberships on subscribe; verify all recipient policies immediately before sending. A client-supplied room name is never joined directly. Full snapshot on reconnect, policy change, protocol mismatch or expired cursor; no reliance on Socket.IO version-specific recovery features not verified in installed packages.

## 6. Socket Payloads, Rate Limits and Delivery

All payloads reject unknown fields and exceedance of bounds; incoming location packet <= 1KB. Protocol negotiation on authenticated connection chooses v1 or v2 per socket. Do not emit both shapes to the same subscriber. Epoch is a server-issued monotonically increasing publisher generation; sequence is a nonnegative safe integer increasing within epoch. A device takeover creates a new epoch and invalidates the old lease. Refreshing an access token does not silently reset ordering.

Lease acquisition: location:session request carries schemaVersion=2, operation=acquire|renew|release, installationId (opaque per-install identifier, <=128 characters), previousEpoch|null, and explicitTakeover boolean. Identity still comes from authentication. A different active publisher returns publisher_conflict unless explicit takeover is confirmed in UI; takeover atomically increments a durable per-user epoch before creating the Redis lease. A new session starts sequence at zero; renew preserves epoch and ordering. Reply contains sessionEpoch, leaseExpiresAt, serverTime, protocolVersion, publishIntervalMs=2000 and maxBurstIntervalMs=500. Same-device reconnect may renew an unexpired lease; an expired/lost lease requires acquisition. REST uses the identical contract. Do not accept a client-generated epoch or reuse an old generation after Redis data loss.

### 6.1 location:update, Client to Server

| Field | Type / validation |
|---|---|
| schemaVersion | 2 |
| sessionEpoch | server-issued positive safe integer |
| sequence | nonnegative safe integer, strictly newer |
| position | GeoJSON Point; [longitude,latitude] |
| accuracyM | finite number 0-1000; >100 treated low quality, not public motion |
| observedAt | device UTC millis, no >5s future; age >30s rejected for live use |
| speedMps | optional finite 0-100; null if unknown |
| headingDeg | optional finite [0,360); null if unknown |
| source | gps/network/manual; manual never masquerades as measured live motion |

Acknowledgement: accepted boolean, sequence, sessionEpoch, serverTime, reason enum (duplicate|stale|invalid|rate_limited|locked|consent_required|lease_expired), retryAfterMs when relevant. No raw coordinate echoes in error logs. Duplicate accepted IDs acknowledge harmlessly without repeating geofence decisions.

### 6.2 location:update, Server to Authorized Viewer

| Field | Type / semantics |
|---|---|
| schemaVersion, eventId | 2; globally unique event identity |
| entityKey, sessionEpoch, sequence | server-derived identity and ordering |
| displayPosition | authorized GeoJSON Point, never both exact and coarse variants |
| precision, uncertaintyM | exact/coarse; conservative display uncertainty |
| velocity | optional {eastMps,northMps}; exact authorized moving actor only |
| serverTime, observedAt, expiresAt | accepted server time, permission-safe observation time, hard visibility expiry |
| policyRevision | applied publication-policy revision |
| subjectPolicyRevision, viewerPolicyRevision | explicit actor-visibility and recipient-authorization revisions; both checked before delivery |
| viewportKey, generation | subscriber scope; drop mismatched generation |

Legacy adapter maps authorized displayPosition to existing nested location.latitude/longitude/accuracy/lastUpdate and userId only where identity is authorized. Existing raw broadcasts must call policy projection first. Removal uses new location:removed {schemaVersion,eventId,entityKey,policyRevision,revision,reason}; receiver purges every representation and ignores older in-flight updates.

Removal v2 also carries subjectPolicyRevision and viewerPolicyRevision. Static entity revision and location epoch/sequence are different version domains: compare each only within its entity kind and use policy revisions as a higher-priority delivery barrier. Never lexicographically compare an event's revision number to a location sample's sequence.

### 6.3 geofence:enter, Server to Owner/Explicit Recipient

| Field | Type / semantics |
|---|---|
| schemaVersion, eventId | 2, durable transition identity |
| geofenceId, geofenceRevision | fence identity and evaluated version |
| transition | enter |
| observedAt, processedAt | measurement time and server decision time |
| confidence | confirmed/uncertain; only confirmed triggers default notification |
| source | server/native-reconciled |
| notification | bounded title/message; optional permitted promotion ID |
| deliveryRevision | monotonically ordered transition revision |

Do not include raw user coordinates or geofence geometry. geofence:exit uses the same schema. Use one audited authenticated user-room convention (proposed user:{id}); existing bare-ID recipients require a compatibility adapter only after inspecting registration. Push/local notifications deduplicate on eventId; exactly-once transport is not promised.

### 6.4 event:active, Server to Authorized Viewport Subscribers

| Field | Type / semantics |
|---|---|
| schemaVersion, eventId | 2; notification ID distinct from domain event ID |
| entityKey, domainEventId, revision | event identity and monotonically increasing model revision |
| state | active/ended/cancelled |
| startsAt, endsAt, serverTime | UTC millis; timezone is display metadata |
| displayPosition | public venue Point, or omitted if audience cannot see venue |
| viewportKey, generation | recipient's subscription scope |

This is a proposed event, not assumed currently emitted. Existing events:nearby envelope contains an events array and remains a compatibility notification. Activation is determined by server lifecycle/time (startsAt<=now<endsAt, active and not cancelled), not by a client clock or an arbitrary passing GPS update. A durable worker reconciles missed transitions on startup and publishes idempotently from outbox; event edits/ cancellations invalidate cached counts and markers.

### 6.5 Sampling and Backpressure

- Foreground sensor acquisition may run at 1Hz while moving; publication uses latest-value leading+trailing throttle, ordinary minimum interval 2000ms.
- Early direction-change publication is allowed for wrapped heading difference >15 degrees only at speed>=1m/s with two reliable fixes; minimum interval still 500ms. Compare against last transmitted heading, not last sample.
- Enforce server token bucket per actor: refill .5 tokens/s, capacity 3, plus absolute 2/s short-window ceiling. A prolonged turning path exhausts the burst and returns to .5/s; no unbounded exception.
- Stationary no-motion samples publish at 10s intervals to confirm freshness, not to manufacture displacement. Separate heartbeat renews connection/lease but not position observedAt. Background sampling is platform/consent controlled; web background cannot guarantee timers.
- Never send duplicate POST and socket updates independently; socket is primary, REST fallback reuses the same epoch/sequence so deduplication is global.
- Outbound per viewer: coalesce newest update per entity over 100ms, soft cap 100 deltas/s and 64KB/s. Exceeding capacity drops superseded movement, not privacy tombstones or action outcomes; emit resync_required when convergence cannot be maintained.
- Queue cap 256KB per connection; prolonged backpressure disconnects with recoverable resnapshot reason. Event activation and geofence transitions are idempotent, durable, at-least-once; movement is replaceable best effort.

## 7. GPS Drift Filter Specification

Owner: NEW W/src/services/locationFilterService.js. Mobile may mirror the filter for own-marker rendering, but server independently validates. Work in local east/north meters, never average raw longitudes across the date line. Measured accuracy is quality metadata, not proof of one-sigma Gaussian error; initial conversion below must be calibrated against device traces.

Default constant-velocity Kalman state $x=[east,north,v_e,v_n]^T$:

$$F=\begin{bmatrix}1&0&\Delta t&0\\0&1&0&\Delta t\\0&0&1&0\\0&0&0&1\end{bmatrix},\quad
H=\begin{bmatrix}1&0&0&0\\0&1&0&0\end{bmatrix}.$$

$$Q=\sigma_a^2\begin{bmatrix}\Delta t^4/4&0&\Delta t^3/2&0\\0&\Delta t^4/4&0&\Delta t^3/2\\\Delta t^3/2&0&\Delta t^2&0\\0&\Delta t^3/2&0&\Delta t^2\end{bmatrix},\quad R_m=\max(3,accuracyM)^2 I_2.$$

Initial acceleration standard deviation sigma_a=1.5m/s^2 walking/unknown, 3m/s^2 vehicle. Initial x is first measurement with zero velocity; P diagonal = [accuracy^2,accuracy^2,25,25], accuracy floored to 3m. Valid delta t .2-10s; merge/reject too-fast duplicates and reset after >10s rather than integrating an old velocity indefinitely.

Predict and update:

$$x^-=Fx,\quad P^-=FPF^T+Q,\quad r=z-Hx^-,\quad S=HP^-H^T+R_m,$$
$$K=P^-H^TS^{-1},\quad x=x^-+Kr,$$
$$P=(I-KH)P^-(I-KH)^T+KR_mK^T.$$

Use Joseph covariance update for numerical stability. Mahalanobis innovation $r^TS^{-1}r>9.21$ flags a 2D 99% Gaussian outlier under the assumed model. Do not discard forever when the model is wrong: three consistent high-accuracy rejected samples over >=2s reinitialize at their robust median; mark discontinuity so UI does not interpolate the impossible journey. Accuracy >100m is low-confidence; retain last reliable public position until it ages out and mark private geofence state unknown.

Stationary gate: at least three reliable samples spanning >=5s, filtered speed<.5m/s and displacement from stationary anchor<10m. Freeze public display position and zero velocity, but continue private uncertainty/filter updates. Exit stationary only after two reliable fixes show >max(10m,combined uncertainty) from anchor or speed>1m/s for >=2s. Do not discard every movement smaller than 10m: slow continuous walking accumulates displacement relative to the fixed anchor. Boundary geofence decisions use private filtered position plus uncertainty, not the frozen display marker.

Fallback if numerical state is invalid: reset and use a bounded five-sample, five-second weighted moving average with weights 1/max(accuracyM,3)^2; never silently emit NaN. Both filters are deterministic under timestamped replay. Calibrate battery, lag, jitter and outlier thresholds with walking, stopped-in-city, cycling, driving, indoor and tunnel fixtures before tuning defaults.

## 8. Geofence Hysteresis and Deduplication

Circle: geodesic center distance d, radius r, uncertainty a and fixed additional hysteresis 10m. Confirm enter only when d+a<r-10m for two good samples >=2s apart; confirm exit when d-a>r+10m for two samples >=2s apart. Otherwise retain last confirmed state but mark uncertain as needed. For a tiny fence and large uncertainty, do not force a transition. Polygon: use established point-in-polygon and geodesic boundary-distance library (Turf is proposed if not already installed), same signed-distance uncertainty band, holes respected, validated geometry.

Initial known inside state records occupancy but does not send a surprise enter notification by default; future outside->inside triggers enter. Persist transition state by userId+geofenceId+fenceRevision. Fence edits reset evaluation state deliberately, not as a fabricated movement. Native events are advisory: reconcile with consent and recent reliable fix before server promotion/claim decisions. Deduplicate native/server notification intent by transition identity; do not trust client-enter events to grant benefits.

Evaluate only relevant owned/shared candidates after accepted private samples. Cache fence definitions by revision, invalidate on edit; evaluate every reliable moving sample, not only every Mongo flush. At poor GPS quality retain uncertainty, never falsely certify entry. No guarantee of exact background entry timing on Android/iOS; acceptance measures delay and documents OS restrictions.

## 9. Exact Implementation Owners

| Change | Path | Responsibility |
|---|---|---|
| MODIFY | W/src/controllers/mapController.js | Versioned bounds/filter validation and response shape |
| MODIFY | W/src/services/mapDataService.js | Authorized bounded layer queries, projections, counts and partial errors |
| MODIFY | W/src/controllers/locationController.js | Common ingestion and committed privacy revision handling |
| MODIFY | W/src/routes/map.routes.js | v2 validation on existing GET routes |
| MODIFY | W/src/routes/location.js | Existing endpoint validation/compatibility only |
| MODIFY | W/src/websocket/locationHandlers.js | Common ingest, negotiation, ack, viewport subscription and rate limits |
| MODIFY | W/src/websocket/mapMarkerHandlers.js | Route marker:created/updated through audience projection; remove global delivery of restricted entities |
| MODIFY | W/src/websocket/geofenceHandlers.js | Owner authorization and reconciled transitions; no client event grants benefits |
| MODIFY | W/src/services/realTimeService.js | Central audience projection and versioned recipient delivery |
| MODIFY | W/src/services/privacyService.js | Shared deny-first audience/precision decisions |
| MODIFY | W/src/services/datingPrivacyService.js | Dating opt-in, eligibility and coarse projection |
| MODIFY | W/src/services/geofencingService.js | Uncertainty, hysteresis, candidate bounds and transition dedupe |
| MODIFY | W/src/config/redis.js | Existing client health/metrics integration; no parallel Redis client |
| NEW | W/src/services/locationIngestionService.js | Lease/order, filter, Redis acceptance, coalesced writes |
| NEW | W/src/services/locationFilterService.js | Kalman and stationary state |
| NEW | W/src/services/mapProjectionService.js | Shared EntityView and policy-safe count projection |
| NEW | W/src/services/locationPersistenceWorker.js | Bounded version-aware flush worker |
| NEW | W/src/services/eventActivationService.js | Clock-driven event lifecycle reconciliation |
| NEW | W/src/models/LocationCurrent.js | Current private projection |
| NEW | W/src/models/MapOutbox.js | Durable idempotent transitions/revocations |
| NEW | W/src/services/mapOutboxWorker.js | At-least-once publication and consumer watermark |
| NEW | W/src/tests/services/locationIngestionService.test.js | Ordering, limits, outage and privacy tests |
| NEW | W/src/tests/services/locationFilterService.test.js | Filter/geofence replay fixtures |

Operational worker startup must be wired into the existing process lifecycle only after locating its current initialization/shutdown owner; deployment topology is an explicit phase-1 gate. Never start one uncoordinated activation job per socket or web worker. Structured logs use event IDs and pseudonymous actor IDs, no precise coordinates, tokens, date-of-birth or private message payloads.