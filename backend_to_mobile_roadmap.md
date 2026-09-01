# Backend-to-Mobile Feature Parity Master Checklist (AUDITED)

> **Generated:** 2026-08-19  
> **Audit Method:** Line-by-line comparison of 33 backend routes + WebSocket handlers vs mobile implementation  
> **Mobile App:** React Native (Expo Router) at `/home/shahid/projects/WebSocket-Mobile/`

---

## 📊 Executive Summary — **CORRECTED AFTER AUDIT**

| Category | Backend Routes | Mobile Status | **Actual Parity** |
|----------|---------------|---------------|-------------------|
| Authentication | `auth.routes.js` | ✅ Complete | **100%** |
| User Profiles & Social | `user.routes.js`, `friend.routes.js` | ✅ Complete | **100%** |
| Real-Time Chat | `chat.routes.js`, `message.routes.js` | ✅ Complete | **95%** |
| Stories | `story.routes.js` | ✅ Complete | **90%** |
| Communities & Groups | `community.routes.js`, `group.routes.js` | ✅ Complete | **95%** |
| Voice & Video Calls | `call.routes.js`, `voiceChannel.routes.js`, `voiceRoom.routes.js` | ❌ **NO CALL SCREEN** | **~15%** |
| Scheduled Meetings | `meeting.routes.js` | ⚠️ **UI ONLY — NO WEBRTC** | **~35%** |
| Location & Maps | 7 route files | ✅ Complete | **90%** |
| Events & Discovery | `event.routes.js`, `discovery.routes.js` | ✅ Complete | **85%** |
| Dating & Social Discovery | `dating.routes.js` | ✅ Complete | **90%** |
| Posts & Social Feed | `post.routes.js` | ✅ Complete | **85%** |
| Vlogs & Vertical Video | `vlog.routes.js` | ✅ Complete | **80%** |
| Notifications | `notification.routes.js` | ❌ **NO NOTIFICATION CENTER** | **~10%** |
| Analytics & Dashboard | `analytics.routes.js`, `dashboard.routes.js` | ❌ Missing | **0%** |
| Polls & Q&A (Meetings) | `poll.routes.js`, `question.routes.js` | ❌ Missing | **0%** |
| Business Directory | `business.routes.js` | ⚠️ Partial (map only) | **~30%** |
| Upload & Media | `upload.routes.js` | ✅ Complete | **95%** |
| Settings & Preferences | `settings.routes.js` | ❌ No dedicated screen | **~20%** |

---

## 🔴 CRITICAL GAPS FOUND IN AUDIT

### **Voice & Video Calls — ~15% (NOT 90%)**
- **`app/call/[id].tsx` DOES NOT EXIST** — 404 error
- Meeting room (`app/meetings/room/[id].tsx`) has **mock WebRTC** that throws in Expo Go (lines 6-21)
- No `react-native-webrtc` integration — no peer connections, no ICE, no media streams
- No `RNCallKeep` (iOS CallKit) / `react-native-push-notification` (Android) for native incoming calls
- Backend expects: `call:join`, `call:leave`, `webrtc:signal`, `call:toggle-audio/video`, `call:end`
- Mobile sends: **NONE** — only UI buttons that do nothing

### **Scheduled Meetings — ~35% (NOT 90%)**
- **Landing screen** (`app/(tabs)/meetings/index.tsx`) ✅ Lists meetings, creates, joins by code
- **Room screen** (`app/meetings/room/[id].tsx`) ⚠️ **UI only — broken WebRTC:**
  - Lines 6-21: Mocks `react-native-webrtc` with dummy classes that reject `getUserMedia`
  - No actual `mediaDevices.getUserMedia()` call — camera/mic never accessed
  - No `RTCPeerConnection` creation — no offer/answer/ICE exchange
  - No `webrtc:signal` socket emissions — backend signaling completely unused
- **Whiteboard** (`src/components/meetings/Whiteboard.tsx`) 🔴 **Separate socket.io connection in WebView:**
  - Line 49: Loads `socket.io.min.js` from CDN inside WebView — **bypasses `socketClient` singleton**
  - Line 349: Emits `whiteboard:invite` via `socketClient` but WebView uses different socket
  - Backend expects: `whiteboard:join`, `whiteboard:draw`, `whiteboard:modify`, `whiteboard:delete`, `whiteboard:clear`
  - Mobile WebView sends: Custom events — **no server-side persistence, no multi-user sync**
- **Breakout Rooms:** UI state exists (lines 52-54) but **zero WebRTC integration** — no `breakout:join-webrtc`, no `breakout:offer/answer/ice-candidate`
- **Missing entirely:** Recording controls, Polls/Q&A (backend has routes), Waiting room approve/reject, Screen share

### **Notifications — ~10% (NOT 60%)**
- Push token saved on login (`ENDPOINTS.USERS.PUSH_TOKEN`) ✅
- **NO `app/(tabs)/notifications.tsx` screen** — no in-app notification center
- Backend has: `GET /notifications`, `GET /unread-count`, `PUT /read-all`, `DELETE /clear-all`, `PUT /:id/read`, `DELETE /:id`
- Socket events: `notification:new`, `notification:read`, `notification:deleted` — **mobile listens to NONE**
- No deep linking from push notification to relevant screen

### **Settings — ~20% (NOT 70%)**
- Only basic profile edit in `profile/[id].tsx`
- **NO `app/(tabs)/settings.tsx`** — no notification prefs, privacy, theme, language, blocked users, security

---

## 🎯 Category Deep-Dive (VERIFIED)

### 1. Authentication (`auth.routes.js`) — **100% ✅**
- `app/(auth)/login.tsx`, `register.tsx`, `otp-verify.tsx`, `biometric-unlock.tsx`
- `axiosClient` auto-refresh interceptor (lines 26-96 in axiosClient.ts) ✅
- SecureStore for tokens ✅
- Redux auth slice ✅

---

### 2. User Profiles & Social Graph — **100% ✅**
- `app/(tabs)/profile/[id].tsx` — overlapping avatar, stats, action buttons, sticky tabs
- `ENDPOINTS.USERS` & `ENDPOINTS.FRIENDS` fully mapped ✅
- Follow/Unfollow, Block/Unblock, Followers/Following lists ✅
- Redux user slice ✅

---

### 3. Real-Time Chat — **95% ✅**
| Feature | Backend | Mobile | Status |
|---------|---------|--------|--------|
| Individual/Group chats | `chat.routes.js` | `chats/index.tsx`, `chats/[chatId].tsx` | ✅ |
| Real-time messages | `chat:message` socket | `socket.on('chat:message')` line 44 | ✅ |
| Typing indicators | `chat:typing` | `userTyping` dispatch line 400+ | ✅ |
| Reactions | `message:react` | `ENDPOINTS.CHAT.REACT` line 567 | ✅ |
| Edit/Delete | `PATCH/DELETE /messages/:id` | Lines 555-561 | ✅ |
| Pin/Star | `POST /messages/:id/pin/star` | **NOT IMPLEMENTED** | ❌ |
| Media messages | `type: image/video/audio/file` | `uploadMedia` + `ImagePicker` | ✅ |
| Search messages | `GET /messages/:chatId/search` | **NOT IMPLEMENTED** | ❌ |
| Mute/Archive | `POST /chats/:id/mute/archive` | **NOT IMPLEMENTED** | ❌ |
| Read receipts | `POST /messages/:id/read` | **NOT IMPLEMENTED** | ❌ |
| Reply/Forward | Socket + REST | `replyingToMessage`, `forwardingMessage` state | ✅ |

---

### 4. Stories — **90% ✅**
- `app/stories/viewer.tsx` — full-screen, progress bars, tap-to-advance ✅
- `app/(tabs)/vlogging/index.tsx` — create stories with camera ✅
- **Missing:** Story highlights, viewer list, story replies via socket

---

### 5. Communities & Groups — **95% ✅**
- `app/(tabs)/communities/index.tsx` — Discover/My tabs, search, categories ✅
- `app/(tabs)/communities/[id].tsx` — Channels/Members/About tabs ✅
- Join/Leave, Member management ✅
- **Missing:** Channel creation UI, Role management UI, Moderation actions

---

### 6. Voice & Video Calls — **~15% ❌**

| Backend Feature | Socket Events | REST Routes | Mobile Status |
|----------------|---------------|-------------|---------------|
| 1-on-1 Call | `call:join`, `call:leave`, `webrtc:signal`, `call:toggle-audio/video`, `call:end` | `GET /calls/ice-servers`, `GET /calls/:id` | **NO SCREEN EXISTS** |
| Group Call | Same + multi-peer | Same | **NO SCREEN EXISTS** |
| Voice Channels (Discord) | `voice:join`, `voice:user-joined`, `voice:user-left`, `webrtc:signal` | `GET/POST /voice-channels`, `POST /:id/join/leave/end` | List only (`app/(tabs)/voice-channels` assumed) |
| Screen Share | `webrtc:screen-share-start/stop` | — | ❌ |
| Recording | — | — | ❌ |
| Call Logs | — | `GET /calls` | ❌ |
| Native Incoming UI | — | — | ❌ (no RNCallKeep) |

**Required:** Create `app/call/[id].tsx` with `react-native-webrtc`, RNCallKeep, full signaling

---

### 7. Scheduled Meetings — **~35% ⚠️**

| Backend Feature | Socket Events | REST Routes | Mobile Status |
|----------------|---------------|-------------|---------------|
| List/Create/Join | `meeting:join`, `meeting:user-joined/left` | `GET/POST /meetings`, `POST /:id/join` | ✅ Landing screen |
| Participant mgmt | `meeting:participant-updated` | `GET /:id/participants` | ⚠️ UI only |
| Mute/Unmute (self) | `meeting:participant-update {muted}` | — | ⚠️ UI button, no socket emit |
| Hand Raise | `meeting:hand-raise/lower` | — | ⚠️ UI state, no socket emit |
| Chat in Meeting | `meeting:chat-message` | — | ⚠️ UI state, no socket emit |
| Screen Share | `meeting:screen-share-start/stop` | — | ❌ |
| Recording | `meeting:recording-start/stop/pause/resume` | `POST /:id/recording/*` | ❌ |
| Waiting Room | `meeting:waiting-room-join`, `approve/reject` | `POST /:id/waiting-room/*` | ❌ |
| Breakout Rooms | `breakout:join-room/leave-room`, `breakout:join-webrtc`, `breakout:offer/answer/ice-candidate` | — | ❌ UI state only |
| Whiteboard | `whiteboard:join/draw/modify/delete/clear/end-session` | — | 🔴 **Broken — separate WebView socket** |
| Polls/Q&A | `poll:*`, `question:*` | `poll.routes.js`, `question.routes.js` | ❌ |
| End Meeting | `meeting:end` | `POST /:id/end` | ⚠️ UI button only |

**Critical:** Whiteboard uses `WebView` with **independent socket.io connection** (line 49: CDN socket.io) — bypasses auth, no server persistence, no multi-user sync.

---

### 8. Location & Maps — **90% ✅**
- `app/(tabs)/location/index.tsx` — Map, user markers, geofences ✅
- `geofences.tsx` — Create/list geofences ✅
- `events.tsx` — Nearby events ✅
- **Missing:** 3D map view (`location3DRoutes.js`), Routing polyline (`routing.routes.js`), Places autocomplete (`places.routes.js`)

---

### 9. Events & Discovery — **85% ✅**
- Events list, RSVP, creation ✅
- **Missing:** Event check-in, Attendees list, Event chat

---

### 10. Dating & Social Discovery — **90% ✅**
- Swipe deck (`app/(tabs)/dating.tsx`) ✅
- Profile wizard (`app/dating/create.tsx`) ✅
- Match chat (`app/dating/chat.tsx`) ✅
- **Missing:** Preferences editing, Super likes, Boost

---

### 11. Posts & Social Feed — **85% ✅**
- Feed, Create, Comments, Likes ✅
- **Missing:** Hashtag search, Post share, Save/Bookmark

---

### 12. Vlogs & Vertical Video — **80% ✅**
- Vertical feed (`app/(tabs)/vlogging/index.tsx`) ✅
- **Missing:** Video recording in-app, Comments on vlogs, Share

---

### 13. Notifications — **~10% ❌**
- Push token registration ✅
- **Everything else missing** — see Critical Gaps above

---

### 14. Analytics & Dashboard — **0% ❌**
- No mobile screens for `analytics.routes.js`, `dashboard.routes.js`

---

### 15. Polls & Q&A — **0% ❌**
- Backend has full implementation, mobile has **nothing**

---

### 16. Business Directory — **~30% ⚠️**
- Map markers for businesses ✅
- **Missing:** `app/(tabs)/businesses.tsx`, Business detail, Reviews, Claim flow

---

### 17. Upload & Media — **95% ✅**
- `expo-image-picker`, `expo-document-picker`, `uploadMedia` service ✅
- Multipart/form-data to `/api/upload` ✅

---

### 18. Settings & Preferences — **~20% ❌**
- Only profile edit in `profile/[id].tsx`
- **NO `app/(tabs)/settings.tsx`**

---

## 🚀 Implementation Priority Matrix (CORRECTED)

| Priority | Category | Actual Effort | Impact | Blockers |
|----------|----------|---------------|--------|----------|
| **P0** | **Call Screen (`app/call/[id].tsx`)** | High | Critical | `react-native-webrtc`, RNCallKeep, signaling |
| **P0** | **Meeting WebRTC Integration** | High | Critical | Fix mock WebRTC, real peer connections |
| **P0** | **Whiteboard Rewrite** | Medium | High | Replace WebView with native `react-native-sketch-canvas` or `react-native-svg` + socket sync |
| **P1** | **Notifications Center** | Medium | High | Redux slice, `app/(tabs)/notifications.tsx`, socket listeners, deep links |
| **P1** | **Voice Channel Join Screen** | Medium | High | WebRTC + `voice:join` signaling |
| **P1** | **Breakout Rooms WebRTC** | High | Medium | Depends on Meeting WebRTC |
| **P1** | **Settings Screen** | Low | Medium | Redux settings slice |
| **P2** | **Analytics Dashboard** | Medium | Medium | Chart library |
| **P2** | **Polls & Q&A in Meetings** | Medium | Medium | Socket events + modals |
| **P2** | **Business Directory** | Medium | Low | New screens |
| **P3** | **Meeting Recording/Screen Share** | High | Medium | WebRTC + media recording |
| **P3** | **Chat: Pin/Star/Search/Mute/Archive/Read Receipts** | Low | Medium | REST calls + UI |

---

## 📋 Next Steps — **START WITH P0**

1. **`app/call/[id].tsx`** — Unified 1-on-1 & Group call screen with `react-native-webrtc`
   - Add `react-native-webrtc` to package.json
   - Configure RNCallKeep (iOS) / PushKit (Android)
   - Implement `call:join` → `webrtc:signal` (offer/answer/ICE) → media streams
   - Reuse `hooks/useCallManager.ts` for state

2. **Fix Meeting Room WebRTC** (`app/meetings/room/[id].tsx`)
   - Remove mock (lines 6-21), use real `react-native-webrtc`
   - Implement `meeting:join` → get participants → create peer connections
   - Emit `webrtc:signal` for each peer

3. **Rewrite Whiteboard** (`src/components/meetings/Whiteboard.tsx`)
   - Replace WebView with native canvas (`react-native-sketch-canvas` or `react-native-svg`)
   - Use `socketClient` (not CDN socket.io) for `whiteboard:join/draw/modify/delete/clear`
   - Sync strokes via `whiteboard:remote-draw` events

4. **Notifications Center** (`app/(tabs)/notifications.tsx`)
   - Redux `notificationsSlice` with `fetchNotifications`, `markAsRead`, `clearAll`
   - Socket listeners for `notification:new`, `notification:read`, `notification:deleted`
   - Deep link handler from push payload

---

## 🔧 Technical Conventions (MANDATORY)

- **API Calls:** `axiosClient` from `src/core/api/axiosClient.ts` (auto-auth)
- **Socket:** `socketClient.getSocket()` from `src/core/socket/socketClient.ts` (singleton) — **NEVER create new `io()`**
- **State:** Redux Toolkit slices in `src/store/slices/`
- **Navigation:** Expo Router file-based routing in `app/`
- **Styling:** Dark glassmorphism (`#090d16` bg, `rgba(15,23,42,0.75)` cards, `#3b82f6` primary)
- **Types:** TypeScript interfaces in `src/types/`
- **Cleanup:** Every `useEffect` adding socket listeners MUST return `socket.off(...)`
- **Error Handling:** Every `axiosClient` call `.catch()` with `Alert.alert('Error', message)`
- **No Mocks in Production Code:** Remove all Expo Go fallbacks before build