# 3. UI/UX Component Architecture

Status: proposed specification. Requirement ID: UI-01. [Master index](../00_master_plan.md).

## 1. Composition and State Ownership

The existing map host mounts one AliveMapOverlay composition above its renderer. Do not mount a second map, socket or GPS watch for each panel. The legacy modal remains a compatibility shell until the active route/import graph is confirmed in phase 1.

```text
Existing map host
  Map renderer: Leaflet / mobile WebView / optional Three.js
    Geofences, density, routes, clusters, markers, selected marker
  AliveMapOverlay
    FloatingMapHeader
      Place search, availability, Ghost toggle, GPS recenter
    CategoryToolbar
      Hotspots, Dating, Events, Deals
    DiscoverySheet (existing, extended)
      HorizonIntelligenceBar
      Existing People / Activity / Now / Explore tabs
      Virtualized eligible entity list
    QuickDetailDrawer (one active entity only)
  Accessible entity list and polite result status
```

State boundaries:

| Owner | State | Lifetime / update policy |
|---|---|---|
| Existing authenticated application store | Identity, consent, availability, committed privacy revision | Session; clear on logout |
| NEW useAliveMapState | Selected entity, enabled categories, renderer mode, sheet state, interaction generation | Map mount; non-sensitive preferences may persist |
| Existing data hook, adapted | Entities by key, snapshot revision, query generation, counts, per-layer errors | Viewer + viewport + filters + policy version |
| Motion engine | Sample buffers, velocities, renderer handles | Ephemeral; clear on hide, revoke, logout |
| Component local state | Input draft, focus, pending action, drag progress | Component lifetime |

React 18 is installed: do not require useEffectEvent or React Compiler. Use the existing Redux layer where available; do not add a third state framework. A context/reducer scoped to the map is sufficient for overlay state. Keep high-frequency data out of broad React context updates. Selection stores entityKey only, not a second mutable entity copy.

Normalized EntityView fields: entityKey (kind:id), kind (person|dating|event|deal|geofence|cluster), displayPosition, precision, revision, title, imageUrl|null, status, freshness, startsAt/endsAt|null, permittedActions, category metadata. No raw model document, private coordinates, email, birth date, or location history crosses into marker props. Stable identity and revisions determine renders; coordinates are registered with motion separately.

## 2. Floating Glass Header

Proposed component: W/client/src/components/map/v3/FloatingMapHeader.jsx.

| Prop | Type / contract |
|---|---|
| query, onQueryChange | string, callback; input length <= 120 |
| suggestions, searchState | PlaceSummary[], idle/loading/success/empty/error |
| onSelectPlace, onClearSearch | callbacks; selection initiates authorized viewport request |
| availability, onAvailabilityChange | available/busy/offline; separate from location sharing |
| ghostState, onGhostChange | off/enabling/on/disabling/error; committed value plus pending intention |
| permissionState, onRecenter | unknown/prompt/granted/denied/unavailable; never auto-repeat permission prompts |
| connectionState | connected/reconnecting/offline |

Desktop header width min(720px, viewport-48px), top center, height >= 56px. Phone fills width minus 24px and safe area. Search occupies remaining width, with min-width 0; status/ghost/recenter use 44-48px controls. At 320px, availability can move to a compact second row, never overlap search.

Search: debounce 250ms, minimum 2 characters, cancel in-flight request on change, attach generation ID, maximum 8 results. Use the existing location search endpoint through the data adapter; do not query Mongo with arbitrary client-supplied predicates. Keyboard combobox: Up/Down, Enter, Escape, active-descendant, loading announcement after 500ms. Device position is not silently substituted for typed places. Recent searches are local opt-in, maximum 10, and clearable; never persist private people search results.

Availability is a small option menu, not a binary switch. Ghost is a labeled switch with icon. Enabling Ghost immediately hides own outbound UI marker and suspends public publish intent, but the state remains pending until server revision acknowledgement. A timeout keeps sharing paused locally and shows Retry; it must not falsely claim that remote copies have been revoked. Turning Ghost off requires acknowledgement before publication resumes. Availability never changes Ghost automatically.

## 3. Category Filter Toolbar

Proposed component: W/client/src/components/map/v3/CategoryToolbar.jsx.

Props: enabledCategories Set<hotspots|dating|events|deals>, counts by category with completeness, loadingCategories, onToggle(category), disabledReasons, reducedMotion. Category buttons are icon + short label, aria-pressed, 44px minimum height, 8px gap. Use Flame/Heart/CalendarDays/Tags from existing Lucide; emoji in the product brief is semantic guidance, not mandatory image assets.

Default categories: Hotspots, Events and Deals; Dating off until eligible opt-in consent. Multiple categories may be active. Turning all off leaves basemap and own position with an empty-layer state, not an implicit reset. Persist enabled category preferences only after filtering out disallowed categories on login.

Layer transition: fade outgoing opacity 1->0 for 120ms; fade incoming 0->1 for 180ms once data is ready. Retain last valid same-policy snapshot during refresh with an Updating indicator; never retain revoked entities. Hidden layers lose hit-testing immediately, and a selected entity hidden by a toggle closes its drawer. Network errors show a retry affordance on the affected layer; no fake zero count. Reduced motion switches instantly. Layer fade affects pane opacity, not marker position interpolation.

## 4. Horizon Intelligence Bar and Discovery Sheet

Keep W/client/src/components/map/v3/DiscoverySheet.jsx as the sheet owner. New HorizonIntelligenceBar is a child, not a second overlapping bottom sheet.

Horizon props: viewportKey, counts, countsRevision, completeness(exact|bucketed|partial), requestedCategories, receivedAt, refreshState, onExpand. Counts must come from the same authorized predicate and snapshot as visible entities. Never compute total from a truncated client array or combine responses from different viewport generations.

Viewport fetch: debounce moveend/zoomend by 200ms; cancel previous request; 10% overscan for rendered markers but counts cover exact viewport bounds, not overscan. Count refresh is capped at once per 2s. On significant movement mark existing text Updating until matching generation arrives. Do not announce every socket tick to assistive technology; polite summary at most once per 5s and only after intentional viewport/filter changes.

Deterministic string rules:

1. Include only enabled eligible categories. Priority: live events, active matches, deals, hotspot areas. At most two clauses; remaining categories appear in the expanded list.
2. Use locale pluralization, not English suffix concatenation. Examples: "1 live event nearby", "4 live events and 12 active matches nearby", "No live events in this area".
3. "Matches" is permitted only for actual confirmed matches. Otherwise use "dating profiles". Presence freshness and opt-in must hold for "active".
4. Exact counts are permitted for public event/deal inventory and viewer-authorized confirmed matches. General dating/hotspot counts are thresholded/bucketed by the backend; render "10+ profiles nearby", never manufacture an exact number.
5. Partial response: "Events available; deals unavailable" or a concise status plus retry. Offline: "Offline: results from 14:32". Never use "0 nearby" for an error.

Sheet states reuse COLLAPSED, PEEK, HALF, FULL. Phone heights: 56px+bottom safe area; 112px+safe area; 45% available height; min(85% available height, height below header). Use dynamic viewport units and measured keyboard inset, not a hard-coded 100vh. Desktop uses a 360px-wide anchored panel, max-height 55% map height, avoiding the detail drawer's reserved area.

Drag originates only from handle; content scroll remains native. Fling threshold 600px/s or displacement 48px moves one snap point; otherwise settle to nearest. FULL is modal on phones and traps focus; lower states remain a labeled region. Provide explicit expand/collapse buttons for keyboard and assistive technology; Escape reduces state or closes modal and restores focus. Do not rely on existing touch-only state changes.

## 5. Quick-Detail Drawer

Proposed component: W/client/src/components/map/v3/QuickDetailDrawer.jsx.

Props: entityKey, entity|null, loadState, actionState per action, permittedActions, isOpen, onClose, onAction(action,entityKey), onNavigate, onReport, viewportInsets, reducedMotion. LoadState = loading/ready/notFound/forbidden/offline/error. Closing cancels fetch and restores marker/list focus; stale responses cannot reopen it.

Phone: bottom dialog max-height 70% available viewport, width 100%, 8px top corners; selected marker remains above it through camera inset calculation. Desktop: right-side 360px panel at 16px inset; max width viewport-32px. When detail opens, horizon collapses to its minimal trigger; do not stack two expanded sheets. One image aspect-ratio 16:9 for event/deal; person avatar 64px. Title wraps; no fixed-height truncation of the primary action.

| Entity | Fields | Primary action and state |
|---|---|---|
| Person/friend | Authorized name/photo, freshness, approximate distance if allowed | Connect/request pending/connected; route only when precise sharing permission permits |
| Dating | Approved public profile, age eligibility, coarse area, relationship state | Connect via existing dating workflow; no exact route to profile |
| Event | Title, start/end/timezone, venue, capacity status, accessible info | RSVP pending/confirmed/waitlisted/cancelled; do not assume local optimistic success reserves capacity |
| Deal | Merchant, terms, valid-until, inventory, redemption constraints | Claim pending/claimed/sold-out/expired; show committed claim identifier only after success |
| Geofence | Owner-visible label, radius/polygon, enabled state | Edit/disable only with ownership permission; destructive changes require confirmation |

Send a UUID idempotency key for RSVP/claim/connect mutations. Disable duplicate submission while pending; on timeout query operation status using the same key, not a new purchase/claim. Server enforces eligibility, blocks, stock and capacity atomically. 401 triggers login preservation of non-sensitive intent; 403 removes action; 404/410 closes or shows expired; 409 refreshes authoritative state; 429 uses Retry-After; 5xx offers explicit retry. Never auto-retry an unknown mutation with a new key.

Action endpoint binding is an explicit phase-1 task: reuse verified domain APIs through W/client/src/components/map/utils/mapActionAdapter.js. If any action has no authorized endpoint, return actionUnavailable and keep its control disabled; adding a new transactional product workflow requires explicit approval, not a fabricated URL.

## 6. Adapter and Lifecycle Contracts

Renderer adapter capabilities: mount/unmount, upsertEntity, removeEntity, updatePosition, setLayerOpacity, setSelected, project/unproject, fitAuthorizedBounds, setQuality, getExclusionInsets. All accept normalized view models. Three.js raycasts resolve entityKey, never direct model records. 2D/3D switch preserves selected key, filters and approximate center/scale, cancels ongoing camera animation, and disposes old listeners/materials/textures/RAF. Do not connect both renderers to independent data subscriptions.

Mobile WebView messages are versioned discriminated objects: ready, snapshot, deltaBatch, selection, viewportChanged, rendererError. Check message type, size <= 256KB per batch, generation and source; never evaluate arbitrary JavaScript from payload fields. Native owns authentication/permissions; WebView receives only authorized render data, not bearer tokens. Geofence background processing stays native/server-side.

The standalone W3 app consumes the same v2 API with independently authenticated sessions; it does not trust a parent window's claimed user ID. Cross-origin embed integration, if needed, requires exact origin allowlist and explicit token exchange review. No wildcard postMessage target with credentials.

## 7. File-by-File Plan

| Change | Path | Contract |
|---|---|---|
| NEW | W/client/src/components/map/v3/AliveMapOverlay.jsx | Composition only; no second map/GPS/socket |
| NEW | W/client/src/components/map/v3/useAliveMapState.js | Reducer, selection, sheet and query generation |
| NEW | W/client/src/components/map/v3/FloatingMapHeader.jsx | Header contract above |
| NEW | W/client/src/components/map/v3/CategoryToolbar.jsx | Multi-layer filter contract above |
| NEW | W/client/src/components/map/v3/HorizonIntelligenceBar.jsx | Localized policy-safe count grammar |
| NEW | W/client/src/components/map/v3/QuickDetailDrawer.jsx | Detail lifecycle and action states |
| NEW | W/client/src/components/map/utils/mapActionAdapter.js | Existing domain-action bindings and idempotency |
| MODIFY | W/client/src/components/map/v3/DiscoverySheet.jsx | Controlled state, horizon slot, accessible drag/focus |
| MODIFY | W/client/src/components/map/v3/useV3MarkerRenderer.jsx | Normalize registered markers; only if this is the resolved import |
| MODIFY | W/client/src/components/map/v3/useV3MarkerRenderer.js | Update or delegate only if active; avoid divergent duplicate hook logic |
| MODIFY | W/client/src/components/map/UniversalMapModal.jsx | Verified data/layer hook integration for that host; preserve legacy consumers |
| MODIFY | M/app/(tabs)/location/index.tsx | Native header/sheet equivalents and adapter composition |
| MODIFY | M/src/hooks/map/useRealTime.ts | v2 normalized deltas, revoke and epoch handling |
| MODIFY | M/src/services/locationApi.ts | v2 snapshot/ingest adapter while retaining legacy contracts |
| NEW | W/client/src/components/map/v3/AliveMapOverlay.test.jsx | Focus, counts, races, actions and empty/error states |

Before editing either duplicate renderer hook, record which host resolves which extension. A filename existing does not prove it is the active route. The roadmap includes this dependency check rather than falsely claiming a single verified map entrypoint.

## 8. User-Journey Acceptance

1. Permission denied: map opens at last user-selected public region; browse/search works, recenter requests permission only on action.
2. First eligible dating enable: consent flow precedes discovery request; declining leaves other layers intact.
3. Tap live event: camera respects sheet; RSVP shows server result; returning preserves filters and viewport.
4. Ghost enable while socket disconnects: pending privacy state is truthful; local publication stops; reconnect fetches committed privacy before any publish.
5. Select profile then disable Dating: drawer, marker, list entry and cached motion disappear together.
6. Rapid search/pan: only newest generation updates map and counts; older responses cannot overwrite selection.
7. Deal expires while drawer is open: Claim becomes unavailable from authoritative revision; no invented countdown extension.
8. Keyboard-only and screen-reader user can find, select, act and return without interacting with canvas.