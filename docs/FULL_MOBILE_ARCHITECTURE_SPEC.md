# React Native (Expo) Mobile Architecture — Full Specification

**Target stack:** Expo SDK 51+, React Native, TypeScript, Redux Toolkit, Socket.io, react-native-webrtc  
**Backend:** Node.js, Express, MongoDB, Socket.io, WebRTC signaling  
**Scope:** 100% feature parity with the 33-domain web backend  

---

## Table of Contents

1. [Core Architecture & Design Patterns](#1-core-architecture--design-patterns)
2. [Complete Project Directory Tree](#2-complete-project-directory-tree)
3. [State Management & Socket.io Integration](#3-state-management--socketio-integration)
4. [Feature Domain Breakdown](#4-feature-domain-breakdown)
5. [Implementation Roadmap (Phase 1–6)](#5-implementation-roadmap-phase-16)
6. [Open Gaps & Architectural Enhancements](#6-open-gaps--architectural-enhancements)

---

## 1. Core Architecture & Design Patterns

### 1.1 Architecture Style
**Feature-First Clean Architecture** combined with **Domain-Driven Design (DDD)**. Each domain (chat, location, dating, calls, etc.) is a self-contained vertical slice with its own state, API layer, hooks, and UI components — keeping domains independently testable and modular.

### 1.2 Layering

| Layer | Location | Responsibility |
|---|---|---|
| **Navigation** | `app/` | Expo Router file-based routing — tabs, stacks, modals, deep links |
| **Core** | `src/core/` | Cross-cutting infrastructure: HTTP client, socket bus, secure storage, theme tokens, permissions |
| **Features** | `src/features/` | Isolated domain logic — state slices, hooks, API calls, domain-specific UI |
| **Shared** | `src/shared/` | Reusable, domain-agnostic UI components and utility hooks |
| **Store** | `src/store/` | Redux Toolkit root store composition |

### 1.3 State Management
- **Redux Toolkit** for global, persisted application state (auth session, active conversation, presence map, call state).
- **Axios + Custom Hooks / RTK Query** for REST data fetching, caching, and invalidation.
- **Socket.io subscriptions** for real-time push events, dispatched into Redux via a typed event-to-action mapping layer.

### 1.4 Styling & Aesthetics
- **NativeWind** (Tailwind CSS syntax for React Native) for utility-first styling.
- **Dark mode by default**, with a light-mode toggle stored in settings.
- **Glassmorphism** blur surfaces via `expo-blur` for cards, modals, and navigation chrome.
- **react-native-reanimated** for 60fps native-thread animations.
- **react-native-gesture-handler** for all swipe/drag/pinch interactions.

---

## 2. Complete Project Directory Tree

```
WebSocket-Mobile/
├── app/                                        # Expo Router (file-based navigation)
│   ├── _layout.tsx                             # Root layout: providers, fonts, splash screen
│   ├── (auth)/
│   │   ├── login.tsx
│   │   ├── register.tsx
│   │   ├── forgot-password.tsx
│   │   └── verify-otp.tsx
│   │
│   ├── (tabs)/
│   │   ├── _layout.tsx                         # Bottom tab navigator
│   │   ├── index.tsx                           # Home / activity feed
│   │   │
│   │   ├── chats/
│   │   │   ├── _layout.tsx
│   │   │   ├── index.tsx                       # Chat list (direct + group)
│   │   │   ├── [chatId].tsx                    # 1-on-1 conversation thread
│   │   │   └── group/
│   │   │       ├── [groupId].tsx               # Group conversation thread
│   │   │       ├── members.tsx                 # Member list + roles
│   │   │       └── invite.tsx                  # Invite link generator
│   │   │
│   │   ├── location/                           # PRIMARY PARENT HUB
│   │   │   ├── _layout.tsx
│   │   │   ├── index.tsx                       # Interactive map engine
│   │   │   │
│   │   │   ├── dating/
│   │   │   │   ├── index.tsx                   # Swipe deck
│   │   │   │   ├── matches.tsx                 # Mutual matches list
│   │   │   │   ├── profile-setup.tsx           # Dating profile editor
│   │   │   │   └── filters.tsx                 # Age/distance/goals filters
│   │   │   │
│   │   │   ├── events/
│   │   │   │   ├── index.tsx                   # Nearby events map + list
│   │   │   │   ├── [eventId].tsx               # Event detail + RSVP
│   │   │   │   ├── create.tsx                  # Event creation form
│   │   │   │   └── attendees.tsx               # Attendee list (public/anon)
│   │   │   │
│   │   │   ├── business/
│   │   │   │   ├── index.tsx                   # Nearby business directory
│   │   │   │   ├── [businessId].tsx            # Business detail view
│   │   │   │   └── owner-dashboard.tsx         # Business owner management
│   │   │   │
│   │   │   ├── geofences/
│   │   │   │   ├── index.tsx                   # Active geofence list
│   │   │   │   └── manage.tsx                  # Create/edit geofence zones
│   │   │   │
│   │   │   └── privacy.tsx                     # Ghost mode, precision radius
│   │   │
│   │   ├── communities/
│   │   │   ├── index.tsx                       # Community directory
│   │   │   └── [communityId]/
│   │   │       ├── index.tsx                   # Community home
│   │   │       └── channel/
│   │   │           └── [channelId].tsx         # Channel chat room
│   │   │
│   │   ├── stories/
│   │   │   ├── index.tsx                       # Story rail
│   │   │   ├── camera.tsx                      # Capture + AR filters
│   │   │   └── [storyId].tsx                   # Story viewer
│   │   │
│   │   ├── vlogs/
│   │   │   ├── index.tsx                       # Video feed
│   │   │   └── [vlogId].tsx                    # Vlog detail + comments
│   │   │
│   │   └── profile/
│   │       ├── index.tsx                       # Own profile
│   │       ├── edit.tsx                        # Edit profile
│   │       ├── friends.tsx                     # Friends list + requests
│   │       └── [userId].tsx                    # View another user's profile
│   │
│   ├── call/
│   │   ├── [id].tsx                            # Active WebRTC call screen
│   │   └── incoming.tsx                        # CallKeep native bridge screen
│   │
│   ├── voice/
│   │   ├── [roomId].tsx                        # Voice room (Discord-style)
│   │   └── create.tsx                          # Voice room creation
│   │
│   ├── meetings/
│   │   ├── index.tsx                           # Scheduled meetings list
│   │   ├── [meetingId].tsx                     # Meeting lobby / join
│   │   └── schedule.tsx                        # New meeting scheduler
│   │
│   ├── settings/
│   │   ├── index.tsx                           # Settings root
│   │   ├── security.tsx                        # Security questions, 2FA
│   │   ├── notifications.tsx                   # Push notification prefs
│   │   ├── privacy.tsx                         # Data/privacy controls
│   │   └── appearance.tsx                      # Dark mode, theme
│   │
│   └── +not-found.tsx
│
├── src/
│   ├── core/
│   │   ├── api/
│   │   │   ├── axiosClient.ts                  # Interceptors + auto token refresh
│   │   │   └── endpoints.ts                    # Centralized endpoint constants
│   │   │
│   │   ├── socket/
│   │   │   ├── socketClient.ts                 # Singleton io() instance
│   │   │   ├── socketEventBus.ts               # Typed emitter/listener registry
│   │   │   └── reconnectionHandler.ts          # Backoff + room re-subscription
│   │   │
│   │   ├── storage/
│   │   │   ├── secureStore.ts                  # expo-secure-store wrapper
│   │   │   └── mmkvStorage.ts                  # High-speed MMKV persistent storage
│   │   │
│   │   ├── theme/
│   │   │   ├── tokens.ts                       # Colors, spacing, typography
│   │   │   └── glassmorphism.ts                # Blur surface presets
│   │   │
│   │   └── permissions/
│   │       ├── locationPermissions.ts
│   │       ├── cameraPermissions.ts
│   │       └── notificationPermissions.ts
│   │
│   ├── features/
│   │   ├── auth/            { hooks/, slice.ts, api.ts, components/ }
│   │   ├── chat/             { hooks/, slice.ts, api.ts, components/ }
│   │   ├── location/         { hooks/, slice.ts, api.ts, components/ }
│   │   ├── dating/           { hooks/, slice.ts, api.ts, components/ }
│   │   ├── events/           { hooks/, slice.ts, api.ts, components/ }
│   │   ├── business/         { hooks/, slice.ts, api.ts, components/ }
│   │   ├── geofence/         { hooks/, slice.ts, api.ts, components/ }
│   │   ├── calls/            { hooks/, slice.ts, api.ts, components/ }
│   │   ├── voiceRooms/       { hooks/, slice.ts, api.ts, components/ }
│   │   ├── meetings/         { hooks/, slice.ts, api.ts, components/ }
│   │   ├── stories/          { hooks/, slice.ts, api.ts, components/ }
│   │   ├── vlogs/            { hooks/, slice.ts, api.ts, components/ }
│   │   ├── communities/      { hooks/, slice.ts, api.ts, components/ }
│   │   ├── friends/          { hooks/, slice.ts, api.ts, components/ }
│   │   └── settings/         { hooks/, slice.ts, api.ts, components/ }
│   │
│   ├── shared/
│   │   ├── components/
│   │   │   ├── Avatar.tsx
│   │   │   ├── GlassCard.tsx
│   │   │   ├── Button.tsx
│   │   │   ├── Modal.tsx
│   │   │   └── BottomSheet.tsx
│   │   ├── hooks/
│   │   │   ├── useOnlinePresence.ts
│   │   │   ├── useDebounce.ts
│   │   │   └── useAppState.ts
│   │   └── utils/
│   │       ├── formatters.ts
│   │       ├── validators.ts
│   │       └── geo.ts
│   │
│   └── store/
│       ├── index.ts                            # configureStore
│       └── rootReducer.ts
│
├── assets/
├── docs/
│   └── FULL_MOBILE_ARCHITECTURE_SPEC.md
├── app.json
├── babel.config.js
├── tailwind.config.js                          # NativeWind
└── package.json
```

---

## 3. State Management & Socket.io Integration

```
┌─────────────────────────────────────────────────────────────────┐
│                       App Root (_layout.tsx)                      │
│  ┌───────────────┐   ┌────────────────┐   ┌───────────────────┐  │
│  │ Redux Provider │   │ SocketProvider │   │ AppStateListener  │  │
│  └───────┬───────┘   └────────┬───────┘   └─────────┬─────────┘  │
└──────────┼─────────────────────┼──────────────────────┼──────────┘
           │                     │                      │
           ▼                     ▼                      ▼
  ┌─────────────────┐  ┌──────────────────┐   ┌──────────────────┐
  │ Redux Toolkit    │  │ socketClient.ts   │   │ foreground/       │
  │ Store            │  │ (singleton)        │   │ background         │
  │ - auth slice     │◄─┤ socket.on(event)   │   │ transition hooks   │
  │ - chat slice     │  │  → dispatch(action)│   └────────┬─────────┘
  │ - location slice │  │                    │            │
  │ - dating slice   │  │ socket.emit(event) │   re-subscribes /
  │ - calls slice    │  │  ← from thunks/UI  │   pauses geolocation
  │ - presence slice │  └────────┬───────────┘   watchers on
  └────────┬─────────┘           │               background
           │                     │
           ▼                     ▼
  ┌──────────────────┐  ┌────────────────────────┐
  │ Axios Client     │  │ Event → Action map       │
  │ (REST, cache,    │  │ message:new → addMsg     │
  │  token refresh)  │  │ message:reaction-updated │
  │                  │  │ message:edited            │
  │ GET /chats       │  │ message:deleted-for-me    │
  │ GET /events      │  │ message:deleted-for-everyone │
  │ POST /dating/swipe ││ user:online / user:offline │
  │ GET /communities │  │ call:incoming              │
  │                  │  │ geofence:enter / exit       │
  └────────┬─────────┘  └──────────┬──────────────────┘
           │                          │
           ▼                          ▼
  ┌─────────────────────────────────────────────┐
  │            UI Components (per feature)        │
  │  useSelector(state) + useSocketEvent(name)     │
  │  optimistic updates → reconciled on ack event  │
  └─────────────────────────────────────────────┘
```

---

## 4. Implementation Roadmap (Phases 1–6)

### Phase 1 — Foundation & Core Auth (Weeks 1–2)
- Scaffold Expo Router structure, integrate NativeWind and theme tokens
- Set up SecureStore keychain wrapper & MMKV storage
- Build Axios client with request/response interceptors and token refresh
- Implement auth feature: login, register, OTP verification, biometric unlock
- Stand up the Socket.io singleton client, tied to auth session lifecycle

### Phase 2 — Location Services Umbrella (Weeks 3–4)
- Integrate map engine (`react-native-maps` / Mapbox), GPS tracking, marker clustering
- Build geofence manager (create zones, entry/exit alert handling)
- Implement places search, routing integration, and privacy controls (ghost mode, precision radius)

### Phase 3 — Real-Time Chat (Weeks 5–6)
- Build direct and group messaging UI with virtualized `FlatList` rendering
- Add MMKV/SQLite offline cache and hydration-on-load
- Implement reactions, edit, delete-for-me/everyone, swipe-to-reply, and read receipts

### Phase 4 — WebRTC Calls & Voice (Weeks 7–8)
- Integrate `react-native-webrtc` for 1-on-1 and group calls
- Wire up `RNCallKeep` for native iOS CallKit / Android ConnectionService call UI
- Build voice channels/rooms with speaker/listener roles and spatial audio
- Implement scheduled meetings and breakout room flow

### Phase 5 — Location Sub-Services (Weeks 9–10)
- Build the dating module: swipe deck, filters, matches screen
- Build the events module: map pins, RSVP flow, anonymous attendee toggle
- Build the business directory and owner dashboard

### Phase 6 — Social & Enterprise Modules (Weeks 11–12)
- Implement Stories (camera capture, AR filters, 24-hour expiry logic)
- Implement Vlogs (video feed, comments, likes)
- Implement Communities (channels, role management)
- Build out Settings (dark mode, security questions, notification preferences, biometrics)
- Final QA pass: background/foreground socket resilience testing, push notification integration, 60fps performance profiling across core animated surfaces
