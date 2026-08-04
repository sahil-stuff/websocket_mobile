# WebSocket-Mobile — Progress Tracker

Update this file immediately after completing each subtask. Check the box, and if you deviated from `ARCHITECTURE.md` or `MISSION-BRIEF.md`, add a one-line note explaining why under that item.

**Rule:** at the start of any session, read this file before touching code — do not re-do or re-verify anything already checked off without a reason.

---

## Phase 1 — Foundation
- [ ] Expo Router tree scaffolded (`app/`, `(auth)`, `(tabs)`, `(modals)`, `src/`)
- [ ] `theme/tokens.ts` implemented (colors, spacing, radius, typography, glass)
- [ ] `GlassCard`, `GlassHeader`, `BottomSheet`, `PrimaryButton`, `Avatar`, `PresenceDot` built
- [ ] Auth stack: login, register, OTP verification, biometric unlock
- [ ] JWT auto-refresh Axios interceptor (`src/api/client.ts`)
- [ ] **Verified:** cold boot → splash → auth → tab shell on iOS + Android
- [ ] **Verified:** force-kill after login, relaunch → session restored without re-login

## Phase 2 — Location Hub Core
- [ ] `MapCanvas` (2D rendering, viewport-bounded marker streaming via socket bus)
- [ ] Marker clustering
- [ ] Ghost Mode + precision-radius fuzzing screen (`/location/privacy`)
- [ ] Background location task (`expo-location` + `TaskManager`)
- [ ] Geofence CRUD (`/location/geofences`) + entry/exit background push triggers
- [ ] **Verified:** map only requests/renders in-viewport markers (checked via socket log)
- [ ] **Verified:** Ghost Mode measurably degrades reported coordinate precision
- [ ] **Verified:** geofence push fires with app fully killed

## Phase 3 — Dating, Events, Places
- [ ] `SwipeDeck` (gesture-handler + Reanimated spring physics)
- [ ] Match overlay, profile editor
- [ ] Events list/map + RSVP flow with public/anonymous attendee toggle
- [ ] Business/places directory with category filtering + search
- [ ] **Verified:** mutual right-swipe produces match overlay, updates state optimistically
- [ ] **Verified:** anonymous RSVP hides user from public attendee list same-session

## Phase 4 — Realtime Communication
- [ ] Chat: threads, swipe-to-reply, reaction bar, edit/delete, read receipts (socket-driven)
- [ ] WebRTC call signaling + `RNCallKeep` native call screen bridge
- [ ] Voice Channels (persistent) + Voice Rooms (stage roles, hand raise)
- [ ] Meetings: lobby + breakout rooms
- [ ] **Verified:** offline message queues in MMKV outbox, sends on reconnect, no duplicates
- [ ] **Verified:** incoming call shows native CallKeep screen from killed-app state

## Phase 5 — Social & Content
- [ ] Stories: capture, AR filters, 24h expiry, viewer list
- [ ] Vlogs vertical feed
- [ ] Posts activity feed, Polls, Q&A Questions
- [ ] Communities directory + channel hierarchy + role permissions
- [ ] Groups, Friends (requests/list/mutual discovery)
- [ ] Global Discovery search
- [ ] Media upload pipeline (S3/Cloudinary) + progress modal
- [ ] **Verified:** story disappears client-side at 24h without server round-trip
- [ ] **Verified:** interrupted upload resumes rather than restarts

## Phase 6 — Hardening & Polish
- [ ] Settings: notifications, 2FA, data privacy
- [ ] Notification Center + APNs/FCM wiring
- [ ] Analytics/Dashboard widgets
- [ ] List virtualization audit, Reanimated worklet profiling, Hermes bundle check
- [ ] Accessibility pass: dynamic type, screen-reader labels (map, chat, calls)
- [ ] Sentry crash reporting, EAS build/submit config
- [ ] **Verified:** cold start under 2s on mid-tier device profile
- [ ] **Verified:** full RSVP + send-message flow completable via VoiceOver/TalkBack only

---

## Deviation Log
*(Running list — append here whenever a subtask above notes a deviation from the spec docs.)*

-
