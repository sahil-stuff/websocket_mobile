# WebApp Feature Inventory

Based on our code-level analysis of the `WebSocket` web application, we have identified a massive ecosystem of features. This document serves as the "Source of Truth" for what needs to be implemented in the `WebSocket-Mobile` React Native app to achieve 100% feature parity.

## 1. Authentication & User Management
- Login, Registration, and Password Reset
- User Profile & Profile Editing
- Social Profiles (public view of other users)
- Settings panel
- Friends List & Management

## 2. Social Feeds & Content
- **Home Feed**: Standard post-based scrolling feed.
- **Stories**: Disappearing short-lived content.
- **Vlogging**: Long-form video content platform.

## 3. Real-Time Chat & Messaging
- **Direct Messaging**: 1-on-1 chats.
- **Groups**: Multi-user group chats (`/groups`, `/groups/:id`, invite links).
- **Video & Voice Calls**: Direct 1-on-1 calls (`/call`, `/video-call`).

## 4. Communities & Channels (Discord-style)
- **Communities Directory**: Browse and join servers.
- **Community Detail View**: Server landing page.
- **Channels**: Text and potentially voice channels nested inside communities.

## 5. Professional Meetings (Zoom-style)
- **Meetings Landing & Discovery**: Find public webinars or professional rooms.
- **Meeting Room**: Main video conference interface.
- **Breakout Rooms**: Sub-sessions within a larger meeting.
- **Pre-Join Lobby**: Audio/video check before entering.

## 6. Voice Channels (Clubhouse/Discord style)
- **Browse Voice Channels**: Live audio rooms directory.
- **Voice Room Interface**: Speaker/Listener stage mechanics.
- **Bookmarks**: Saved or favorite voice rooms.

## 7. Dating & Social Discovery (Tinder-style)
- **Dating Landing & Discovery Feed**: Swipe mechanics for profiles.
- **Dating Profile Management**: Creation and dating-specific settings.
- **Likes & Matches**: Track inbound likes and mutual matches.

## 8. Business & Commerce
- **Business Discover**: Directory of local/registered businesses.
- **Business Dashboard**: Management view for business owners.
- **Business Detail**: Public storefront/page.

## 9. Events Management
- **Events Discover**: Browse local or virtual events.
- **Event Creation**: Host new events.
- **Event Detail & RSVP**: Event specifics and attendance tracking.

## 10. Advanced Location & Maps
- **Live Location Map**: Real-time user visibility on a map.
- **Route Planner**: Navigation between points.
- **Location Bookmarks**: Saved places.
- **Geofence Manager**: Administrative tool for drawing geofences.
- **Location Privacy Settings**: Granular control over who sees location.
- **Location History & Analytics**: Data tracking of past movements.

---

### Gap Analysis vs. Current Mobile App
The current mobile app (`WebSocket-Mobile`) only has basic foundational mockups for:
- Home Dashboard (partially implemented)
- Simple Chats (partially implemented)
- Basic Location Map (partially implemented)
- Communities List (partially implemented)

**Major Missing Mobile UI Mockups:**
- Meetings & Breakout Rooms
- Dating / Swipe UI
- Business Dashboards
- Advanced Map features (Geofences, Routing, Analytics)
- Vlogging & Stories Viewer
- Voice Channel Stages
