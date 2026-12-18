# Applying `location-service-astra-ui.zip` to `WebSocket-Mobile`

This drop-in package upgrades the entire Location Service (`app/(tabs)/location/*`, `src/components/map/*`, `src/hooks/map/*`, and `src/theme/astraMapTokens.ts`) to the Astra Alive Map visual design system (`#09080f` canvas, bounded glass overlays, semantic category tokens, zero-overlap header/sheet/drawer layout, and fixed backend data/privacy wiring).

## Quick Apply Steps (Ubuntu)

```bash
cd /home/shahid/projects/WebSocket-Mobile
git checkout -b feat/astra-location-ui-redesign
unzip -o /path/to/location-service-astra-ui.zip -d .
npx tsc --noEmit
```

## Included Files (15 Drop-In Source Files)
- `src/theme/astraMapTokens.ts` — Official Astra design tokens & semantic category helpers
- `app/(tabs)/location/_layout.tsx` — Safe-area dark Astra sub-tab navigation
- `app/(tabs)/location/index.tsx` — Slim, zero-overlap Alive Map host
- `src/components/map/FloatingMapHeader.tsx` — Glass top header + multi-select `CategoryToolbar`
- `src/components/map/DiscoverySheet.tsx` — Bottom-anchored `COLLAPSED`/`PEEK`/`HALF` sheet + `HorizonIntelligenceBar`
- `src/components/map/QuickDetailDrawer.tsx` — Non-clipped entity detail drawer with primary/secondary actions
- `src/components/map/GhostModeBanner.tsx` — Persistent Ghost Mode control hydrated from `AsyncStorage`
- `src/hooks/map/useMapData.ts` — Error-surfacing v2+v1 map data hook with zoom-aware deps
- `src/hooks/map/useMapState.ts` — Normalized `{ location: { latitude, longitude } }` emit + Ghost Mode guard
- `app/(tabs)/location/events.tsx` — Real `startTime`, real venue address, RSVP & Create Event modal
- `app/(tabs)/location/dating.tsx` — Dark-contrast profile modal, photo cards, fixed compatibility %
- `app/(tabs)/location/business.tsx` — Debounced search, nearby query, dark cards & create modal
- `app/(tabs)/location/geofences.tsx` — Clean owner-scoped geofence CRUD (contradictory privacy block removed)
- `app/(tabs)/location/privacy.tsx` — Authoritative Ghost Mode, fuzzy radius & visibility controls
- `app/(tabs)/location/history.tsx` — Real server history (fake San Francisco mock data removed)
