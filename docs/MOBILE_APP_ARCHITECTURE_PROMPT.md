# 🚀 Comprehensive React Native Mobile Architecture & Feature Requirements Prompt

---

### **SYSTEM INSTRUCTION FOR CLAUDE AI:**
You are a Principal Mobile Systems Architect designing a production-grade, enterprise-ready **React Native (Expo SDK 51+)** mobile application architecture for iOS and Android.

The existing backend is a high-performance **Node.js, Express, MongoDB, Socket.io, and WebRTC** server. The web frontend currently features 33 domain services. The goal is to architect a mobile application with **100% feature parity**, enterprise clean architecture, and native device capabilities.

---

## 🏛️ SECTION 1: CORE ARCHITECTURE & DESIGN PATTERNS

1. **Architecture Style**: Feature-First Clean Architecture with Domain-Driven Design (DDD).
2. **Directory Structure**:
   - Expo Router (`app/`) file-based navigation (Tabs, Stack, Modals).
   - Core Layer (`src/core/`): Axios client with auto-token refresh, Socket.io singleton event bus, Encrypted `expo-secure-store` Keychain storage, and Native Theme design tokens.
   - Feature Modules (`src/features/`): Isolated domain logic, hooks, state slices, and UI components.
   - Shared Layer (`src/shared/`): Common UI components (Glassmorphism, Avatars, Buttons, Modals) and custom hooks.
3. **State Management**: Redux Toolkit for persistent state, RTK Query / Axios for REST APIs, and Socket.io subscriptions for real-time events.
4. **Styling & Aesthetics**: NativeWind (Tailwind CSS for React Native), dark mode by default, glassmorphism blur effects (`expo-blur`), smooth 60fps animations (`react-native-reanimated`).

---

## 🗺️ SECTION 2: LOCATION SERVICES (PRIMARY PARENT HUB ARCHITECTURE)

In this platform, **Location Services (`/location`)** is the primary parent umbrella service. It houses the map engine, geofencing, and location-dependent sub-services.

### **1. Core Location & Map Engine (`app/(tabs)/location/`)**
- **Interactive 2D/3D Map**: `react-native-maps` / Mapbox GL with viewport-bounded marker rendering, geohash clustering, and Three.js 3D overlay support.
- **GPS Location Tracking**: `expo-location` with high-accuracy background location updates.
- **Geofence Manager**: Real-time background geofence creation, entry/exit alert triggers (`geofence.routes.js`).
- **Places & Routing Engine**: OSRM turn-by-turn routing, place bookmarks, and search autocomplete (`places.routes.js`, `routing.routes.js`).
- **Location Privacy & Ghost Mode**: Precision radius control, ghost mode toggles, location history logging (`location.js`, `privacy.routes.js`).

### **2. Location Sub-Service: Dating & Matches (`app/(tabs)/location/dating/`)**
- **Location-Based Matching**: Discover nearby users based on distance radius and shared interests.
- **60fps Swipe Cards**: Native gesture-driven Tinder/Bumble style cards (`react-native-gesture-handler` + `reanimated`).
- **Dating Profile & Preference Filters**: Age, distance radius, relationship goals, dating likes, mutual matches screen (`dating.routes.js`, `discovery.routes.js`).

### **3. Location Sub-Service: Events & Discovery (`app/(tabs)/location/events/`)**
- **Nearby Events Map Pins**: Geolocation-filtered event cards and interactive map markers.
- **Event Management**: Create event, upload event banners, manage date/time/location.
- **RSVP & Privacy Controls**: Show/hide real user names in event attendee lists (Public RSVP vs Anonymous RSVP toggle) (`event.routes.js`).

### **4. Location Sub-Service: Business & Places (`app/(tabs)/location/business/`)**
- **Nearby Business Directory**: Local business listings, services catalog, business detail view, and business owner dashboard (`business.routes.js`).

---

## 💬 SECTION 3: REAL-TIME MESSAGING & CALLS ARCHITECTURE

### **1. Direct & Group Chat (`app/(tabs)/chats/`)**
- **Direct Messaging**: Instant 1-on-1 text, voice notes, image/video attachments, read receipts.
- **Message Operations (Auto-Rendering)**:
  - Reactions (❤️, 👍, 😂, etc.) with real-time socket updates (`message:reaction-updated`).
  - Message Edit with live content update (`message:edited`).
  - Delete for Me (`message:deleted-for-me`) & Delete for Everyone (`message:deleted-for-everyone`).
  - Swipe-to-Reply & Thread jump.
- **Enterprise Group Chats**: Admin/member roles, 3-dots context menu, group invite links, member count (`group.routes.js`).
- **Performance**: `FlatList` with `React.memo` cell rendering and local SQLite / SecureStore message caching.

### **2. WebRTC Voice & Video Calls (`app/call/[id]`)**
- **1-on-1 & Group Video Calls**: `react-native-webrtc` native media pipelines.
- **Native Call UI (`RNCallKeep`)**: Trigger iOS CallKit and Android ConnectionService native full-screen incoming call screens.
- **In-Call Controls**: Camera flip, mic mute, speaker toggle, picture-in-picture video preview.

### **3. Voice Channels & Voice Rooms (`app/voice/`)**
- **Discord-Style Voice Rooms**: Low-latency voice channels with speaker/listener roles, pre-join screen, spatial audio, and room management (`voiceChannel.routes.js`, `voiceRoom.routes.js`).

### **4. Scheduled Meetings (`app/meetings/`)**
- **Meeting Management**: Schedule meetings, instant join links, breakout room sessions (`meeting.routes.js`).

---

## 📱 SECTION 4: SOCIAL, MEDIA & ENTERPRISE MODULES

1. **Stories (`app/stories/`)**: Snapchat-style 24-hour stories, camera recorder (`expo-camera`), AR face filter support (`story.routes.js`).
2. **Vlogs (`app/vlogs/`)**: Video feeds (`expo-av`), video comments, likes (`vlog.routes.js`).
3. **Communities (`app/communities/`)**: Category-based public communities, channel chat rooms (`community.routes.js`).
4. **Friends & Profiles (`app/profile/`)**: Friend request system, online presence indicator (`useOnlinePresence`), social profile views (`user.routes.js`, `friend.routes.js`).
5. **Settings & Security (`app/settings/`)**: Dark mode switcher, security questions modal, push notification preferences, biometric authentication (`settings.routes.js`).

---

## 🎯 REQUIRED OUTPUT FROM CLAUDE AI:
Please provide:
1. **Complete Mobile Project Directory Tree** (showing every folder, screen file, hook, slice, and core service).
2. **State Management & Socket.io Integration Architecture Diagram** (how Redux Toolkit, Axios interceptors, and Socket.io event listeners synchronize live data across background/foreground states).
3. **Step-by-Step Implementation Roadmap** (Phase 1 to Phase 6) prioritizing Core Auth, Location Services Umbrella, Real-time Chat, WebRTC Calls, and Social Modules.
