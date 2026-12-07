# 2. Alive Map Motion and Interaction Dynamics

Status: proposed specification. Requirement IDs: MOT-01, MOT-02. [Master index](../00_master_plan.md).

## 1. Coordinate and Clock Contract

Input is an authorized display position, never private coordinates hidden behind a visual offset. WGS84 longitude/latitude is the wire format; calculations use meters in a local east/north tangent approximation for spans under 10km:

$$x=R\cos\phi_0\,\operatorname{wrap}(\lambda-\lambda_0),\qquad y=R(\phi-\phi_0),\qquad R=6371008.8\text{ m}.$$

Angles are radians. Longitude wrap maps to [-pi,pi); inverse projection restores degrees. Rebase when the actor is more than 5km from the local origin, transforming every buffered point and velocity together. Above latitude 80 degrees, or long jumps, use a proven geodesic library and interpolate along the geodesic instead; clamp only the visual Web Mercator latitude to +/-85.05112878 degrees, not the persisted GPS coordinate. Cross-dateline fixtures must follow the short arc.

Three.js uses east as +X, up as +Y, north as -Z, with 1 world unit = 1 meter around a floating origin. World placement is (east, terrainElevation, -north). A changed origin must not jump markers or camera. Leaflet receives [latitude, longitude] only at the final adapter boundary.

For renderer switching, compute local ground resolution at Leaflet zoom z as metersPerPixel = 2*pi*6378137*cos(latitude)/(256*2^z), using the Web Mercator sphere radius and a 256px logical tile. For a top-down Three.js camera with vertical FOV=60 degrees and viewport height H, altitude above terrain = H*metersPerPixel/(2*tan(30 degrees)). This preserves approximate vertical ground scale. With tilt, fit the authorized bounds using camera projection/raycast intersections rather than reusing top-down altitude. Existing 10-500 world-unit OrbitControls limits and 1000-unit far plane cannot support every city-scale zoom under meter units: derive camera distance limits from supported zoom 12-20 and near/far planes from the visible ground footprint, then validate depth precision. Do not silently preserve incompatible legacy constants.

Animation uses requestAnimationFrame timestamps / performance.now, never a presumed 16ms timer. Estimate server clock offset from the median of the last five low-RTT request midpoints; discard RTT > 1s for clock estimation. Clamp render-time advancement to monotonic time. Transport order is authoritative sessionEpoch + sequence, not device wall time.

## 2. Interpolation Buffer and Lerp

Keep at most eight accepted samples / ten seconds per entity. Samples contain epoch, sequence, serverTime, displayPosition, accuracyM, precision, optional authorized velocity, expiresAt. Drop older epochs, duplicate sequence, expired entities and invalid coordinates before buffering. A visibility revocation deletes buffer, velocity, trail and marker immediately.

Baseline display delay D=2200ms for a 2000ms publication interval. Adaptive D is clamp(p95 observed inter-arrival interval + 200ms, 2200ms, 4000ms), updated every ten arrivals. This deliberately trades latency for smoothness. Do not claim a 100ms buffer can always interpolate a two-second stream. Own-device marker may use filtered local GPS without this network delay.

For render time $t_r=t_{server-estimate}-D$ between two samples $(p_a,t_a),(p_b,t_b)$:

$$u=\operatorname{clamp}\left(\frac{t_r-t_a}{t_b-t_a},0,1\right),\qquad \operatorname{lerp}(p_a,p_b,u)=(1-u)p_a+up_b.$$

Use ordinary time-linear lerp for steady motion. Zero/negative sample interval is rejected. Avoid repeatedly lerping from the last rendered position with a fixed per-frame coefficient: it is refresh-rate dependent and never reaches the target on schedule.

For bounded correction, selection, and camera easing use cubic Bezier control points (0.22,1), (0.36,1). Define for $s\in[0,1]$:

$$B_x(s)=3(1-s)^2s(0.22)+3(1-s)s^2(0.36)+s^3,$$
$$B_y(s)=3(1-s)^2s+3(1-s)s^2+s^3.$$

Solve $B_x(s)=u$ by bisection (20 iterations, interval [0,1]); easing is $E(u)=B_y(s)$. Position is lerp(start,target,E(u)). Do not evaluate B_y(u) directly: CSS cubic-bezier time is the x coordinate, not the curve parameter. Monotone control coordinates prevent positional overshoot. Live motion is not re-eased from rest on every packet.

## 3. Velocity, Heading and Bounded Dead Reckoning

From successive valid metric positions:

$$v_{raw}=\frac{p_b-p_a}{\Delta t},\qquad \alpha=1-e^{-\Delta t/1.5},\qquad v_b=\alpha v_{raw}+(1-\alpha)v_a.$$

Delta time is seconds. Ignore velocity estimation at delta < .2s. Reset velocity after gaps > 10s, privacy-precision changes, coordinate rebasing errors, epoch changes or flagged teleports. Default display-speed caps: walking 3m/s, cycling 15m/s, driving 55m/s; unknown 55m/s but no prediction without reliable movement. These are visualization limits, not fraud-proof physical classifications.

Heading = atan2(eastVelocity,northVelocity), normalized to [0,360). Smooth angular changes along the shortest arc: delta = ((new-old+540) mod 360)-180. At speed < 1m/s heading is undefined; retain last heading visually but do not use it to trigger network exceptions.

When render time passes the newest sample, let $h=\max(0,t_r-t_b)$. Prediction is allowed only for exact-authorized, fresh, reliable positions with accuracy <= 25m and at least two accepted moving samples. Cap both h <= 2s and travel <= 20m:

$$p_{pred}=p_b+v_b\min\left(h,2,\frac{20}{\max(\|v_b\|,0.001)}\right).$$

At the cap freeze position; do not continue travel or loop. Server-age > 10s gives stale state, regardless of render delay. Server-age > 30s removes discoverable people. Suppress prediction for coarse dating positions, stationary state, background tabs and geofence/event/deal static entities. Prediction never means a fresh GPS measurement.

Reconciliation: difference <= 5m blends over 250ms from current rendered position to the corrected timeline; 5-30m over 500ms; >30m or >max(50m,3*accuracyM) teleport resets buffer and uses a 120ms crossfade with no fictional path. Clamp correction blend to current samples; avoid drawing a trail across a city. Reduced motion uses immediate updates and a static freshness indicator.

## 4. Scheduler, Lifecycle and Budgets

One motion clock per visible map, not one RAF per entity. Keep positions and renderer handles in a mutable motion store; React owns semantic entities and selection, not per-frame coordinates. Update Leaflet marker positions imperatively using supported APIs; update Three.js instance matrices and dirty flags once per frame. Pause hidden maps with Page Visibility/app lifecycle signals, reset render origin after resume, and request a fresh snapshot before reviving stale entities.

Budget: 200 actively animated markers, 500 total delivered points, 8 pulses. Prioritize selected/focused and nearest visible entities; stationary points render on change. Cluster the rest with existing Leaflet.markercluster. At sustained frame p95 > 20ms for 5s reduce animations to 100, disable blur/shadows, cap DPR 1.5. If still > 25ms, enter 30fps mode. Restore only after 30s below 14ms. Low-quality mode never relaxes authorization or freshness.

Mobile: send packet batches to the WebView at at most 5Hz, with current epoch/generation; animate inside the WebView, not across the native bridge at 60Hz. When native app goes inactive, stop the foreground loop; background geofence sampling uses OS-approved services, not the WebView timer.

## 5. Spiderfy Radial Expansion and Spring Physics

Use Leaflet.markercluster expansion behavior as the base. Customize layout through supported options/adapters; do not create a competing clustering engine. Maximum eight visible members per ring; larger groups use concentric rings up to 24 items, then an accessible paginated list. Every member has a stable entity ID and deterministic angle ordering by ID, never arrival order.

For N members, target-center c in screen pixels, hit diameter d=48px and gap g=8px:

$$r=\max\left(64,\frac{d+g}{2\sin(\pi/N)}\right),\quad
\theta_i=-\frac\pi2+\frac{2\pi i}{N},\quad
p_i=c+r(\cos\theta_i,\sin\theta_i).$$

N=1 opens detail directly. N=2 uses the formula with opposite endpoints. Additional rings start at previous radius+64px with capacity floor(2*pi*r/56), subject to 24-item maximum. Connector legs are 1px rgba(221,214,254,.4), noninteractive, and anchored at the actual cluster center. Expanded positions are screen-space proxies, never changed geographic coordinates.

Resolve available rectangle after header/toolbar/sheet insets and 24px margin. Translate the wheel center just enough for its bounding box to fit; keep connector to original center. If width or height is smaller than 2*r+d, do not squeeze targets: use list mode. Dismiss on Escape, outside tap, layer change, pan/zoom start or selection of another cluster. Removing one member preserves focus on the next stable member.

Spring per axis obeys:

$$m\ddot x+c\dot x+k(x-x_{target})=0,\quad m=1,\ k=240,\ c=2\sqrt{mk}\approx30.984.$$

This is critically damped. For constant target, error e0 and initial velocity v0, omega=sqrt(k/m):

$$e(t)=[e_0+(v_0+\omega e_0)t]e^{-\omega t},\qquad
v(t)=[v_0-\omega(v_0+\omega e_0)t]e^{-\omega t}.$$

Use the analytic solution or an existing library configured equivalently; do not use unconstrained Euler steps after a suspended tab. Settle when |error|<.5px and |velocity|<5px/s or at 600ms, then assign exact target. Reduced motion uses immediate expansion. Arrow keys rotate focus, Home/End select first/last, Enter opens detail, Escape returns focus to cluster.

## 6. Hover, Selection and Camera Dynamics

Hover: 120ms intent delay; tooltip only; no pan/zoom, no network request until stable entity focus, no drawer. Fine pointers get a 1.06 marker scale for 120ms; touch does not emulate sticky hover.

Selection: select immediately, open detail, wait one layout measurement frame, compute focus within unobscured rectangle. Zoom target for people/deals is max(currentZoom,16), capped at 18; events max(currentZoom,15), capped at 18. Respect provider maxZoom and never zoom out just to meet a target. Geofence selection fits its bounds with the same exclusion insets and max zoom 17.

Let viewport be W by H. Available rectangle is [left,top,right,bottom] after overlay measurements. Desired marker screen point is q=((left+right)/2, top+.45*(bottom-top)). At target zoom with map projection P, desired projected center is:

$$P(center)=P(marker)+(W/2,H/2)-q.$$

This formula moves the map center so the selected point occupies the visible region above the sheet. Compute distance in target-zoom screen pixels. Duration = clamp(distance/1000 pixels-per-second, .25, .75) seconds; use Bezier easing above. For travel > 2 viewport diagonals, fade/recenter instead of an extended flyover. Drag/wheel/touch immediately cancels the automated camera; do not fight user gestures. A moving selected marker does not auto-follow unless follow mode is explicitly enabled.

## 7. Files and Deterministic Acceptance Cases

| Change | Path | Ownership |
|---|---|---|
| NEW | W/client/src/components/map/utils/motionEngine.js | Buffer, monotonic clock, lerp, correction and prediction |
| NEW | W/client/src/components/map/utils/spatialMath.js | Coordinate/heading conversion and geodesic boundary adapter |
| NEW | W/client/src/components/map/utils/interactionGeometry.js | Camera inset and spiderfy target geometry |
| NEW | W/client/src/components/map/v3/useAliveMotion.js | One map lifecycle and renderer registrations |
| MODIFY | W/client/src/components/map/v3/AvatarMarker.jsx | Position-independent visual icon and motion registration; fix comparator/hook gates |
| MODIFY | W/client/src/components/map/v3/useAnimationBudget.js | Shared pulse/marker quality budget |
| MODIFY | M/src/components/map/LeafletMapView.tsx | Batched packets and matching in-WebView timeline |
| MODIFY | W3/frontend/src/services/MapEngine.js | Matrix updates, lifecycle, shared units and quality controls |
| MODIFY | W/client/src/services/location3d/MapEngine.js | Equivalent engine adapter after API verification |
| NEW | W/client/src/components/map/utils/motionEngine.test.js | Fake-clock deterministic motion/packet tests |
| NEW | W/client/src/components/map/utils/interactionGeometry.test.js | Geometry, camera and spring tests |

Required fixtures: 30/60/120Hz rendering yields the same position within .01m at the same time; identical endpoints produce no NaN; 359->1 degree heading travels 2 degrees; longitude 179.999->-179.999 takes the short path; delayed/duplicate/out-of-order packets do not move backward in sequence; restart epoch clears prior velocity; 3s GPS gap freezes within cap; privacy revocation removes frame state immediately; zero latitude/longitude is valid; 320px wheel falls back to list; interrupted camera never resumes without a new request.