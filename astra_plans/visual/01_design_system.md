# 1. Map Visual and Spatial Design System

Status: proposed specification. Requirement IDs: VIS-01, VIS-02. [Master index](../00_master_plan.md).

## 1. Visual Grammar and Exact Tokens

The map is the primary surface, not a card or landing page. Preserve geography and legible street names. Category colors communicate meaning; neutral surfaces must dominate at least 80% of the viewport. Use actual authorized avatar photos and real map tiles, not decorative illustration or arbitrary background effects.

| Token | Value | Use |
|---|---|---|
| canvas | #09080f | Map loading background and empty WebGL scene |
| surface | rgba(18, 17, 26, 0.88) | Header and sheets |
| surfaceSolid | #12111a | No-backdrop-filter and high-contrast fallback |
| surfaceRaised | #1b1926 | Hovered row or selected command |
| textPrimary | #f5f3ff | Names, counts, instructions |
| textSecondary | #c5c1d3 | Metadata |
| textMuted | #9e99b0 | Nonessential labels; still measure contrast |
| border | rgba(221, 214, 254, 0.16) | One-pixel surface boundary |
| focus | #f5f3ff | Two-pixel focus ring with 2px dark offset |
| dating | #7c3aed | Dating ring, not small text on dark backgrounds |
| match | #f43f5e | Confirmed match badge |
| datingText | #c4b5fd | Accessible small category text |
| matchText | #fda4af | Accessible small match text |
| event | #22d3ee | Scheduled/live event identity |
| active | #10b981 | Active event and online status badge |
| activeText | #6ee7b7 | Small status text |
| deal | #f59e0b | Offer ring and expiry indicator |
| danger | #fb7185 | Failed action; distinct icon and text required |
| fenceFill | rgba(124, 58, 237, 0.12) | Authorized geofence interior |
| fenceStroke | rgba(167, 139, 250, 0.72) | Two-pixel fence line |
| fenceSelected | rgba(196, 181, 253, 0.95) | Three-pixel selected line |

Glass header: blur 16px, saturation 120%; sheet/drawer: blur 20px, saturation 110%. Blur only these bounded surfaces, never the map or full viewport. At low quality use solid fallback. All UI cards, framed tools and modals use radius 8px; icon circles and category pill endcaps are exceptions for familiar control shapes.

Border treatment: 1px base border plus a noninteractive top-edge gradient from rgba(221,214,254,0.28) to rgba(221,214,254,0.06) at 110 degrees. No animated border or full-screen gradient. Surface shadow: 0 8px 24px rgba(0,0,0,0.32).

Halos are functional marker states, not scenery:

| State | Inner/outer shadow | Animation |
|---|---|---|
| Dating active | 0 0 8px rgba(124,58,237,0.45); 0 0 20px rgba(124,58,237,0.18) | None unless selected |
| Confirmed match | 0 0 8px rgba(244,63,94,0.45); 0 0 20px rgba(244,63,94,0.18) | One 240ms selection response |
| Live event | 0 0 8px rgba(34,211,238,0.50); 0 0 24px rgba(16,185,129,0.20) | Ring opacity .35 -> 0, scale 1 -> 1.4 over 1800ms |
| Flash deal | 0 0 8px rgba(245,158,11,0.45); 0 0 18px rgba(245,158,11,0.18) | No continuous pulse |

Maximum eight simultaneous pulses in the viewport, prioritized selection > live event > matching person. No flashing and no color-only status. Reduced motion removes pulses, scale responses and camera flights.

## 2. Typography, Geometry and Layer Order

Web font: Manrope with locally hosted licensed WOFF2; fallback to existing application sans until the asset is available. Mobile uses the already-loaded application font to avoid blocking map startup. Text sizes are fixed, not viewport-scaled: title 18/24px, body 14/20px, metadata 12/16px, counters 16/20px. Letter spacing 0. Tabular numerals for counters. Do not silently add remote font requests.

| Element | Normal / selected geometry | Hit target |
|---|---|---|
| Person avatar | 40 / 48px disk, 2px ring | 48 x 48px minimum |
| Event beacon | 28px diamond backing with calendar icon; 36px selected | 48 x 48px |
| Deal | 28px tag icon backing; 36px selected | 48 x 48px |
| Cluster | 40px disk, 48px for 3+ digits, count 999+ cap | 48 x 48px |
| Geofence vertex | 12px visible handle while editing | 44 x 44px |

Use screen-space sizes, not geographic meters, for markers. Anchors are bottom-center for pin-like beacons, center for avatars. Reserve full selected footprint in collision calculations so hover cannot rearrange the layout. Image failure shows sanitized initials; initials, labels and URLs must not be concatenated into unsafe HTML.

Leaflet pane order: tiles 200, geofences 350, density 360, routes 400, cluster legs 450, markers 500, selected marker 650, tooltip 700. Overlay DOM layers: header 800, toolbar 810, horizon 820, drawer backdrop 900, drawer 910, app-level alerts 1000. Compare within the correct stacking context; CSS backdrop filters create stacking contexts.

3D equivalents: terrain depth tested; fence fill above terrain by 0.2 world meters to avoid z-fighting; lines 0.3m; billboard anchors at terrain height + 1.5m. Semantic priority is implemented in label collision and render ordering, not arbitrary huge elevations. Hidden terrain markers do not remain clickable through buildings unless explicitly displayed as offscreen indicators.

## 3. Marker and Density Semantics

- Friends and dating are distinct entity layers. A person visible in both is deduplicated by server-issued entity identity and styled by selected category; do not expose identity relationships the viewer cannot access.
- Online status is not proof of a fresh location. A stale marker shows a clock icon and last-update label, suppresses pulse and extrapolation, and disappears at policy expiry.
- Events distinguish scheduled, live, ended and cancelled. Cyan identifies events; emerald secondary badge means live. Deals have actual validity windows and inventory state, not cosmetic urgency.
- Geofence overlays are owner/shared-scope only. Default hidden unless enabled; show no unauthorized personal fence geometry in public map data.
- Hotspots means privacy-thresholded density of currently eligible public activity, not a promise of individual people. Below zoom 12, show aggregate density/clusters; zoom 12-15 show clusters and prioritized entities; zoom 16+ allow individual markers up to the budget.
- Clustering is screen-space presentation, not machine learning. Reuse Leaflet.markercluster. Cluster only authorized delivered entities; clustering must not recover or imply hidden individuals.
- Label priority: selected, keyboard-focused, event live, expiring deal, people, remaining. Labels never overlap the header/sheet exclusion rectangles. At most 20 persistent labels; other names appear on focus/tap.

## 4. Basemap Styling Specification

### 4.1 Provider Strategy

Preferred launch mode: licensed, attributed native dark raster tiles. Use the current Leaflet stack. Light-to-dark filtering is an explicitly calibrated fallback, not a guarantee that all providers become identical. The native dark fallback in the mobile component must bypass inversion.

Keep attribution visible above the horizon safe inset. Do not remove watermarks, bulk-prefetch public OSM tiles, or assume public demo endpoints have production capacity. Record provider, attribution, permitted cache period and quota before enabling rollout. On tile failure retain markers on a neutral background with a retry control and unavailable-map state; never silently swap to an unlicensed endpoint.

### 4.2 Exact Raster Color Transform

Apply to the tile pane only, in this order: `invert(1)`, `saturate(0.15)`, `brightness(0.75)`, `contrast(0.90)`. Do not filter markers, photos, UI, attribution or vector routes. Treat normalized encoded sRGB channels as column vectors [red, green, blue, 1]. Alpha is unchanged.

Saturation uses the CSS luminance coefficients 0.213, 0.715, 0.072:

$$
S=\begin{bmatrix}.33105&.60775&.06120&0\\.18105&.75775&.06120&0\\.18105&.60775&.21120&0\\0&0&0&1\end{bmatrix},\quad
I=\begin{bmatrix}-1&0&0&1\\0&-1&0&1\\0&0&-1&1\\0&0&0&1\end{bmatrix}.
$$

Brightness matrix B has RGB diagonal .75 and homogeneous diagonal 1. Contrast C has RGB diagonal .90 and RGB offsets .05. Combined $M=CBSI$:

$$
M=\begin{bmatrix}
-.22345875&-.41023125&-.04131&.725\\
-.12220875&-.51148125&-.04131&.725\\
-.12220875&-.41023125&-.14256&.725\\
0&0&0&1
\end{bmatrix}.
$$

Clamp channels to [0,1]. White becomes .05 per channel, black .725; that is approximately #0d0d0d and #b9b9b9, not exactly the canvas token. If an SVG feColorMatrix is eventually used to reproduce this transform, set color-interpolation-filters to sRGB and preserve alpha; default linearRGB would differ. This is a filter specification, not a proposed SVG illustration.

No one raster matrix can independently recolor roads, parks and water. Do not promise semantic vector styling through CSS. Preserve route contrast with a 5px bright line over a 7px dark casing, both unfiltered.

### 4.3 Vector Basemap Contract

Optional phase-5 experiment: MapLibre GL JS is the proposed proven vector renderer if true vector control is approved; it is not currently a verified dependency. Keep Leaflet production fallback. Style schema version 8, Web Mercator, provider vector source ID `basemap`, provider-specific source-layer names mapped to the following canonical families during integration:

| Family / ordering | Paint definition | Zoom stops |
|---|---|---|
| background | background-color #09080f | All |
| land | fill-color #101018, opacity 1 | All |
| park | fill-color #11221e, opacity .8 | All |
| water | fill-color #091c24, opacity 1 | All |
| industrial | fill-color #1b1922, opacity .65 | 11+ |
| building | fill-color #22202d; outline #373342 | 14+ |
| road casing | line-color #09080f; round joins/caps | Minor width 2/5/11px at z12/16/20 |
| minor road | line-color #37343f | Width .7/2/6px at z12/16/20 |
| major road | line-color #625d70 | Width 1.5/4/10px at z10/15/20 |
| highway | line-color #857a99 | Width 2/5/12px at z10/15/20 |
| boundary | line-color #82708e; dash [3,3], opacity .5 | Width 1px |
| place label | text-color #e5e0ee; halo #09080f, width 1.5px | Size 12/14/16px at z6/12/16 |
| road label | text-color #aaa4b8; halo #09080f, width 1px | Size 11/12px at z14/18 |

Interpolate numeric zoom stops linearly. Render labels after geographic geometry but below application markers. Filter point-of-interest clutter by category/zoom; keep emergency/transport context legible. Use provider glyphs with a licensed font and localized names; never assume a particular vector schema's source-layer names without inspecting tile metadata.

## 5. Responsive and Accessible Outcomes

- Support 320 x 568, 390 x 844, 768 x 1024 and 1440 x 900 CSS pixels; 200% text scaling and long translations are required cases.
- Header edge inset 12px phone, 24px desktop plus safe area. Toolbar wraps to a second row at narrow width rather than hiding active selections. Measure overlay rectangles for camera exclusion.
- Minimum body contrast 4.5:1; large text and meaningful graphic boundaries 3:1. Measure composited glass over both bright and dark tile fixtures; raise opacity or use solid fallback where necessary.
- Lucide icons: Flame, Heart, CalendarDays, Tags, Search, Ghost, LocateFixed, X, ChevronUp and ChevronDown. Category icons retain short labels; icon-only actions have accessible names and hover/focus tooltips.
- Respect reduced motion, forced colors and screen-reader order. Map entities must have a synchronized accessible list; canvas alone is insufficient.
- Use fixed control heights 48px where feasible, but permit wrapped text rows to grow. No clipped labels, nested decorative cards, flashing beacons or automatic camera motion on hover.

## 6. File Ownership and Acceptance

| Change | Path | Responsibility |
|---|---|---|
| NEW | W/client/src/components/map/v3/alive-map-tokens.css | Scoped CSS variables; no global theme rewrite |
| MODIFY | W/client/src/components/map/v3/v3-social-presence.css | Marker dimensions, status and halo rules |
| MODIFY | W/client/src/components/map/v3/v3-discovery-sheet.css | Sheet surfaces, safe areas, focus styling |
| MODIFY | W/client/src/components/map/v3/AvatarMarker.jsx | Safe avatar content, status and selection visuals |
| MODIFY | W/client/src/components/map/v3/TieredMarker.jsx | Shared event/deal shape grammar without a second marker hierarchy |
| NEW | W/client/src/components/map/utils/basemapStyle.js | Provider-aware raster and optional vector style descriptors |
| MODIFY | M/src/components/map/LeafletMapView.tsx | Equivalent tile-pane styles and unfiltered overlays |
| MODIFY | W3/frontend/src/services/MapEngine.js | Palette, terrain/label contrast and bounded effects |
| MODIFY | W/client/src/services/location3d/MapEngine.js | Same visual contract after verifying its renderer API |

Accept only after composited contrast checks, tile loading/attribution screenshots, avatar image-failure fixtures, zero overlay collisions at all target widths, and 2D/3D category consistency. Numerical styling here is a starting contract; contrast or performance failure takes precedence over ornamental fidelity, with token changes documented.