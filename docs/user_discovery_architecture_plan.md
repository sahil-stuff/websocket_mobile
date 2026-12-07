# PLATFORM USER DISCOVERY, PROFILE ACCESSIBILITY & SOCIAL GRAPH
## Read-Only Architecture Audit & Mobile/Backend Implementation Plan

> [!IMPORTANT]
> **STRICT AUDIT COMPLIANCE & GOVERNANCE**
> - **Repository Scope**: Mobile Application (`WebSocket-Mobile`) & Backend Service Sync.
> - **Document Purpose**: Canonical reference architecture and implementation blueprint for mobile and backend user discovery, profile routing, identity clickability, and social relationships.
> - **Audit Status**: COMPLETE.
> - **Implementation Status**: NOT STARTED.

---

## 1. EXECUTIVE SUMMARY

A platform-wide read-only architecture audit was conducted across the web frontend, mobile application contracts, and backend services to evaluate user discoverability, public profile accessibility, identity clickability, and social relationships.

### Core Discoveries
1. **The New User "Ghost Town" State**: A newly registered user with zero friends has no functional way to discover people, visit public profiles, or send connection requests. Home search fails silently, Active Users links trigger Express 404 errors, and user identities across chat messages, voice channels, and comments are non-clickable static text.
2. **Triple-Breakdown in Home Search**: The header search bar (`GlobalSearch.jsx`) suffers from three simultaneous flaws:
   - **Invalid API Path**: Queries `${API_URL}/users/search` (missing `/api` prefix when `API_URL` is `http://localhost:4000`), causing Express to return a 404 page.
   - **Response Key Mismatch**: Expects `response.data.users` instead of backend structure `response.data.data.users`, setting state to `undefined`.
   - **Property Name Mismatch**: Attempts to render `user.fullName` and `@${user.username}` (database schema keys are `name` and `handle`).
3. **Uncaught HTTP 500 Server Crash on Profile Fetch**: `src/controllers/userController.js` line 147 executes `const Friend = require('../models/Friend')`. Because `Friend.js` does not exist (`Friendship.js` and `FriendRequest.js` exist instead), profile fetches for non-friends throw a `MODULE_NOT_FOUND` server error.
4. **Active Users Email Exposure**: `src/controllers/dashboardController.js` line 18 explicitly selects and exposes sensitive user `email` addresses in the public `/api/online-users` API payload.
5. **Broken Active Users Modal**: `OnlineUsersModal.jsx` calls `axios.get('${API_URL}/online-users')` directly without the `/api` prefix, returning 404 HTML error pages.
6. **Fragmented & Competing Profile Routes**: The application maintains three competing profile views (`Profile.jsx`, `SocialProfile.jsx`, and `DatingProfileView.jsx`) with conflicting parameter handling (`userId` vs `handle` vs `profileId`).
7. **Identity Element Clickability Blackout**: `UserProfile.jsx` line 114 evaluates `if (clickable && user.handle)`. When passed an object with `username` or MongoDB `_id`, the component fails silently without navigating. Identities in chat messages, voice rooms, community lists, and story viewer headers are static text.
8. **Dead-End Route Targets**: Multiple UI components navigate to non-existent React Router routes (`/posts/:postId`, `/post/:postId`, `/communities/:id/channels/:id/members`, `/hashtag/:id`, `/messages`), resulting in 404 `<NotFound />` renders.

---

## 2. CURRENT-STATE ARCHITECTURE

### System Topology Diagram

```mermaid
flowchart TD
    subgraph Mobile ["Mobile App Layer (WebSocket-Mobile / Expo)"]
        MobileScreens["Mobile Navigation & Screens"]
        MobileProfile["ProfileScreen / UserProfileModal"]
        MobileSearch["SearchScreen / Explore"]
        MobileIdentity["UserAvatar & UserIdentity"]
    end

    subgraph Backend ["Backend Layer (Express Node.js Server)"]
        UserRoutes["user.routes.js (/api/users)"]
        FriendRoutes["friend.routes.js (/api/friends)"]
        DashboardRoutes["dashboard.routes.js (/api/online-users)"]
        GroupRoutes["group.routes.js (/api/groups)"]
        UserController["userController.js"]
        DashboardController["dashboardController.js"]
    end

    subgraph Database ["Database Layer (MongoDB Schemas)"]
        UserModel["User.js (handle, name, avatar)"]
        FriendRequestModel["FriendRequest.js (sender, receiver)"]
        FriendshipModel["Friendship.js (user1, user2)"]
        MissingModel["MISSING: Friend.js (Triggers 500 Crash)"]
    end

    MobileSearch -- "Broken URL: /users/search" --> UserRoutes
    MobileScreens -- "Broken URL: /online-users (No /api)" --> DashboardRoutes
    MobileIdentity -- "Requires handle" --> MobileProfile
    MobileProfile -- "api.get(/users/:identifier)" --> UserController
    UserController -- "CRASH: require('../models/Friend')" --> MissingModel
    DashboardController -- "Exposes sensitive email" --> UserModel
```

### Complete Capability Inventory

| Capability | Existing Implementation | Frontend / Mobile Location | Backend Location | Route / API / Event | Current Status | Major Problems |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **User Search** | `GlobalSearch.jsx` / `userController.searchUsers` | `client/src/components/search/GlobalSearch.jsx`<br>`WebSocket-Mobile/screens` | `src/controllers/userController.js` | `GET /api/users/search?q=` | **BROKEN** | URL missing `/api`, wrong DTO keys (`data.users`), invalid prop names (`fullName`/`username`). |
| **Active Users** | `OnlineUsersModal.jsx` / `dashboardController.getOnlineUsers` | `client/src/components/users/OnlineUsersModal.jsx`<br>`WebSocket-Mobile/screens` | `src/controllers/dashboardController.js` | `GET /api/online-users` | **BROKEN / SECURITY RISK** | Exposes user `email`; modal uses invalid URL `http://localhost:4000/online-users` (404). |
| **User Profiles** | `Profile.jsx` & `SocialProfile.jsx` | `client/src/pages/Profile.jsx`<br>`WebSocket-Mobile/screens/Profile` | `src/controllers/userController.js` | `GET /api/users/:identifier` | **BROKEN (500 Error)** | Controller attempts `require('../models/Friend')` (missing file); ambiguous `userId` vs `handle` routing. |
| **Friend Requests**| `Friendship.js`, `FriendRequest.js`, `friendController` | `client/src/pages/Friends.jsx`<br>`WebSocket-Mobile/screens/Friends` | `src/controllers/friendController.js` | `POST /api/friends/request` | **PARTIAL** | Contract mismatch (`{ toHandle }` vs `{ to }`); `userService.getRelationshipStatus` uses wrong DB keys (`from`/`to`). |
| **Unfriending** | `friendController.removeFriend` | `client/src/pages/Profile.jsx` (L416) | `src/controllers/friendController.js` | `POST /api/friends/remove` | **BROKEN (404)** | Profile page calls `DELETE /friends/:handle`, but backend only responds to `POST /friends/remove`. |
| **Follow / Unfollow**| `User.followers` & `User.following` arrays | `client/src/pages/Profile.jsx` | `src/controllers/userController.js` | `POST /api/users/:userId/follow`<br>`DELETE /api/users/:userId/follow` | **WORKING** | Redux thunks in `userSlice.js` call non-existent `userService.followUser` method. |
| **Group Discovery**| `Group.isDiscoverable`, `groupService.discoverGroups` | `client/src/pages/groups/Groups.jsx` | `src/controllers/groupController.js` | `GET /api/groups/discover` | **PARTIAL** | Backend service works; isolated under `/groups` tab, missing from Home discovery feed. |

---

## 3. EXACT ROOT CAUSES OF CURRENT PROBLEMS

| Subsystem | Root Cause File & Line Number | Exact Technical Root Cause | Impact on User Experience |
| :--- | :--- | :--- | :--- |
| **Home Search Pipeline** | `GlobalSearch.jsx:6, 41, 43, 168-174` | 1. URL built as `${API_URL}/users/search` (lacks `/api` prefix when `API_URL` defaults to `localhost:4000`).<br>2. Expects `response.data.users` instead of `response.data.data.users`.<br>3. Renders `user.fullName` & `user.username` (fields do not exist on `User` schema). | Search modal displays empty states, throws console errors, and fails to find registered users. |
| **Profile Controller Crash** | `src/controllers/userController.js:147` | Executes `const Friend = require('../models/Friend')`. Model `Friend.js` does not exist (`Friendship.js` and `FriendRequest.js` exist instead). | Profile fetches for non-friends throw a `MODULE_NOT_FOUND` HTTP 500 error. |
| **Active Users Data Leak** | `src/controllers/dashboardController.js:18` | Query `User.find({ isOnline: true }).select('_id handle email name avatar isOnline lastActive')` explicitly includes `email`. | Unauthenticated or peer users can extract sensitive user emails from public active user responses. |
| **Active Users Modal 404** | `OnlineUsersModal.jsx:13, 27` | Direct `axios.get('${API_URL}/online-users')` hits `http://localhost:4000/online-users` (bypasses `/api` route). | Tapping "View All" active users displays a spinner indefinitely due to 404 network error. |
| **Relationship Schema Mismatch** | `src/services/userService.js:70–80` | `FriendRequest.findOne({ from: currentUserId, to: targetUserId, status: 'pending' })` queries non-existent fields (`sender` and `receiver` are schema keys). | Pending friend request statuses always evaluate to `false`, causing UI buttons to show "Add Friend" instead of "Request Sent". |
| **Identity Primitive Silent Failure** | `UserProfile.jsx:114` | Evaluates `if (clickable && user.handle)`. If `user.handle` is missing (e.g. object has `username` or `_id`), click handler silently aborts. | Tapping user avatars or names across various components fails to navigate to profiles. |
| **Unfriend REST Verb Mismatch** | `Profile.jsx:416` | Fires `DELETE /api/friends/${profile.handle}` while backend router only exposes `POST /api/friends/remove`. | Tapping "Unfriend" on a user profile throws an HTTP 404 error. |
| **Missing Post / Chat Routes** | `PostCard.jsx:226`, `NotificationItem.jsx:109`, `FriendCard.jsx:74` | Targets `/posts/:id`, `/post/:id`, or `/messages`. None of these routes exist in `App.jsx`. | Sharing posts or clicking post notifications opens the 404 `<NotFound />` screen. |

---

## 4. HOME SEARCH DIAGNOSIS

```
[User Input] Types "alex" in header search input
    │
    ▼
[GlobalSearch.jsx] performSearch() triggered via useEffect (query.length > 2)
    │
    ├─► Request: GET http://localhost:4000/users/search?q=alex (FAIL 1: Missing /api prefix -> Express 404)
    │
    ▼ (If API URL is configured with /api)
[userController.searchUsers] Executes User.searchUsers("alex", 20)
    │
    ├─► MongoDB Query: User.find({ $text: { $search: "alex" }, accountStatus: "active" })
    │
    ▼
[Backend Response] { success: true, data: { users: [...], count: 1 } }
    │
    ▼
[GlobalSearch.jsx] setResults(response.data.users) (FAIL 2: Data is nested inside response.data.data.users -> sets state to undefined)
    │
    ▼
[GlobalSearch.jsx] Renders user card: user.fullName & @user.username (FAIL 3: User schema has name & handle -> renders empty string)
    │
    ▼
[User Click] handleResultClick('user', user._id)
    │
    └─► Navigates to /profile/65d1f8... (FAIL 4: Profile.jsx expects handle, not ObjectId)
```

**Verdict**: Home search cannot be patched in isolation. It requires a unified `UserSearchService` returning standard `PublicUserDTO` objects and routing to canonical profile endpoints.

---

## 5. ACTIVE USERS DIAGNOSIS

1. **Retrieval Mechanism**: Retrieved via `GET /api/online-users` (`dashboardController.getOnlineUsers`) and real-time Socket.IO presence events (`user:online`, `user:offline`).
2. **Returned Fields**: Returns `_id`, `handle`, `email` (SECURITY LEAK), `name`, `avatar`, `isOnline`, `lastActive`.
3. **Modal Failure**: `OnlineUsersModal.jsx` calls `axios.get('${API_URL}/online-users')` directly without the `/api` prefix, failing with an Express 404 error.
4. **Card Navigation**: `Home.jsx` renders inline active user cards with `navigate('/profile/${user.handle}')`. If a user record lacks `handle` or passes `_id`, navigation fails.
5. **Minimum Architectural Change Required**:
   - Strip `email` from `dashboardController.getOnlineUsers` projection.
   - Update `OnlineUsersModal.jsx` to use the configured `api` client.
   - Standardize click navigation through `useUserProfileNavigation`.

---

## 6. CANONICAL USER PROFILE AUDIT

### Existing Competing Implementations
- **Implementation 1**: `client/src/pages/Profile.jsx` (`/profile/:userId?`) — Primary profile view.
- **Implementation 2**: `client/src/pages/SocialProfile.jsx` (`/social-profile/:userId?`) — Duplicate social profile view with static buttons.
- **Implementation 3**: `client/src/pages/dating/DatingProfileView.jsx` (`/dating/profile/:profileId`) — Subsystem dating profile view.

### Profile Data Fetching & Authorization
- `Profile.jsx` loads profiles via `api.get('/users/${targetHandle}')`.
- Backend controller `userController.getUserProfile` handles both 24-character ObjectIds and string handles.
- **Privacy Boundary**:
  ```javascript
  const isPrivate = user.privacySettings?.profileVisibility === 'private';
  if (isPrivate && !isSelf && !isFriend) {
      userResponse.isPrivateAccount = true;
      userResponse.bio = 'This account is private. Connect to see their activity and posts.';
      userResponse.posts = [];
      userResponse.stories = [];
  }
  ```

---

## 7. GLOBAL USER IDENTITY / CLICKABILITY AUDIT

| Surface / Component | File Location & Line | Rendered Elements | Clickable? | Opens Canonical Profile? | Current Navigation Mechanism |
| :--- | :--- | :--- | :---: | :---: | :--- |
| **Home Search Result** | `GlobalSearch.jsx:163` | `avatar`, `fullName` (undefined), `username` (undefined) | YES | PARTIAL | `navigate(/profile/${user._id})` |
| **Active Users Widget** | `Home.jsx:521` | `avatar`, `name` | YES | YES | `navigate(/profile/${user.handle})` |
| **Active Users Modal** | `OnlineUsersModal.jsx:87` | `avatar`, `name`, `handle` | YES | BROKEN (404) | `navigate(/profile/${user.handle})` |
| **Chat Message Sender** | `MessageBubble.jsx:324` | `sender.name` | **NO** | **NO** | Static `<span>` element |
| **Group Chat Avatar/Sender**| `GroupMessageList.jsx:344`| `avatar`, `senderName` | **NO** | **NO** | Plain `<img>` and `<span>` tags |
| **Chat Profile Sidepanel**| `ChatProfilePanel.jsx:84`| `otherUser.name`, `otherUser.handle` | YES | YES | `navigate(/profile/${otherUser.handle})` |
| **Friends List Item** | `Friends.jsx:210` | `name`, `handle`, `avatar` | YES | YES | `navigate(/profile/${friend.handle})` |
| **Group Member Item** | `GroupMemberList.jsx:75`| `name`, `avatar`, `role` | **NO** | **NO** | Static layout / action menu only |
| **Voice Participant** | `VoiceRoom.jsx:1093` | `displayName`, `avatar` | **NO** | **NO** | Audio mute toggle only |
| **Story Author Ring** | `StoryRing.jsx:45` | `avatar`, `handle` | YES | NO | Opens Story Viewer Modal |
| **Story Viewer Header** | `StoryViewer.jsx:227` | `user.avatar`, `user.name` | **NO** | **NO** | Static header layout |
| **Post Author Header** | `PostCard.jsx:88` | `name`, `handle`, `avatar` | YES | YES | Uses `UserProfile` component |
| **Post Comment Author** | `PostCard.jsx:310` | `comment.user.name`, `avatar` | **NO** | **NO** | Static layout |

---

## 8. USER DISCOVERY EXPERIENCE (NEW USER JOURNEY)

### New-User Flow Analysis (0 Friends)

```
[User Registration Complete]
             │
             ▼
        [Home Page]
             │
             ├─► Header Search ────────► [Empty State / Console Error] ──► (DEAD END)
             │
             ├─► Active Users Modal ───► [HTTP 404 Network Error] ───────► (DEAD END)
             │
             ├─► Chat Messages ────────► [No Messages Exist] ────────────► (DEAD END)
             │
             ├─► Voice Rooms ──────────► [Participants Unclickable] ─────► (DEAD END)
             │
             └─► Friends Page ─────────► [Empty Friends Tab] ────────────► (DEAD END)
```

### Discovery Surface Ranking

| Priority | Discovery Surface | Value to New User | Implementation Complexity | Backend Complexity | Scalability |
| :---: | :--- | :---: | :---: | :---: | :---: |
| **1** | **Suggested Users ("People You May Know")** | High | Low | Low | High |
| **2** | **Unified Global Search (Users, Groups, Channels)** | High | Medium | Medium | High |
| **3** | **Active & Online Users Widget** | High | Low | Low | High |
| **4** | **Recently Joined Users Feed** | Medium | Low | Low | High |
| **5** | **Public Discoverable Groups & Communities** | Medium | Medium | Low | High |
| **6** | **Public Voice Channels & Audio Rooms** | Medium | Low | Low | Medium |

---

## 9. PUBLIC GROUP & PUBLIC CHANNEL DISCOVERY

1. **Groups (`Group.js`)**: Supports `type: 'public'`, `isDiscoverable: true`, and `joinMethod: 'direct' | 'approval'`. Service `groupService.discoverGroups()` correctly filters public discoverable groups. However, discovery is isolated under `/groups` tab `discover` and missing from the primary Home feed.
2. **Channels (`Channel.js` / `VoiceChannel.js`)**: Supports public voice channels (`isPublic: true`). Accessible under `/voice-channels`, but lacks unified search integration.
3. **Visibility Matrix**:
   - `PUBLIC & DISCOVERABLE`: Listed in search, discovery feeds, and home widgets.
   - `UNLISTED`: Accessible only via unique 8-character invite code (`Group.uniqueCode`).
   - `PRIVATE / INVITE-ONLY`: Excluded from discovery APIs; requires admin invitation or verification code.

---

## 10. FRIEND & SOCIAL GRAPH AUDIT

### Data Models & Hybrid Sync
- `FriendRequest.js`: `sender` (ObjectId), `receiver` (ObjectId), `status` ('pending', 'accepted', 'rejected', 'cancelled').
- `Friendship.js`: `user1` (ObjectId), `user2` (ObjectId), unique compound index `{ user1: 1, user2: 1 }`.
- `User.js`: Contains embedded `friends`, `followers`, `following`, `blockedUsers`, and `mutedUsers` arrays.

### REST API & Real-Time Event Inventory

```
POST   /api/friends/request      Body: { to: handle }         Emits: friend:request-received
POST   /api/friends/accept       Body: { from: handle }       Emits: friend:request-accepted
POST   /api/friends/reject       Body: { from: handle }       Emits: NONE
POST   /api/friends/remove       Body: { friendHandle }       Emits: friend:removed
POST   /api/users/:userId/follow Path: :userId                Emits: user:followed
DELETE /api/users/:userId/follow Path: :userId                Emits: user:unfollowed
POST   /api/users/:userId/block  Path: :userId                Emits: NONE (Security Gap)
DELETE /api/users/:userId/block  Path: :userId                Emits: NONE
```

---

## 11. IDENTIFIER ARCHITECTURE

### Comparison of User Identifiers

| Criteria | `userId` (MongoDB ObjectId) | `handle` (Username String) | Recommendation |
| :--- | :--- | :--- | :--- |
| **Immutability** | 100% Immutable (`65d1f8...`) | Mutable (user can rename handle) | **`userId` for DB Relations** |
| **Public URL** | Opaque / Technical | Clean / Human-Readable (`/@john`) | **`handle` for Routing** |
| **DB Performance** | 12-byte binary BSON ObjectId | Indexed string with collation | **`userId` for DB Indexes** |
| **API Parameter Safety** | Strict MongoId regex validation| Regex `[a-z0-9_-]` validation | **Support Both via Lookup** |

### Recommended Standard
- **Canonical Public Route**: `/@:username` (e.g. `/@alex`)
- **Backward-Compatible Alias**: `/profile/:identifier` (redirects to `/@:username` or resolves ObjectId)

---

## 12. CENTRALIZED SERVICES ARCHITECTURE

```
                      ┌─────────────────────────────────┐
                      │    UserProfileNavigationService │
                      └────────────────┬────────────────┘
                                       │
                                       ▼
┌─────────────────────────────────────────────────────────────────────────────┐
│                            UserIdentity Primitive                           │
│  ┌─────────────────────────┐ ┌──────────────────────┐ ┌──────────────────┐  │
│  │ UserAvatar Component    │ │ UserName Component   │ │ UserCard         │  │
│  └─────────────────────────┘ └──────────────────────┘ └──────────────────┘  │
└──────────────────────────────────────┬──────────────────────────────────────┘
                                       │
                                       ▼
                         ┌───────────────────────────┐
                         │   PublicProfilePage.jsx   │
                         └─────────────┬─────────────┘
                                       │
            ┌──────────────────────────┼──────────────────────────┐
            ▼                          ▼                          ▼
┌───────────────────────┐  ┌───────────────────────┐  ┌───────────────────────┐
│ UserProfileService    │  │ UserDiscoveryService  │  │ SocialGraphService    │
│ (Fetch profile & DTO) │  │ (Search & Suggestions)│  │ (Friend & Follow API) │
└───────────────────────┘  └───────────────────────┘  └───────────────────────┘
```

### Proposed Core Services
1. `UserDTOService`: Enforces public sanitization rules, stripping `email`, `phone`, `password`, and security tokens.
2. `UserDiscoveryService`: Aggregates active users, suggested friends, recently joined users, and public communities into unified paginated queries.
3. `SocialGraphService`: Encapsulates friendship creation, friend request transitions, follow/unfollow logic, and block checks.

---

## 13. SCALABILITY & PERFORMANCE AUDIT

1. **MongoDB Text Indexing Limitations**: `User.js` defines a text index `userSchema.index({ name: 'text', handle: 'text', bio: 'text' })`. MongoDB `$text` search requires whole-word tokens and cannot perform prefix matching (e.g. searching `"sha"` fails to match handle `"shahid"`).
2. **Prefix Indexing Solution**: Add a compound index `userSchema.index({ handle: 1, accountStatus: 1 })` and execute prefix regex queries (`/^query/i`) for instant autocomplete.
3. **Debouncing & Throttling**: Enforce a 300ms debounce on input fields with `AbortController` cancellation to drop out-of-order responses.

---

## 14. SECURITY & PRIVACY AUDIT

> [!CAUTION]
> **CRITICAL PRIVACY VULNERABILITIES**
> 1. `dashboardController.getOnlineUsers` selects and exposes `email` in the public API response payload.
> 2. `userController.getUserProfile` strips sensitive data using ad-hoc `delete` statements (`delete userResponse.password`) rather than relying on a mandatory projection DTO helper.

### Mandatory Public User DTO Projection
```javascript
function toPublicUserDTO(userDoc, isFriend = false, isSelf = false) {
    return {
        id: userDoc._id,
        handle: userDoc.handle,
        name: userDoc.name,
        avatar: userDoc.avatar,
        bio: isFriend || isSelf || !userDoc.privacySettings?.isPrivate ? userDoc.bio : '',
        isVerified: userDoc.isVerified,
        isOnline: userDoc.isOnline,
        lastSeen: userDoc.privacySettings?.showLastSeen ? userDoc.lastSeen : null,
        followersCount: userDoc.followersCount || 0,
        followingCount: userDoc.followingCount || 0,
        isPrivateAccount: userDoc.privacySettings?.profileVisibility === 'private'
    };
}
```

---

## 15. CROSS-SCREEN USER IDENTITY MATRIX

| Surface | Displays User? | Currently Clickable? | Opens Canonical Profile? | Provides "Add Friend"? | Current Deficiency / Status |
| :--- | :---: | :---: | :---: | :---: | :--- |
| **Global Header Search** | YES | PARTIAL | NO (Wrong DTO Keys) | NO | Broken property names (`fullName`/`username`) |
| **Home Active Users** | YES | YES | YES | NO | Works only if `user.handle` is populated |
| **Active Users Modal** | YES | BROKEN | NO (404 Error) | NO | HTTP 404 URL base path mismatch |
| **Chat Message Bubbles** | YES | NO | NO | NO | Rendered as static text `<span>` |
| **Chat Profile Panel** | YES | YES | YES | NO | Navigates correctly via `handle` |
| **Friends Page** | YES | YES | YES | YES | Fully functional |
| **Group Member List** | YES | NO | NO | NO | Static avatar + name layout; action menu only |
| **Voice Room Participants**| YES | NO | NO | NO | Non-clickable user cards; audio mute toggle only |
| **Story Viewer** | YES | NO | NO | NO | Ring click opens story viewer modal |
| **Post Cards** | YES | YES | YES | NO | Uses `UserProfile` primitive |
| **Comments Section** | YES | NO | NO | NO | Static layout |
| **Notifications Panel** | YES | PARTIAL | PARTIAL | NO | Notification item clicks vary by type |

---

## 16. RECOMMENDED PRODUCT FLOW (NEW USER JOURNEY)

```
                       REGISTER
                          │
                          ▼
                      HOME PAGE
                          │
       ┌──────────────────┼──────────────────┐
       ▼                  ▼                  ▼
┌──────────────┐  ┌──────────────┐  ┌─────────────────┐
│ SEARCH BAR   │  │ PEOPLE DISCOV│  │ DISCOVER GROUPS │
│ (Global Search)││ (Suggested)  │  │ & CHANNELS      │
└──────┬───────┘  └──────┬───────┘  └────────┬────────┘
       │                 │                   │
       └─────────────────┼───────────────────┘
                         │
                         ▼
             UNIFIED USER CARD / IDENTITY
                         │
                         ▼
             CANONICAL PUBLIC PROFILE (/@username)
                         │
        ┌────────────────┼────────────────┐
        ▼                ▼                ▼
  [ADD FRIEND]       [FOLLOW]        [MESSAGE]
```

---

## 17. RECOMMENDED PHASED IMPLEMENTATION PLAN

```mermaid
gantt
    title Phased Implementation Roadmap
    dateFormat  YYYY-MM-DD
    section Phase 1
    DTO & Controller Bug Fixes      :p1, 2026-10-06, 2d
    section Phase 2
    Canonical Routing & Profile Page :p2, 2026-10-08, 3d
    section Phase 3
    Centralized Identity Primitives  :p3, 2026-10-11, 3d
    section Phase 4
    Search & Active Users Overhaul   :p4, 2026-10-14, 3d
    section Phase 5
    Discovery Hub & Social Graph UI  :p5, 2026-10-17, 4d
```

### Phase 1: Security, DTO & Controller Corrective Fixes
- Fix `userController.js:147` (`require('../models/Friend')` -> use `Friendship.js`).
- Strip `email` from `dashboardController.getOnlineUsers`.
- Create `src/utils/userDTO.js` for sanitized DTO projections.

### Phase 2: Canonical Profile Page & Routing Refactoring
- Add route `/@:username` in `App.jsx` mapping to `PublicProfile.jsx`.
- Deprecate `/social-profile` and unify profile state.
- Support both ObjectId and `@username` lookup transparently.

### Phase 3: Centralized Identity Primitives & Navigation Hook
- Refactor `UserProfile.jsx` to fallback gracefully to `user._id` if `user.handle` is missing.
- Create `useUserProfileNavigation` custom hook.
- Wrap message senders, group members, voice participants, and comment authors in the clickable `UserIdentity` component.

### Phase 4: Search & Active Users Pipeline Fix
- Fix `GlobalSearch.jsx` base URL (`/api/users/search`) and object property mappings (`name`, `handle`, `data.users`).
- Fix `OnlineUsersModal.jsx` API endpoint.
- Add prefix search index for usernames.

### Phase 5: Centralized Discovery Hub ("Discover People & Communities")
- Create `/discover` page with "Suggested People", "Active Users", "Public Groups", and "Voice Rooms".
- Add "Suggested Friends" widget to Home sidebar for users with 0 friends.

---

## 18. EXACT FILES LIKELY TO BE CREATED / MODIFIED PER PHASE

### Phase 1 Files
- `src/controllers/userController.js` (MODIFY)
- `src/controllers/dashboardController.js` (MODIFY)
- `src/utils/userDTO.js` (NEW)

### Phase 2 Files
- `client/src/App.jsx` (MODIFY)
- `client/src/pages/Profile.jsx` (MODIFY / RENAME to `PublicProfile.jsx`)
- `client/src/pages/SocialProfile.jsx` (DELETE / DEPRECATE)

### Phase 3 Files
- `client/src/components/common/UserProfile.jsx` (MODIFY)
- `client/src/components/common/UserIdentity.jsx` (NEW)
- `client/src/hooks/useUserProfileNavigation.js` (NEW)
- `client/src/components/chat/MessageBubble.jsx` (MODIFY)
- `client/src/components/groups/GroupMemberList.jsx` (MODIFY)
- `client/src/pages/voice/VoiceRoom.jsx` (MODIFY)

### Phase 4 Files
- `client/src/components/search/GlobalSearch.jsx` (MODIFY)
- `client/src/components/users/OnlineUsersModal.jsx` (MODIFY)
- `src/models/User.js` (MODIFY - Indexing)

### Phase 5 Files
- `client/src/pages/discovery/DiscoverHub.jsx` (NEW)
- `client/src/components/profile/FriendSuggestionsWidget.jsx` (NEW)

---

## 19. DEPENDENCIES BETWEEN PHASES

```mermaid
graph TD
    Phase1[Phase 1: DTO & Controller Fixes] --> Phase2[Phase 2: Canonical Routing & Profile]
    Phase2 --> Phase3[Phase 3: Identity Primitives & Clickability]
    Phase1 --> Phase4[Phase 4: Search & Active Users Overhaul]
    Phase3 --> Phase5[Phase 5: Discovery Hub & Social Graph]
    Phase4 --> Phase5
```

---

## 20. TEST & VERIFICATION STRATEGY

1. **Automated Integration Tests**:
   - `src/tests/integration/userDiscovery.test.js`: Verify `/api/users/search?q=...` returns standard DTOs without sensitive fields.
   - `src/tests/integration/userProfile.test.js`: Verify non-friend profile fetches return HTTP 200 (not 500) and redact private fields.
2. **Security & Privacy Audit Tests**:
   - Assert `email`, `phone`, `password`, and `security` are undefined in all public user payloads.
3. **Frontend E2E Tests (Cypress / Playwright)**:
   - Test search input in `GlobalSearch.jsx`: Type query -> verify results render -> click result -> verify navigation to `/@username`.
   - Test chat message clickability: Click message sender avatar -> verify profile modal or route opens.

---

## 21. RACE-CONDITION & SECURITY CONSIDERATIONS

- **Search Debouncing**: Un-debounced search inputs cause out-of-order API responses where an earlier query (`"jo"`) completes after a later query (`"john"`). Enforce `AbortController` cancellation on previous HTTP requests.
- **Privacy Enforcement**: Authorization and visibility checks MUST occur on the backend (`UserDTOService`). The frontend must never receive private fields and hide them via CSS.

---

## 22. RISKS & TRADEOFFS

| Design Option | Advantage | Tradeoff / Risk | Mitigation |
| :--- | :--- | :--- | :--- |
| **`/@username` Routes** | Clean, human-readable URLs | User handle changes break legacy links | Keep `/profile/:userId` as an immutable fallback route |
| **MongoDB Regex Prefix Search** | Simple, no external dependencies | Heavy regex can degrade performance at scale | Limit search length (>= 2 chars) & index `{ handle: 1 }` |
| **Universal Identity Clickability**| High discoverability across app | Accidental clicks when selecting text or toggling audio | Use specific click targets on avatars and handle text only |

---

## 23. QUESTIONS REQUIRING PRODUCT DECISIONS

1. **URL Route Format**: Should public profiles standardize on `/@:username` (e.g. `/@john`) or maintain `/profile/:userId`? *(Recommendation: Use `/@:username` for public URLs and support `/profile/:userId` as redirect).*
2. **Profile Layout**: Should Dating profiles (`/dating/profile/:id`) remain isolated or share a tabbed view inside the main public profile? *(Recommendation: Keep dating profiles isolated for privacy reasons).*
3. **Friend Request Flow**: Should tapping "Add Friend" from a profile card immediately send a request or prompt an optional note modal? *(Recommendation: Immediate send with toast confirmation).*

---

AUDIT STATUS: COMPLETE
IMPLEMENTATION STATUS: NOT STARTED
RECOMMENDED NEXT PHASE: ARCHITECTURE PLAN REVIEW
