# Mission Brief for Antigravity — WebSocket-Mobile Build-Out

Paste this into an Antigravity agent conversation (or split into six separate missions, one per phase — recommended for a codebase this size, so each phase gets its own Artifacts and verification pass before the next begins).

---

## Mission: Build WebSocket-Mobile (Expo SDK 51+, React Native)

You are acting as the lead engineer executing an approved architecture for **WebSocket-Mobile**, an enterprise React Native app achieving feature parity with a 33-domain Node/Express/MongoDB/Socket.io/WebRTC backend. The full architecture, directory tree, design tokens, state management design, and phased plan are attached as reference context — treat them as the spec, not a suggestion. Do not redesign the navigation structure, color tokens, or state shape without flagging the deviation in your task-level Artifact first.

**Work one phase at a time.** After each phase, stop and produce:
1. An **implementation plan Artifact** for the phase before writing code.
2. A **task-list Artifact** tracking each subtask to completion.
3. A **verification Artifact** — screenshots/recordings from the browser-in-the-loop or simulator run, plus the specific pass/fail check listed for that phase below.

Do not proceed to the next phase until verification passes. If a native capability (e.g., background location, CallKeep) requires ejecting from Expo managed workflow to a custom dev client, stop and flag it as a decision point rather than silently switching workflows.

---

### Phase 1 — Foundation
**Scope:** Scaffold the Expo Router tree exactly as specified (`app/`, `(auth)`, `(tabs)`, `(modals)`, `src/`). Implement `theme/tokens.ts` (colors, spacing, radius, typography, glass). Build `GlassCard`, `GlassHeader`, `BottomSheet`, `PrimaryButton`, `Avatar`, `PresenceDot`. Implement the auth stack: login, register, OTP verification, biometric unlock, and a JWT auto-refresh Axios interceptor in `src/api/client.ts`.

**Verify:** Cold boot → splash → auth flow → tab shell renders on both an iOS simulator and an Android emulator. Force-kill the app after login and relaunch — token refresh must restore the session without a re-login prompt.

---

### Phase 2 — Location Hub Core
**Scope:** `MapCanvas` component with 2D rendering and viewport-bounded marker streaming over the typed socket bus (`map:viewport-update` → `map:marker-delta`). Marker clustering. Ghost Mode + precision-radius fuzzing screen (`/location/privacy`). Background location task using `expo-location` + `TaskManager`. Geofence CRUD (`/location/geofences`) with entry/exit background push triggers.

**Verify:** Map only requests/renders markers within the current visible bounds (confirm via network/socket log, not just visual inspection). Toggling Ghost Mode measurably changes the precision of the reported coordinate. A geofence entry/exit push notification fires with the app fully killed, on a physical device or an emulator with location simulation.

---

### Phase 3 — Dating, Events, Places
**Scope:** `SwipeDeck` with gesture-handler pan + Reanimated spring physics (rotation tied to X translation, fling-to-dismiss threshold). Match overlay, profile editor. Events list/map with RSVP flow, including the public-vs-anonymous attendee toggle. Business/places directory with category filtering and search.

**Verify:** A right-swipe on a card that also swiped right on the user produces the match overlay and updates `dating.matches` optimistically. Setting RSVP privacy to anonymous hides the user from the public attendee list in the same session without a app restart.

---

### Phase 4 — Realtime Communication
**Scope:** Chat threads, message list with swipe-to-reply, reaction bar, edit/delete-for-me/delete-for-everyone, read receipts — all driven by the typed socket event bus, not polling. WebRTC call signaling with `RNCallKeep` bridging to the native call screen. Voice Channels (persistent) and Voice Rooms (stage-style, speaker/listener roles, hand raise). Meetings with lobby and breakout rooms.

**Verify:** Send a message with the network disabled — it queues in the MMKV outbox with a "pending" state and sends automatically on reconnect, without duplicating on retry. An incoming call shows the native CallKeep screen when the app is killed, not just backgrounded.

---

### Phase 5 — Social & Content
**Scope:** Stories (capture via `expo-camera`, AR filter pipeline, 24h expiry, viewer list). Vertical Vlogs feed. Posts activity feed. Polls. Q&A Questions module. Communities directory + channel hierarchy + role permissions. Groups. Friends (requests, list, mutual discovery). Global Discovery search. Media upload pipeline to S3/Cloudinary with a progress modal.

**Verify:** A story posted at time T disappears from the rail at T+24h client-side without requiring a server round trip to confirm expiry. An upload interrupted mid-transfer resumes (not restarts) after connectivity returns.

---

### Phase 6 — Hardening & Polish
**Scope:** Settings (notification prefs, 2FA, data privacy), Notification Center wired to APNs/FCM, Analytics/Dashboard widgets. Performance pass: list virtualization audit on all feed/chat screens, Reanimated worklet profiling, Hermes bundle size check. Accessibility pass: dynamic type support, screen-reader labels on map markers, chat bubbles, and call controls. Sentry crash reporting. EAS build/submit config.

**Verify:** Cold start under 2 seconds on a mid-tier device profile. Complete an RSVP and a full send-message flow using only VoiceOver/TalkBack, no visual reference.

---

## Standing Constraints (apply to every phase)
- Use the exact design tokens and directory structure from the attached architecture — no ad hoc restructuring.
- All real-time data (presence, new messages, map deltas, call signaling) goes through the typed socket bus, never a polling loop.
- Every REST call goes through `src/api/domains/*.api.ts`, one file per backend domain — do not inline `fetch`/`axios` calls in components.
- Flag any point where Expo managed workflow can't support a required native module (CallKeep, background location, AR filters) instead of silently forking the workflow.
