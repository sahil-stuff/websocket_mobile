# 📱 Enterprise React Native (Expo) Mobile Architecture & Design System Prompt

> **Instructions for Claude**: Please review this comprehensive specification covering our **33 backend domain services** and design an **Enterprise-Grade React Native (Expo SDK 51+) Mobile Architecture**, **Design System**, and **Systematic Implementation Roadmap**.

---

## 🎯 Project Goal & Context

We are building a flagship, enterprise-grade React Native mobile application (`WebSocket-Mobile`) for iOS and Android that achieves **100% feature parity** with our Node.js, Express, MongoDB, Socket.io, and WebRTC web platform.

### Key Correction from Desktop Web App:
In the web desktop view, features were laid out horizontally. On mobile, **Location Services (`/location`) is the PRIMARY PARENT HUB** that encapsulates all spatial sub-services:
1. 📍 **Interactive 2D/3D Map Canvas & Routing** (`/location`)
2. 💕 **Dating Swipe Deck & Mutual Matches** (`/location/dating`)
3. 🎉 **Nearby Geolocation Events & RSVP** (`/location/events`)
4. 🏢 **Geofence Boundary Alerts & Zones** (`/location/geofences`)
5. 🏪 **Nearby Places & Business Directory** (`/location/business`)
6. 👻 **Location Privacy (Ghost Mode & Precision Radius)** (`/location/privacy`)

---

## 🎨 UI/UX & Aesthetics Requirements (CRITICAL)

The mobile UI must **NOT** look like a simple prototype or standard default UI. It must look like a **billion-dollar modern mobile app** (e.g. Linear, Spotify, Telegram, Apple Fitness):

1. **Color Palette & Dark Mode**:
   - Deep obsidian background `#090d16` with dark slate card surfaces `#0f172a` and `#1e293b`.
   - Vibrant neon electric blue `#0d59f2` primary accents, emerald green `#22c55e` presence indicators, and rose `#f43f5e` dating/alert highlights.
2. **Glassmorphism & Surfaces**:
   - Translucent glassmorphism headers, navigation bars, and modal sheets using `expo-blur` with subtle 1px borders (`rgba(255, 255, 255, 0.1)`).
3. **Fluid Micro-Animations**:
   - Smooth 60fps gesture-driven animations powered by `react-native-reanimated` v3 and `react-native-gesture-handler`.
   - Native spring physics on swipe cards, button presses, and tab switches.
4. **Typography**:
   - Custom modern typography (Outfit / Inter), crisp hierarchy, and clear micro-copy.

---

## 🏛️ Comprehensive Backend Domain Inventory (33 Modules)

The architecture and state management must support all 33 backend domain modules:

| Domain | Route File | Responsibilities on Mobile |
|---|---|---|
| 1. **Auth** | `auth.routes.js` | Login, Register, OTP verification, Biometric unlock (FaceID/Fingerprint), JWT auto-refresh |
| 2. **Location Hub** | `location.js` | Parent hub, GPS tracking, Ghost Mode, precision radius fuzzing, background location |
| 3. **3D Location** | `location3DRoutes.js` | 3D buildings, landmarks, elevation layer |
| 4. **Map Engine** | `map.routes.js` | Viewport-bounded marker streaming, pin clustering, custom map layers |
| 5. **Dating** | `dating.routes.js` | Swipe deck gesture card stack, age/distance filters, mutual match overlays, profile editor |
| 6. **Events** | `event.routes.js` | Geolocation event pins, RSVP flow, Public vs Anonymous attendee privacy toggle |
| 7. **Geofences** | `geofence.routes.js` | Active geofence list, zone boundary creation, entry/exit background push triggers |
| 8. **Places** | `places.routes.js` | Categorized nearby points of interest (cafes, hubs, ATMs), place search |
| 9. **Business** | `business.routes.js` | Business profiles, owner management dashboard, special offers |
| 10. **Routing** | `routing.routes.js` | OSRM turn-by-turn route navigation, ETA calculation |
| 11. **Unified Map** | `unifiedMap.routes.js` | Multi-layer toggle (Users + Events + Places + Geofences on single map) |
| 12. **Chat** | `chat.routes.js` | 1-on-1 direct conversations & group messaging threads |
| 13. **Messages** | `message.routes.js` | Swipe-to-reply, emoji reactions, message edit, delete for me / for everyone, read receipts |
| 14. **Calls** | `call.routes.js` | 1-on-1 WebRTC video/voice call signaling, `RNCallKeep` native call screen bridge |
| 15. **Voice Channels**| `voiceChannel.routes.js` | Discord-style persistent community voice channels |
| 16. **Voice Rooms** | `voiceRoom.routes.js` | Stage audio rooms with speaker/listener roles, hand raising, spatial audio |
| 17. **Meetings** | `meeting.routes.js` | Scheduled multi-user video meetings, meeting lobby, breakout rooms |
| 18. **Stories** | `story.routes.js` | 24-hour ephemeral story rail, camera capture, AR filters, viewer list |
| 19. **Vlogs** | `vlog.routes.js` | Short vertical video feed, comments, likes, video upload |
| 20. **Communities** | `community.routes.js` | Public communities directory, channel hierarchy, member role permissions |
| 21. **Groups** | `group.routes.js` | Private chat groups, admin controls, invite link generation |
| 22. **Friends** | `friend.routes.js` | Friend requests, friends list, mutual friend discovery |
| 23. **Discovery** | `discovery.routes.js` | Global search across users, communities, events, and places |
| 24. **Posts** | `post.routes.js` | Social activity feed posts, media attachments, comments |
| 25. **Polls** | `poll.routes.js` | Interactive real-time voting polls in chats & feeds |
| 26. **Questions** | `question.routes.js` | Community Q&A forum, upvoting, accepted answers |
| 27. **Settings** | `settings.routes.js` | Dark mode, notification preferences, security questions, 2FA, data privacy |
| 28. **Notifications**| `notification.routes.js` | In-app notification center & APNs / FCM push notifications |
| 29. **Analytics** | `analytics.routes.js` | User usage stats, activity summary |
| 30. **Dashboard** | `dashboard.routes.js` | User home dashboard widgets & metrics |
| 31. **User Profile** | `user.routes.js` | Profile avatar upload, bio, social links, blocked users |
| 32. **Upload** | `upload.routes.js` | Image, audio, video media upload to S3/Cloudinary |
| 33. **Index/System** | `index.js` | System health, service registry |

---

## 🛠️ Requested Deliverables from Claude

Claude, please provide:

1. **Refined Enterprise Project Directory Tree (`app/` and `src/`)**:
   - Complete Expo Router file tree, showing all routes, tabs, modals, and sub-stacks.
2. **Design System & Component Library Specification**:
   - Styling tokens (`colors`, `spacing`, `typography`, `glassmorphism`), reusable components (`GlassCard`, `SwipeDeck`, `MapCanvas`, `CallControls`, `BottomSheet`).
3. **State Management & Socket.io Architecture**:
   - Redux Toolkit store structure, typed socket event bus, and offline MMKV storage persistence.
4. **Step-by-Step Phased Implementation Plan (Phases 1–6)**:
   - A clear, systematic breakdown of tasks for our coding agent to execute phase by phase with precise verification steps.

---
 