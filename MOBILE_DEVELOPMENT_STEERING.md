# 🎯 Mobile Application Development Steering Specification

> **Primary Source of Truth**: [all_services.md](./all_services.md)  
> **Target Platform**: React Native Expo (iOS & Android)  
> **Backend Integration**: Pure Decoupled REST API (Port 4000) & Socket.IO Engine  
> **Development Directive**: Every feature, API service, socket handler, and screen implemented in this repository **MUST** strictly align with `all_services.md`.

---

## 📌 1. Source of Truth & Steering Directive

1. **`all_services.md` is the Absolute Source of Truth**:
   All developers, autonomous subagents, and AI assistants working on `WebSocket-Mobile` **must inspect `all_services.md` prior to creating or editing components**.
2. **Backend Services Are Shared & Unchanged**:
   The backend services (`WebSocket/src/services/`) on Port 4000 serve both Web and Mobile. **Do NOT write custom server-side routes for mobile.** Consume the exact REST endpoints and Socket.IO events specified in Section 4 of `all_services.md`.

---

## ⚖️ 2. Platform Distinctions: Web Application vs. Mobile Application

| Architectural Domain | 💻 Web Application (`client/src/`) | 📱 Mobile Application (`WebSocket-Mobile/`) |
|---|---|---|
| **UI Framework** | React 18 + Vite + Tailwind CSS | React Native + Expo Router v3 |
| **State Hydration** | Redux Toolkit (In-Memory) | Redux Toolkit + **MMKV Offline Persistence** |
| **Media WebRTC** | Browser WebRTC (`RTCPeerConnection`) | Native WebRTC (`react-native-webrtc`) |
| **Map Rendering** | 2D Leaflet (`react-leaflet`) / 3D Three.js | React Native Maps / Mapbox + Custom Overlay Layer |
| **Hardware & Native** | Web MediaDevices, DOM events | Camera Roll (`expo-image-picker`), Expo Push, Haptics |
| **Location Privacy** | Ghost Mode Banner + Browser GPS | Background Geolocation + Ghost Mode Banner |

---

## 🚀 3. Sequential Milestone Execution Plan for Mobile Completion

Subagents assigned to mobile development will execute the remaining work in **5 Sequential Milestones**:

```
┌────────────────────────────────────────────────────────────────────────────────────────┐
│                        SEQUENTIAL MOBILE DEVELOPMENT MILESTONES                        │
│                                                                                        │
│  [Milestone 1] ➔ [Milestone 2] ➔ [Milestone 3] ➔ [Milestone 4] ➔ [Milestone 5]         │
│  Core API & Auth   Real-Time Sockets Voice & Meetings   Spatial Maps      Social & Dating │
└────────────────────────────────────────────────────────────────────────────────────────┘
```

### 🎯 Milestone 1: Core API & Auth Verification
- **Target**: `src/core/api/endpoints.ts`, `authService.ts`, `userSlice.ts`.
- **Tasks**:
  - Verify all authentication routes (`POST /auth/login`, `POST /auth/register`, `POST /auth/refresh-token`).
  - Secure token storage using `expo-secure-store` / `MMKV`.

### 🎯 Milestone 2: Real-Time Sockets & Presence Integration
- **Target**: `src/services/socketClient.ts`, `chatHandlers.ts`, `presenceHandlers.ts`.
- **Tasks**:
  - Wire up Socket.IO heartbeat (`presence:heartbeat`).
  - Real-time chat message delivery queue with local offline replay (5s timeout).
  - Ringing call overlay dialogs.

### 🎯 Milestone 3: Voice Channels, Meetings & Audio Sync
- **Target**: `app/(tabs)/voice/index.tsx`, `app/(tabs)/meetings/index.tsx`, `app/call/voice-room.tsx`.
- **Tasks**:
  - Voice channel stage controls (mic toggle, leave room emission).
  - Code-based meeting join (`POST /meetings/join-by-code`).
  - Live Ludo spatial game socket sync.

### 🎯 Milestone 4: Spatial Maps, 2D Leaflet RN & Location Privacy
- **Target**: `app/(tabs)/location/index.tsx`, `useMapData.ts`, `GhostModeBanner.tsx`.
- **Tasks**:
  - 4 Canonical Hooks pattern adaptation for Mobile (`useMapData`, `useMapLayers`, `useMapState`, `useRealTime`).
  - Ghost Mode banner and MongoDB `$geoWithin` viewport querying.
  - Dating profile location blur (±1km offset).

### 🎯 Milestone 5: Social Feeds, Stories, Swiping Dating & Media Uploads
- **Target**: `app/(tabs)/index.tsx`, `app/(tabs)/dating/discover.tsx`, `StoriesScreen.tsx`.
- **Tasks**:
  - Media upload pipeline (`uploadMedia.ts` -> S3/Cloudinary) for Stories & Posts.
  - Interactive swipe deck for dating profile discovery.
  - Mutual match alert modal (`dating:match-found`).

---

## 🔒 Agent Compliance Check
Before submitting code for any mobile feature, subagents must verify:
1. Does the endpoint path match Section 4 of `all_services.md`?
2. Does the socket event name match Section 3.8 of `all_services.md`?
3. Is the UI styled using dark glassmorphism tokens (`#090d16`, `backdrop-filter` fallbacks)?
