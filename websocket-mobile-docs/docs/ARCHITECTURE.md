# WebSocket-Mobile — Enterprise React Native (Expo SDK 51+) Architecture

A complete mobile architecture, design system, and phased implementation plan achieving feature parity with the 33-domain Node/Express/MongoDB/Socket.io/WebRTC platform, with Location as the primary navigation hub.

---

## 1. Project Directory Tree (Expo Router)

```
websocket-mobile/
├── app/                                  # Expo Router — file-based routing
│   ├── _layout.tsx                       # Root layout: providers, fonts, splash
│   ├── (auth)/
│   │   ├── _layout.tsx
│   │   ├── login.tsx
│   │   ├── register.tsx
│   │   ├── otp-verify.tsx
│   │   └── biometric-unlock.tsx
│   │
│   ├── (tabs)/                           # Main authenticated tab navigator
│   │   ├── _layout.tsx                   # Bottom tab bar (glass, 5 tabs)
│   │   │
│   │   ├── location/                     # PRIMARY HUB — parent tab
│   │   │   ├── _layout.tsx               # Stack for all spatial sub-services
│   │   │   ├── index.tsx                 # 2D/3D Map Canvas + layer toggle
│   │   │   ├── dating.tsx                # Swipe deck
│   │   │   ├── dating/
│   │   │   │   ├── [matchId].tsx         # Match detail / chat handoff
│   │   │   │   └── profile-editor.tsx
│   │   │   ├── events.tsx                # Nearby events list/map
│   │   │   ├── events/[eventId].tsx      # Event detail + RSVP
│   │   │   ├── geofences.tsx             # Active zones list
│   │   │   ├── geofences/create.tsx      # Zone boundary drawer
│   │   │   ├── business.tsx              # Nearby places/business directory
│   │   │   ├── business/[placeId].tsx
│   │   │   └── privacy.tsx               # Ghost Mode + precision radius
│   │   │
│   │   ├── chat/
│   │   │   ├── _layout.tsx
│   │   │   ├── index.tsx                 # Threads: DM + group + community
│   │   │   ├── [threadId].tsx            # Message list (swipe-reply, reactions)
│   │   │   └── [threadId]/info.tsx
│   │   │
│   │   ├── communities/
│   │   │   ├── index.tsx                 # Directory
│   │   │   ├── [communityId]/
│   │   │   │   ├── index.tsx             # Channel hierarchy
│   │   │   │   ├── channel/[channelId].tsx
│   │   │   │   ├── voice-channel/[channelId].tsx
│   │   │   │   └── members.tsx
│   │   │   └── groups/[groupId].tsx      # Private groups
│   │   │
│   │   ├── feed/
│   │   │   ├── index.tsx                 # Posts activity feed
│   │   │   ├── stories.tsx               # Story rail + viewer
│   │   │   ├── vlogs.tsx                 # Vertical video feed
│   │   │   ├── polls/[pollId].tsx
│   │   │   └── questions/[questionId].tsx
│   │   │
│   │   └── profile/
│   │       ├── index.tsx                 # Own profile, dashboard widgets
│   │       ├── friends.tsx
│   │       ├── settings/
│   │       │   ├── index.tsx
│   │       │   ├── notifications.tsx
│   │       │   ├── privacy.tsx
│   │       │   └── security-2fa.tsx
│   │       └── analytics.tsx
│   │
│   ├── (modals)/                         # Presented modals, not tabs
│   │   ├── call/[callId].tsx             # Full-screen WebRTC call UI
│   │   ├── voice-room/[roomId].tsx       # Stage audio room
│   │   ├── meeting/[meetingId].tsx       # Scheduled meeting + breakout rooms
│   │   ├── camera.tsx                    # Story/vlog capture + AR filters
│   │   ├── upload-progress.tsx
│   │   └── notification-center.tsx
│   │
│   ├── search/index.tsx                  # Global discovery search
│   └── +not-found.tsx
│
├── src/
│   ├── api/                              # REST clients — 1 file per backend domain
│   │   ├── client.ts                     # Axios instance, JWT interceptor, refresh
│   │   └── domains/{auth,location,dating,events,...}.api.ts   # 33 files
│   │
│   ├── sockets/
│   │   ├── socketManager.ts              # Singleton connection, reconnect/backoff
│   │   ├── eventBus.ts                   # Typed emitter (see §3)
│   │   └── handlers/{chat,presence,calls,map,geofence}.handlers.ts
│   │
│   ├── store/                            # Redux Toolkit (see §3)
│   │   ├── index.ts
│   │   ├── slices/{auth,location,dating,chat,calls,...}.slice.ts
│   │   └── middleware/{socketMiddleware,persistMiddleware}.ts
│   │
│   ├── components/
│   │   ├── ui/                           # Design-system primitives (see §2)
│   │   │   ├── GlassCard.tsx
│   │   │   ├── GlassHeader.tsx
│   │   │   ├── BottomSheet.tsx
│   │   │   ├── PrimaryButton.tsx
│   │   │   ├── Avatar.tsx
│   │   │   └── PresenceDot.tsx
│   │   ├── map/
│   │   │   ├── MapCanvas.tsx             # 2D/3D wrapper, viewport streaming
│   │   │   ├── MarkerCluster.tsx
│   │   │   └── LayerToggle.tsx
│   │   ├── dating/
│   │   │   ├── SwipeDeck.tsx
│   │   │   └── MatchOverlay.tsx
│   │   ├── chat/
│   │   │   ├── MessageBubble.tsx
│   │   │   ├── SwipeToReply.tsx
│   │   │   └── ReactionBar.tsx
│   │   └── calls/
│   │       ├── CallControls.tsx
│   │       └── CallKeepBridge.ts         # native call screen bridge
│   │
│   ├── hooks/                            # useLocationStream, useSocketEvent, ...
│   ├── theme/                            # tokens.ts, typography.ts, animations.ts
│   ├── navigation/                       # deep-link config, tab bar icon map
│   ├── storage/                          # MMKV wrappers (offline cache, see §3)
│   └── utils/                            # geofencing math, distance, formatting
│
├── assets/{fonts/{Outfit,Inter},images,lottie}
├── app.config.ts                         # Expo config, plugins, permissions
├── eas.json
└── package.json
```

**Key routing decision:** `/location` is a **stack**, not a flat tab — dating, events, geofences, business, and privacy are all pushed screens inside the Location tab's own navigator, matching the "parent hub" requirement. Chat, Calls, Voice Rooms, and Meetings are reachable both from their own tab and as deep links from Location (e.g., tapping a matched user opens `/chat/[threadId]` while keeping the Location tab active underneath).

---

## 2. Design System

### 2.1 Tokens (`src/theme/tokens.ts`)

```ts
export const colors = {
  bg: {
    base: '#090d16',
    surface: '#0f172a',
    surfaceRaised: '#1e293b',
    glassBorder: 'rgba(255,255,255,0.1)',
  },
  accent: {
    primary: '#0d59f2',      // electric blue — CTAs, active states
    primaryMuted: '#0d59f233',
    presence: '#22c55e',     // online/emerald
    dating: '#f43f5e',       // rose — dating/alerts
  },
  text: {
    primary: '#f8fafc',
    secondary: '#94a3b8',
    tertiary: '#64748b',
  },
};

export const spacing = { xs: 4, sm: 8, md: 16, lg: 24, xl: 32, xxl: 48 };

export const radius = { sm: 8, md: 14, lg: 20, pill: 999 };

export const typography = {
  display: { family: 'Outfit-SemiBold', size: 28, lineHeight: 34 },
  h1: { family: 'Outfit-Medium', size: 22, lineHeight: 28 },
  body: { family: 'Inter-Regular', size: 15, lineHeight: 22 },
  caption: { family: 'Inter-Regular', size: 12, lineHeight: 16 },
};

export const glass = {
  intensity: 40,             // expo-blur intensity
  tint: 'dark' as const,
  borderWidth: 1,
};
```

### 2.2 Core Reusable Components

| Component | Purpose | Notes |
|---|---|---|
| `GlassCard` | Blurred surface container | `expo-blur` + `BlurView`, 1px `glassBorder`, used for map info sheets, profile cards |
| `GlassHeader` | Translucent nav header | Sticky, blurs content scrolling beneath it |
| `BottomSheet` | Modal sheet (RSVP, filters, call actions) | Built on `@gorhom/bottom-sheet`, spring physics via Reanimated |
| `SwipeDeck` | Dating card stack | `react-native-gesture-handler` PanGesture + Reanimated `useAnimatedStyle`, rotation tied to X translation |
| `MapCanvas` | Map wrapper | `@rnmapbox/maps` (3D buildings/terrain support) or `react-native-maps` for 2D-only fallback; viewport-bounded marker streaming via socket |
| `CallControls` | In-call button row | Mute/camera/speaker/end, `RNCallKeep` integration for native call screen |
| `PresenceDot` | Emerald online indicator | Reused across chat, friends, dating |
| `MessageBubble` | Chat message | Swipe-to-reply via `Swipeable`, long-press reaction picker |

### 2.3 Motion Principles

- All interactive elements use `withSpring` (damping ~15, stiffness ~150), never linear `withTiming` for gestures.
- Tab switches: shared-element style crossfade + 8px vertical slide.
- Swipe deck: card rotates ±12° max, exits at 1.2x screen width with velocity-based fling.
- Haptics (`expo-haptics`) on: match, RSVP confirm, geofence entry, message send.

---

## 3. State Management & Socket Architecture

### 3.1 Redux Toolkit Store Shape

```
store/
├── auth        — user, tokens, biometric state
├── location    — currentPosition, ghostMode, precisionRadius, viewportBounds
├── map         — visibleLayers (users|events|places|geofences), clusteredMarkers
├── dating      — deck, filters, matches, swipeHistory (undo buffer)
├── events      — nearbyEvents, myRsvps
├── geofences   — activeZones, entryExitLog
├── chat        — threadsById, messagesByThread, typingIndicators, unreadCounts
├── calls       — activeCall{callId, participants, mediaState}, callHistory
├── voice       — activeChannel/activeRoom, speakerList, handRaiseQueue
├── communities — joinedCommunities, channelHierarchy, memberRoles
├── feed        — posts, stories, vlogs, polls, questions (each paginated)
├── friends     — friendsList, pendingRequests
├── notifications — center items, unreadBadgeCount
├── settings    — preferences, 2FA state
└── ui          — activeSheet, toastQueue, connectionBanner
```

Each slice follows RTK's `createSlice` + `createAsyncThunk` for REST calls; real-time updates are dispatched from socket handlers directly (not via thunks) to avoid HTTP round-trips for live data (presence, new messages, map marker deltas).

### 3.2 Typed Socket Event Bus (`src/sockets/eventBus.ts`)

```ts
type ServerToClientEvents = {
  'chat:message': (payload: MessagePayload) => void;
  'presence:update': (payload: PresenceUpdate) => void;
  'call:incoming': (payload: CallOffer) => void;
  'call:ice-candidate': (payload: IceCandidate) => void;
  'map:marker-delta': (payload: MarkerDelta) => void;
  'geofence:entry': (payload: GeofenceEvent) => void;
  'geofence:exit': (payload: GeofenceEvent) => void;
  'dating:match': (payload: MatchPayload) => void;
  'voice:speaker-changed': (payload: VoiceRoomState) => void;
};

type ClientToServerEvents = {
  'chat:send': (payload: OutgoingMessage) => void;
  'map:viewport-update': (payload: ViewportBounds) => void;
  'call:offer': (payload: CallOffer) => void;
  'presence:heartbeat': () => void;
};

export const socket: TypedSocket<ServerToClientEvents, ClientToServerEvents> =
  io(API_BASE_URL, { transports: ['websocket'], autoConnect: false });
```

A `socketMiddleware.ts` bridges bus events to Redux dispatches, keyed by a lookup table (`eventToActionMap`), so adding a new domain event is a one-line addition, not a new middleware.

### 3.3 Offline Persistence (MMKV)

- `react-native-mmkv` for synchronous, encrypted key-value storage (auth tokens, last-known location, cached thread list, draft messages).
- `redux-persist` with an MMKV storage adapter persists: `auth`, `chat.threadsById` (metadata only, not full history), `settings`, `dating.filters`.
- Message history beyond the last N cached messages per thread is paginated from REST on thread open; MMKV cache is a fast-boot layer, not the source of truth.
- Outbox pattern for chat: messages sent while offline are queued in MMKV and flushed on reconnect, with optimistic UI + `pending/failed/sent` status per bubble.

---

## 4. Phased Implementation Plan

### Phase 1 — Foundation (Auth, Navigation, Design System)
- Scaffold Expo Router tree above; configure `app.config.ts` (permissions: location-always, camera, microphone, notifications, background modes).
- Implement token/typography/color system; build `GlassCard`, `GlassHeader`, `PrimaryButton`, `BottomSheet`.
- Auth flow: login, register, OTP, biometric unlock, JWT auto-refresh interceptor.
- **Verify:** cold boot → splash → auth → tab shell renders on iOS + Android; token refresh survives app backgrounding.

### Phase 2 — Location Hub Core
- `MapCanvas` with 2D rendering, viewport-bounded marker streaming over sockets, marker clustering.
- Ghost Mode + precision radius fuzzing (privacy screen), background location task (`expo-location` + `TaskManager`).
- Geofence CRUD + background entry/exit push triggers.
- **Verify:** map streams live markers only within visible bounds; ghost mode measurably degrades reported precision; geofence push fires with app killed.

### Phase 3 — Dating, Events, Places
- `SwipeDeck` gesture stack, filters, match overlay, profile editor.
- Events list/map + RSVP flow with public/anonymous attendee toggle.
- Business/places directory with categorized search.
- **Verify:** swipe produces correct optimistic match state and undo buffer; RSVP privacy toggle persists and is respected in attendee list rendering.

### Phase 4 — Realtime Communication
- Chat (threads, swipe-to-reply, reactions, edit/delete, read receipts) wired to typed socket bus.
- Calls: WebRTC signaling + `RNCallKeep` native call screen; Voice Channels and Voice Rooms (speaker/listener roles, hand raise, spatial audio); Meetings with lobby/breakout rooms.
- **Verify:** message delivery/read-receipt round-trip under simulated network loss; incoming call shows native call screen from killed-app state.

### Phase 5 — Social & Content
- Stories (capture, AR filter pipeline, 24h expiry, viewer list), Vlogs feed, Posts feed, Polls, Questions/Q&A, Communities + Groups hierarchy, Friends, Discovery search.
- Upload pipeline (image/audio/video → S3/Cloudinary) with progress modal.
- **Verify:** story expires and disappears client-side at 24h boundary without server round-trip; upload resumes after connectivity drop.

### Phase 6 — Platform Hardening & Polish
- Settings (notifications, 2FA, data privacy), Notification center + APNs/FCM wiring, Analytics/Dashboard widgets.
- Performance pass: list virtualization audits, Reanimated worklet profiling, bundle size/Hermes checks.
- Accessibility pass (dynamic type, screen reader labels on map/chat/call controls), crash reporting (Sentry) and EAS build/submit pipelines.
- **Verify:** cold-start under 2s on mid-tier device; VoiceOver/TalkBack can complete a full RSVP and send-message flow.

---

## Key Architectural Notes

- **Background location** is the highest-risk native integration — budget extra time for iOS "Always Allow" permission UX and Android foreground-service notification requirements.
- **RNCallKeep** requires native config (Info.plist entries, Android manifest service) that EAS managed workflow needs a config plugin for — confirm early whether a custom dev client is needed.
- Consider `@rnmapbox/maps` over `react-native-maps` specifically for the 3D buildings/elevation requirement (Module 3); `react-native-maps` alone won't satisfy that without a native 3D layer.
