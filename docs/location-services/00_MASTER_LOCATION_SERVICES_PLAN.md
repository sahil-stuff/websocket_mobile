# Location & Map Services Master Architecture & Verification Plan

## 📌 Executive Overview
This document serves as the central registry and master architecture plan for all **Location & Map Services** in the `WebSocket-Mobile` project. It provides a complete structural breakdown of each module, its components, code paths, expert assignments, and test verification criteria.

---

## 🏗️ System Architecture Overview

```
                               ┌─────────────────────────────────────────┐
                               │       LOCATION SERVICES CORE HUB        │
                               │      app/(tabs)/location/index.tsx      │
                               └────────────────────┬────────────────────┘
                                                    │
        ┌───────────────────────────────────────────┼───────────────────────────────────────────┐
        ▼                                           ▼                                           ▼
┌───────────────────────────────┐   ┌───────────────────────────────┐   ┌───────────────────────────────┐
│ MAP ENGINE & SENSORS          │   │ ROUTING & VOICE GUIDANCE      │   │ LOCATION FEATURE SERVICES     │
├───────────────────────────────┤   ├───────────────────────────────┤   ├───────────────────────────────┤
│ • LeafletMapView.tsx          │   │ • navigationHelper.ts         │   │ • locationApi.ts              │
│ • useMapState.ts              │   │ • speechHelper.ts             │   │ • business.tsx                │
│ • OpenStreetMap Dark Tiles    │   │ • OSRM Routing Engine         │   │ • events.tsx                  │
│ • Compass & Speed Sensors     │   │ • Turn Instruction Card       │   │ • Dating & Geofence Modals    │
└───────────────────────────────┘   └───────────────────────────────┘   └───────────────────────────────┘
```

---

## 👥 Expert Role Assignments & Work Breakdown

| Service Module | Lead Expert | Key Source Code Files | Verification Mandate |
| :--- | :--- | :--- | :--- |
| **01. Map Engine & Tiles** | Senior Frontend Developer | `src/components/map/LeafletMapView.tsx` | Ensure 3D tilt mode, OpenStreetMap dark tile filter, and zero "API KEY REQUIRED" watermarks. |
| **02. Routing & Navigation** | Application Architecture Expert | `app/(tabs)/location/index.tsx`, `locationApi.ts` | Validate route polylines, top turn cards, step advancement, and off-route recalculation. |
| **03. Voice TTS Guidance** | Mobile Platform Specialist | `src/utils/speechHelper.ts` | Verify dynamic `try/catch` loading of `expo-speech` and mute controls. |
| **04. GPS & Sensors** | Mobile Hardware Expert | `src/hooks/map/useMapState.ts` | Audit high-accuracy GPS location watching, speed calculation ($\text{km/h}$), and compass heading ($0-360^\circ$). |
| **05. Places & Geocoding** | Backend Integration Engineer | `src/services/locationApi.ts` | Validate Nominatim autocomplete, recent search storage, and selection dropdown. |
| **06. Geofencing & Alerts** | Security & Background Task Expert | `src/services/locationApi.ts` | Verify circular geofence boundary creation, entry/exit notifications, and deletion. |
| **07. Location Privacy** | Security & Privacy Engineer | `src/components/map/GhostModeBanner.tsx` | Audit Ghost Mode toggle, fuzzy radius calculation, and backend sync. |
| **08. Business Storefronts** | UI/UX Specialist | `app/(tabs)/location/business.tsx` | Audit business listings, rating stars, promo redemption, and 1-tap map routing. |
| **09. Events & Meetups** | UI/UX Specialist | `app/(tabs)/location/events.tsx` | Audit event cards, venue coordinates, RSVP toggles, and attendee counts. |
| **10. Dating Proximity** | Senior Mobile Developer | `src/hooks/map/useMapData.ts` | Verify spatial proximity calculations, distance badges, and profile pins. |
| **11. Real-Time Socket Radar**| Real-Time Systems Expert | `src/hooks/map/useRealTime.ts` | Audit Socket.IO broadcast (`LOCATION_UPDATE`, `USER_NEARBY`) and live avatar movements. |
| **12. External Maps Linking** | Senior Mobile Developer | `src/utils/navigationHelper.ts` | Validate deep-linking launcher for Google Maps, Apple Maps, and Web fallbacks. |

---

## 📊 Master Service Registry Index

- [01_MAP_ENGINE_AND_TILES.md](file:///home/shahid/projects/WebSocket-Mobile/docs/location-services/01_MAP_ENGINE_AND_TILES.md)
- [02_ROUTING_AND_NAVIGATION_ENGINE.md](file:///home/shahid/projects/WebSocket-Mobile/docs/location-services/02_ROUTING_AND_NAVIGATION_ENGINE.md)
- [03_VOICE_TTS_GUIDANCE.md](file:///home/shahid/projects/WebSocket-Mobile/docs/location-services/03_VOICE_TTS_GUIDANCE.md)
- [04_GPS_SENSORS_AND_COMPASS.md](file:///home/shahid/projects/WebSocket-Mobile/docs/location-services/04_GPS_SENSORS_AND_COMPASS.md)
- [05_PLACES_AND_GEOCODING.md](file:///home/shahid/projects/WebSocket-Mobile/docs/location-services/05_PLACES_AND_GEOCODING.md)
- [06_GEOFENCING_AND_ALERTS.md](file:///home/shahid/projects/WebSocket-Mobile/docs/location-services/06_GEOFENCING_AND_ALERTS.md)
- [07_LOCATION_PRIVACY_AND_GHOST_MODE.md](file:///home/shahid/projects/WebSocket-Mobile/docs/location-services/07_LOCATION_PRIVACY_AND_GHOST_MODE.md)
- [08_BUSINESSES_AND_STOREFRONTS.md](file:///home/shahid/projects/WebSocket-Mobile/docs/location-services/08_BUSINESSES_AND_STOREFRONTS.md)
- [09_EVENTS_AND_MEETUPS.md](file:///home/shahid/projects/WebSocket-Mobile/docs/location-services/09_EVENTS_AND_MEETUPS.md)
- [10_DATING_AND_SPATIAL_PROXIMITY.md](file:///home/shahid/projects/WebSocket-Mobile/docs/location-services/10_DATING_AND_SPATIAL_PROXIMITY.md)
- [11_REALTIME_SOCKET_RADAR.md](file:///home/shahid/projects/WebSocket-Mobile/docs/location-services/11_REALTIME_SOCKET_RADAR.md)
- [12_EXTERNAL_MAPS_DEEPLINKING.md](file:///home/shahid/projects/WebSocket-Mobile/docs/location-services/12_EXTERNAL_MAPS_DEEPLINKING.md)
- [13_QA_TESTING_AND_VERIFICATION_MATRIX.md](file:///home/shahid/projects/WebSocket-Mobile/docs/location-services/13_QA_TESTING_AND_VERIFICATION_MATRIX.md)
