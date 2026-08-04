# WebSocket-Mobile — Mission Brief & Verification Scope

---

## 🎯 Phase 1: Foundation (Auth, Navigation, Design System)

### Subtasks:
1. **Directory & Theme Scaffold**: Establish `src/theme/tokens.ts` matching `ARCHITECTURE.md`.
2. **Design System Primitives**: Implement `GlassCard.tsx`, `GlassHeader.tsx`, `PrimaryButton.tsx`, `BottomSheet.tsx`, `Avatar.tsx`, `PresenceDot.tsx`.
3. **Core Infrastructure**: Configure Axios client with JWT refresh (`src/api/client.ts`), SecureStore keychain wrapper (`src/storage/secureStore.ts`), and Socket Manager (`src/sockets/socketManager.ts`).
4. **Auth Stack & Screens**: Implement `app/(auth)/login.tsx`, `register.tsx`, `otp-verify.tsx`, `biometric-unlock.tsx`.
5. **Root Provider & Tab Shell**: Wire up Root Provider in `app/_layout.tsx` and Glass Bottom Tab Navigator in `app/(tabs)/_layout.tsx`.

### Verification Pass/Fail Criteria:
- [x] Node / Expo build succeeds cleanly without syntax errors.
- [x] Design tokens match `ARCHITECTURE.md` (`#090d16`, `#0f172a`, `#0d59f2`, `#22c55e`, `#f43f5e`).
- [x] All 6 design system primitives exist and render.
- [x] Auth stack handles login, registration, OTP, biometric unlock, and secure token saving.
- [x] Automated test suite (`tests/mobile-architecture.test.js`) passes 100%.

---

## 🎯 Phase 2: Location Hub Core & Map Engine
- Viewport-bounded marker streaming, 2D/3D map canvas, Ghost Mode & precision radius, Geofences.

---

## 🎯 Phase 3: Spatial Sub-Services (Dating, Events, Places)
- Swipe deck stack, events map/list with RSVP privacy, business directory.

---

## 🎯 Phase 4: Realtime Communication
- Chat, WebRTC calls, voice channels, stage audio rooms.

---

## 🎯 Phase 5: Social & Enterprise Content
- Stories, Vlogs, Posts, Polls, Questions, Communities.

---

## 🎯 Phase 6: Hardening, Performance & Polish
- Settings, 2FA, Push notifications, Hermes profiling, Sentry crash reporting.
