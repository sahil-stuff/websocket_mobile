# 🤖 VS Code Copilot Multi-Agent Prompt
## Fix & Fully Implement: Meetings · Voice Rooms · Chats · Online Users · Map

---

## CONTEXT

You are working on a **React Native (Expo Router) mobile app** located at:
- **Mobile App**: `/home/shahid/projects/WebSocket-Mobile/`
- **Backend (Node.js/Express/Socket.IO)**: `/home/shahid/projects/WebSocket/`
- **Backend base URL (emulator)**: `http://10.0.2.2:4000`
- **Socket.IO server**: `http://10.0.2.2:4000`

The backend is **fully functional** — all features work on the web app. The mobile app is **broken or incomplete** in 5 critical areas. Your task is to fix and fully implement all 5 areas so they match the web app's functionality exactly.

---

## CRITICAL FILES TO READ FIRST

Before writing any code, **read and understand** these files:

```
/home/shahid/projects/WebSocket-Mobile/src/core/api/endpoints.ts        → All API endpoint constants
/home/shahid/projects/WebSocket-Mobile/src/core/api/axiosClient.ts      → Axios HTTP client (already has auth token)
/home/shahid/projects/WebSocket-Mobile/src/core/socket/socketClient.ts  → Socket.IO singleton client
/home/shahid/projects/WebSocket-Mobile/src/store/index.ts               → Redux store root
/home/shahid/projects/WebSocket/src/websocket/index.js                  → All socket handlers registered
```

---

## AGENT ASSIGNMENTS — RUN ALL IN PARALLEL

---

### 🔵 AGENT 1 — Meetings Full Implementation

**Read first:**
```
/home/shahid/projects/WebSocket/src/websocket/meetingHandlers.js
/home/shahid/projects/WebSocket/src/websocket/breakoutRoomHandlers.js
/home/shahid/projects/WebSocket/src/websocket/whiteboardHandlers.js
/home/shahid/projects/WebSocket/src/websocket/webRTCSignaling.js
/home/shahid/projects/WebSocket/src/routes/meeting.routes.js
/home/shahid/projects/WebSocket-Mobile/app/(tabs)/meetings/index.tsx
/home/shahid/projects/WebSocket-Mobile/app/meetings/room/[id].tsx
/home/shahid/projects/WebSocket-Mobile/src/components/meetings/Whiteboard.tsx
```

**Complete backend socket event contract:**
```
EMIT TO SERVER:    meeting:join, meeting:leave, meeting:participant-update,
                   meeting:hand-raise, meeting:hand-lower, meeting:recording-start,
                   meeting:recording-stop, meeting:waiting-room-join, meeting:chat-message,
                   meeting:screen-share-start, meeting:screen-share-stop, meeting:end
                   
LISTEN FROM SERVER: meeting:joined, meeting:user-joined, meeting:user-left,
                    meeting:participant-updated, meeting:chat-message, meeting:ended,
                    meeting:error, meeting:screen-share-started, meeting:screen-share-stopped
                    
BREAKOUT ROOMS:    breakout:join-room, breakout:leave-room, breakout:join-webrtc,
                   breakout:offer, breakout:answer, breakout:ice-candidate,
                   breakout:mute-status, breakout:speaking-status, breakout:video-status,
                   breakout:send-message, breakout:screen-share-started, breakout:close-all
                   
WHITEBOARD:        whiteboard:join, whiteboard:leave, whiteboard:draw,
                   whiteboard:modify, whiteboard:delete, whiteboard:clear, whiteboard:end-session
                   
WEBRTC SIGNALING:  webrtc:signal, webrtc:connect, webrtc:disconnect,
                   webrtc:mute-status, webrtc:speaking-status,
                   webrtc:screen-share-start, webrtc:screen-share-stop
```

**REST API routes:**
```
GET    /api/meetings                    → List all meetings
POST   /api/meetings                    → Create meeting { name, description, isPublic, maxParticipants, schedule }
GET    /api/meetings/:id                → Get meeting detail
PUT    /api/meetings/:id                → Update meeting (host only)
DELETE /api/meetings/:id                → Delete meeting (host only)
POST   /api/meetings/:id/join           → Join meeting (with uniqueCode if private)
POST   /api/meetings/:id/leave          → Leave meeting
POST   /api/meetings/:id/end            → End meeting for all (host only)
GET    /api/meetings/:id/participants   → Get participants list
POST   /api/meetings/:id/invite         → Send invitation (host only)
POST   /api/meetings/:id/recording/start  → Start recording (host only)
POST   /api/meetings/:id/recording/stop   → Stop recording (host only)
```

**What to BUILD/FIX:**

1. **`app/(tabs)/meetings/index.tsx`** — Meetings landing page:
   - Fetch and display upcoming/live meetings from `GET /api/meetings`
   - "New Meeting" button → opens a full `CreateMeetingModal` (name, description, public/private toggle, max participants, optional schedule start time)
   - "Join by Code" text input that calls `POST /api/meetings/:id/join` with the code
   - "Discover" tab showing all public meetings with a Join button
   - Meeting cards showing: title, host avatar, participant count, live/scheduled status badge, start time
   - Real-time update: listen to `meeting:user-joined` to update participant counts live

2. **`app/meetings/room/[id].tsx`** — The live meeting room:
   - On mount: call `POST /api/meetings/:id/join` then emit `meeting:join` socket event
   - Use `react-native-webrtc` to get local camera + microphone stream
   - Display local video in a small pip-style tile (bottom-right corner)
   - Display remote participant videos in a scrollable grid
   - **WebRTC peer connection flow**: 
     - Emit `webrtc:connect` to signal intent to connect to each participant
     - Exchange `webrtc:signal` events (offer/answer/ice-candidate) with every other participant
     - Add remote streams to state as they arrive
   - **Control bar** (bottom):
     - Mute/Unmute mic (emit `meeting:participant-update` with `{ isMuted: bool }`)
     - Camera On/Off
     - Raise Hand (emit `meeting:hand-raise`) / Lower Hand (`meeting:hand-lower`)
     - Screen Share start/stop (`meeting:screen-share-start` / `meeting:screen-share-stop`)
     - In-meeting Chat button (opens a side panel showing `meeting:chat-message` events)
     - Whiteboard button (opens the Whiteboard component)
     - Breakout Rooms button (host only)
     - End/Leave button

3. **`src/components/meetings/Whiteboard.tsx`** — Fix the existing WebView whiteboard:
   - Ensure it connects to the correct Socket.IO server URL from `SOCKET_SERVER_URL`
   - Send `whiteboard:join` on load and `whiteboard:leave` on unmount
   - Emit `whiteboard:draw` with `{ meetingId, action: 'path', data: { points, color, width } }`
   - Listen for `whiteboard:draw` from other participants and render their strokes
   - Add a color picker and brush size control bar at the top
   - Add clear button that emits `whiteboard:clear`

4. **`src/components/meetings/BreakoutRoomsManager.tsx`** — NEW component:
   - Host-only panel showing all meeting participants
   - "Create Breakout Rooms" button: input for number of rooms + room names
   - Calls `POST /api/meetings/:id` or emits `breakout:join-room` to assign users
   - Shows each room with its participant list
   - "Close All Rooms" button emits `breakout:close-all`

---

### 🟢 AGENT 2 — Voice Rooms Full Implementation

**Read first:**
```
/home/shahid/projects/WebSocket/src/websocket/voiceChannelHandlers.js
/home/shahid/projects/WebSocket/src/websocket/webRTCSignaling.js
/home/shahid/projects/WebSocket-Mobile/app/(tabs)/voice/index.tsx
```

**Backend socket events:**
```
EMIT:   voice-channel:join-room (channelId), voice-channel:leave-room (channelId),
        voice-channel:speak-start (channelId), voice-channel:speak-stop (channelId),
        webrtc:connect { targetUserId, channelId }, webrtc:signal { targetUserId, signal, channelId },
        webrtc:disconnect { targetUserId, channelId }, webrtc:mute-status { channelId, isMuted },
        webrtc:speaking-status { channelId, isSpeaking }

LISTEN: voice-channel:user-joined, voice-channel:user-left, voice-channel:speaking-update,
        webrtc:signal (inbound), webrtc:connected, webrtc:disconnected, webrtc:mute-status
```

**REST API:**
```
GET    /api/voice-channels          → List all public voice rooms
GET    /api/voice-channels/active   → List currently live rooms
POST   /api/voice-channels          → Create voice room { name, description, maxParticipants, isPublic }
GET    /api/voice-channels/:id      → Room detail + current participants
POST   /api/voice-channels/:id/join → Join room
```

**What to BUILD/FIX in `app/(tabs)/voice/index.tsx`:**

1. Fetch and render active voice rooms in cards: room name, category icon, participant count, live speakers list (user avatars with speaking animation)
2. "Create Room" button with modal (name, category dropdown, public/private)
3. **Joining a voice room**:
   - Call `POST /api/voice-channels/:id/join`
   - Emit `voice-channel:join-room` with channelId
   - Use `react-native-webrtc` `mediaDevices.getUserMedia({ audio: true, video: false })`
   - For each existing participant, emit `webrtc:connect` and do the full SDP offer/answer via `webrtc:signal`
   - On disconnect, emit `webrtc:disconnect` and `voice-channel:leave-room`
4. **Speaking indicator**: use audio level detection on the local stream to auto-emit `webrtc:speaking-status` when speaking
5. **Mute toggle** that emits `webrtc:mute-status`
6. Show participant list with avatars and animated waveform icon when speaking

---

### 🟡 AGENT 3 — Chats & Group Chats Full Implementation

**Read first:**
```
/home/shahid/projects/WebSocket/src/websocket/chatHandlers.js
/home/shahid/projects/WebSocket/src/websocket/groupHandlers.js
/home/shahid/projects/WebSocket-Mobile/app/(tabs)/chats/index.tsx
/home/shahid/projects/WebSocket-Mobile/app/(tabs)/chats/[chatId].tsx
```

**Backend socket events:**
```
CHAT:
  EMIT:    chat:join (chatId), chat:leave (chatId), chat:typing { chatId, isTyping },
           chat:message { chatId, content, replyTo?, attachments? },
           message:read { messageId, chatId }, message:react { messageId, emoji },
           message:delete { messageId }
  LISTEN:  chat:joined, chat:left, chat:typing (from others), chat:message (new message),
           message:delivered, message:read:update, message:reaction

GROUPS (from groupHandlers):
  EMIT:    group:join (groupId), group:leave (groupId), group:message { groupId, content },
           group:typing { groupId, isTyping }
  LISTEN:  group:message, group:user-joined, group:user-left, group:typing
```

**REST API:**
```
GET    /api/chats                        → All conversations
POST   /api/chats/individual             → Start 1:1 chat { recipientId }
GET    /api/messages/:chatId             → Fetch messages (paginated, ?page=1&limit=30)
POST   /api/messages                     → Send message { chatId, content, replyTo }
PUT    /api/messages/:id                 → Edit message
DELETE /api/messages/:id                 → Delete message
POST   /api/messages/:id/react           → React { emoji }
GET    /api/communities                  → List communities (for group chats)
```

**What to BUILD/FIX:**

1. **`app/(tabs)/chats/index.tsx`** — Conversations list:
   - Fetch all conversations, display with last message preview, timestamp, unread badge
   - Real-time: on `chat:message` for any open conversation, update the preview and badge
   - "New Chat" button: shows friend picker, calls `POST /api/chats/individual`
   - "New Group" button: opens group creation flow

2. **`app/(tabs)/chats/[chatId].tsx`** — Individual chat:
   - Emit `chat:join` on mount, `chat:leave` on unmount
   - Fetch messages with infinite scroll pagination (load older on scroll-to-top)
   - Typing indicator: emit `chat:typing { isTyping: true }` on keypress debounced 500ms, listen for others
   - **Message bubble** should support: text, image, video (WebView player), reply preview, reactions (emoji row), edited/deleted state
   - Long-press message context menu: Reply, React, Edit (own), Delete (own), Copy
   - Read receipts: emit `message:read` when message scrolls into view
   - Real-time: listen `chat:message` to append new messages without re-fetching
   - **Fix current bug**: the `item.sender` null check at line 259 — use optional chaining: `item?.sender?._id ?? item?.sender`

3. **Group chats** — Ensure communities channels work the same way, using `group:join` / `group:message` events

---

### 🟠 AGENT 4 — Online Users / Presence System

**Read first:**
```
/home/shahid/projects/WebSocket/src/websocket/presenceHandlers.js
/home/shahid/projects/WebSocket-Mobile/app/(tabs)/index.tsx   (Home screen)
/home/shahid/projects/WebSocket-Mobile/app/(tabs)/friends/index.tsx
```

**Backend socket events:**
```
EMIT:    presence:update { status: 'online'|'away'|'busy'|'offline' }
         presence:heartbeat   (send every 30 seconds to stay online)
         presence:friends     (request friends presence list)
         
LISTEN:  presence:friends:list { friends: [{ userId, status, lastSeen }] }
         presence:friend-online { userId }
         presence:friend-offline { userId }
         presence:heartbeat:ack
         user:status-update { userId, status }   (from presenceHandlers on connection/disconnect)
```

**What to BUILD/FIX:**

1. **`src/features/presence/presenceSlice.ts`** (create if missing):
   - State: `{ onlineUsers: Record<string, 'online'|'away'|'busy'|'offline'>, lastSeen: Record<string, Date> }`
   - Actions: `setUserOnline`, `setUserOffline`, `setPresenceList`, `updateUserStatus`
   - On app startup (in root layout or a hook), emit `presence:update { status: 'online' }` and start a `setInterval` to emit `presence:heartbeat` every 30 seconds
   - On app backgrounding (`AppState` change), emit `presence:update { status: 'away' }`

2. **`src/hooks/usePresence.ts`** — custom hook:
   - Subscribes to all presence socket events
   - Dispatches to `presenceSlice`
   - Exports `isOnline(userId)` helper

3. **Home screen (`app/(tabs)/index.tsx`)** — Stories row:
   - Show green dot on avatar when `isOnline(userId)` is true
   - Friends who are online should appear first in the stories row

4. **Friends screen (`app/(tabs)/friends/index.tsx`)**:
   - Show online/offline status badge (green dot) next to each friend's avatar
   - "Online Now" section at the top filtering `presenceSlice` for online friends
   - Request `presence:friends` on mount to get initial presence state

5. **Chat conversations list** (`app/(tabs)/chats/index.tsx`):
   - Show green/grey online dot on conversation avatar

---

### 🔴 AGENT 5 — Map Full Functionality

**Read first:**
```
/home/shahid/projects/WebSocket/src/websocket/locationHandlers.js
/home/shahid/projects/WebSocket/src/websocket/geofenceHandlers.js
/home/shahid/projects/WebSocket/src/websocket/mapMarkerHandlers.js
/home/shahid/projects/WebSocket/src/websocket/discoveryHandlers.js
/home/shahid/projects/WebSocket-Mobile/app/(tabs)/location.tsx
```

**Backend socket events:**
```
LOCATION:   location:update { latitude, longitude, accuracy }  (emit to update your position)
            user:location-update { userId, latitude, longitude } (receive others' positions)

GEOFENCES:  geofence:enter { geofenceId }, geofence:exit { geofenceId }  (auto-emitted by server)

MAP MARKERS: map:marker:request (emit to get all markers in view)
             map:markers:update { markers: [...] }  (receive marker list)
             
DISCOVERY:  discovery:nearby { lat, lng, radius }  (emit to find nearby users/rooms/events)
            discovery:results { users, events, voiceRooms, meetings }  (receive results)
```

**REST API:**
```
POST   /api/location/update      → Update your location { latitude, longitude }
GET    /api/map/data             → Get all map entities (users, rooms, events, businesses)
GET    /api/geofences            → List geofences
POST   /api/places               → Search places
POST   /api/routing/plan         → Get route directions
```

**What to BUILD/FIX in `app/(tabs)/location.tsx`:**

1. **Live location tracking**:
   - Use `expo-location` `watchPositionAsync` to continuously get location updates
   - Emit `location:update { latitude, longitude }` to socket every 10 seconds
   - Call `POST /api/location/update` with the coordinates
   - Show current user's blue dot on the map (use a custom marker, not default)

2. **Map data overlay**:
   - On map region change, call `GET /api/map/data` with `?lat=&lng=&radius=` query params
   - Render returned markers: **Users** (avatar thumbnail), **Voice Rooms** (green microphone icon), **Meetings** (blue video icon), **Events** (yellow calendar icon), **Businesses** (purple building icon)
   - On marker press: show a bottom sheet with the entity's details and action button (Join Room / View Event / etc.)

3. **Discovery panel**:
   - Bottom floating button "Discover Nearby"
   - Emits `discovery:nearby { lat, lng, radius: 5000 }` (5km radius)
   - Shows results in a horizontal scrollable card strip at the bottom of the map

4. **User location markers**:
   - Listen to `user:location-update` from socket
   - Keep a `Map<userId, { lat, lng, avatar }>` in state
   - Render their avatar as a map marker that moves smoothly using `Animated`

5. **Search bar** at the top:
   - User types a place name → call `POST /api/places` to get suggestions
   - On selection: animate map to that coordinate (`mapRef.current.animateToRegion(...)`)

6. **Routing**:
   - Long-press the map to set a destination
   - Call `POST /api/routing/plan` with `{ origin, destination }`
   - Draw the returned route polyline on the map using `<Polyline>` from `react-native-maps`

---

## GLOBAL REQUIREMENTS FOR ALL AGENTS

1. **Use the existing singleton pattern** — `socketClient.getSocket()` to get the Socket.IO instance. Never create a new `io()` connection.

2. **Auth token is automatic** — `axiosClient` already injects the Bearer token from Redux. Never manually add headers.

3. **Error handling** — Every `axiosClient` call must have a `.catch()`. Every socket listener must handle errors. Show `Alert.alert('Error', message)` to the user.

4. **TypeScript** — All new code must be TypeScript with proper interfaces. No `any` unless absolutely necessary.

5. **Styling** — Use the existing dark glassmorphism design system:
   - Background: `#090d16`
   - Glass cards: `rgba(15, 23, 42, 0.75)` with `borderColor: rgba(255,255,255,0.1)`
   - Primary blue: `#3b82f6` / `#0d59f2`
   - Text: `#ffffff` (primary), `#94a3b8` (secondary), `#64748b` (muted)
   - Border radius: 16–24px for cards, 12px for buttons

6. **Redux state** — Store all server data in Redux slices. Never use `useState` for data that needs to persist across navigation.

7. **Clean up on unmount** — Every `useEffect` that adds socket listeners must return a cleanup function that removes them with `socket.off(...)`.

8. **No placeholder alerts** — All "Coming Soon" or `Alert.alert('Coming Soon')` must be replaced with actual implementations.

---

## VERIFICATION CHECKLIST

After completing all tasks, verify:

- [ ] Can create a new meeting, see it in the list, and join it from another session
- [ ] WebRTC video streams appear for both participants in a meeting
- [ ] Whiteboard strokes from one user appear on another user's screen in real-time
- [ ] Breakout rooms can be created and users can be moved between them
- [ ] Voice rooms list shows live rooms; joining plays audio from other participants
- [ ] Chat sends and receives messages in real-time without page refresh
- [ ] Typing indicator appears when another user is typing
- [ ] Online users show green dots; offline users show grey dots
- [ ] Map renders nearby users, events, and voice rooms as markers
- [ ] Tapping a map marker shows its details and a join/view action
- [ ] Location tracking updates your position on the map every 10 seconds
