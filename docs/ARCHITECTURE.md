# WebSocket-Mobile — System Architecture

## 1. Directory Structure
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
│   │   └── domains/{auth,location,dating,events,...}.api.ts
│   │
│   ├── sockets/
│   │   ├── socketManager.ts              # Singleton connection, reconnect/backoff
│   │   ├── eventBus.ts                   # Typed emitter
│   │   └── handlers/{chat,presence,calls,map,geofence}.handlers.ts
│   │
│   ├── store/                            # Redux Toolkit
│   │   ├── index.ts
│   │   ├── slices/{auth,location,dating,chat,calls,...}.slice.ts
│   │   └── middleware/{socketMiddleware,persistMiddleware}.ts
│   │
│   ├── components/
│   │   ├── ui/                           # Design-system primitives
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
│   │       └── CallKeepBridge.ts
│   │
│   ├── hooks/
│   ├── theme/                            # tokens.ts, typography.ts, animations.ts
│   ├── navigation/
│   ├── storage/                          # MMKV wrappers (encrypted offline cache)
│   └── utils/
```

## 2. Design System Tokens (`src/theme/tokens.ts`)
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

export const glass = {
  intensity: 40,
  tint: 'dark' as const,
  borderWidth: 1,
};
```
