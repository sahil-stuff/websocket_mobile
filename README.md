# 📱 Enterprise React Native Mobile Application (`WebSocket-Mobile`)

This is the enterprise React Native mobile application for iOS and Android, connecting directly to the Node.js, Express, MongoDB, Socket.io, and WebRTC backend.

---

## 🧪 How to Test the Implementation

### Method 1: Interactive Browser Wireframe Previews (Instant 0-Install Test)
Open the interactive preview file directly in your web browser:
👉 **`file:///home/shahid/projects/WebSocket-Mobile/screens/mobile-preview.html`**

You can click between all features:
- 🏠 **Home Feed**: Real-time user updates & stories
- 📍 **Location & Maps Hub**: 2D/3D Map engine, GPS, Ghost Mode & precision radius
- 💕 **Dating Sub-Service**: Location-based swipe matching cards
- 🎉 **Events Sub-Service**: Nearby events discovery & RSVP privacy toggles
- 🏢 **Geofence Manager**: Active geofence boundary alerts
- 📞 **Voice & Video Calls**: WebRTC video call screen with native controls
- 💬 **Chats**: Direct messaging thread & conversations list
- ⚙️ **Settings**: Dark mode & encrypted Keychain security controls

---

### Method 2: Run Automated Architecture & Integration Test Suite
Run the test script from your terminal:
```bash
cd /home/shahid/projects/WebSocket-Mobile
node tests/mobile-architecture.test.js
```

This automatically validates:
1. REST API Client & 401 Token Refresh Interceptor
2. SecureStore Keychain Token Storage (`expo-secure-store`)
3. Socket.io Singleton Client & Typed Event Bus (`socketEventBus.ts`)
4. Redux Store Slices (`auth`, `chat`, `location`)
5. Location Services Umbrella Hierarchy (Map, Dating, Events, Geofences)
6. All Native Screens (Login, Home, Conversations, Direct Chat, WebRTC Call Screen, Settings)

---

### Method 3: Run Live Mobile App via Expo
Start the Expo dev server from your terminal:
```bash
cd /home/shahid/projects/WebSocket-Mobile
npm start
```

- **Physical Phone**: Scan the displayed QR code using the **Expo Go** app on your iPhone or Android phone.
- **Android Emulator**: Press `a` or run `npm run android`.
- **iOS Simulator**: Press `i` or run `npm run ios`.
