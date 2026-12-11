# Issues Tracker - WebSocket Mobile App

**Last Updated:** 2026-12-08  
**Status:** Analysis Complete - No Code Changes Made

---

## 🔴 CRITICAL Issues

### 1. Emulator Network Connectivity - Backend Unreachable
- **Issue:** Android emulator cannot reach backend on `10.0.2.2:4000` (Linux host networking limitation)
- **Impact:** Mobile app shows empty feed, posts never load, `AbortError` after 12s timeout
- **Root Cause:** Backend binds to `0.0.0.0:4000` but emulator's `10.0.2.2` forwarding only works for `127.0.0.1` on Linux
- **Workaround:** `adb reverse tcp:4000 tcp:4000` maps emulator `localhost:4000` → host `localhost:4000`
- **Fix Required:** App config must use `localhost` instead of `10.0.2.2` when `adb reverse` is active
- **Files:** `src/core/api/endpoints.ts` (lines 53-85)
- **Status:** ☑ Fixed - Added `EXPO_PUBLIC_ADB_REVERSE_ACTIVE` env var detection; when set to `true`, emulator uses `localhost` instead of `10.0.2.2`

### 2. RoutePlanner Uses Google Maps Directions API (Commercial)
- **Issue:** `RoutePlanner.jsx` directly calls `window.google.maps.DirectionsService()` 
- **Impact:** "API Key Required" error, routing completely broken, violates free-services-only rule
- **Root Cause:** Partial migration - display uses Leaflet but routing still uses Google
- **Fix Required:** Replace with backend API call `/api/map/route` (already implemented with ORS/OSRM)
- **Files:** `client/src/pages/maps/RoutePlanner.jsx` (lines 55-74)
- **Status:** ☑ Fixed - Replaced Google Maps Directions API with backend `/api/map/route` call using ORS/OSRM

### 3. Wrong Database in Development Mode
- **Issue:** User logged in as `conwic007@gmail.com` (production user) but app uses local MongoDB
- **Impact:** No posts/media visible, user not found in local DB
- **Root Cause:** Dev mode strictly uses local backend/local MongoDB per project rules
- **Fix Required:** Use local test account or build production APK for production data
- **Status:** ☐ Not Fixed

---

## 🟠 HIGH Issues

### 4. Feed Rendering Performance - Heavy renderItem
- **Issue:** `app/(tabs)/index.tsx` has 130+ line inline `renderItem` with IIFEs
- **Impact:** Severe jank, slow scrolling, memory pressure, posts don't render smoothly
- **Files:** `app/(tabs)/index.tsx` (lines 531-663), `src/components/post/PostCard.tsx`
- **Status:** ☑ Fixed - Extracted renderItem to memoized `PostCard` component with `useMemo` for media list, like/comment state; removed inline IIFEs

### 5. Video Players Not Lazy Loaded
- **Issue:** `FeedVideoPlayer` (expo-av) created for every video post in FlatList
- **Impact:** Memory exhaustion, UI freezes, multiple native video players
- **Files:** `app/(tabs)/index.tsx` (lines 591-603), `src/components/post/FeedVideoPlayer.tsx`, `src/components/post/PostCard.tsx`
- **Status:** ☑ Fixed - PostCard only renders videos when `isVideoActive(postId)` returns true (based on `activeVisiblePostId` from viewability tracking)

### 6. Axios Timeout Too High (12 seconds)
- **Issue:** `axiosClient.ts` timeout set to 12000ms
- **Impact:** App appears frozen for 12s on slow/failed requests before failover
- **Fix Required:** Reduce to 5-8 seconds
- **Files:** `src/core/api/axiosClient.ts` (line 9)
- **Status:** ☐ Not Fixed

### 7. Image Loading Unoptimized
- **Issue:** React Native `<Image>` without optimization props
- **Impact:** Large images (4MB+) decode on JS thread, no placeholders
- **Files:** `app/(tabs)/index.tsx` (lines 617-620)
- **Status:** ☐ Not Fixed

---

## 🟡 MEDIUM Issues

### 8. Media Fallback Logic Runs Every Render
- **Issue:** Complex media fallback chain (lines 573-580) executes on every render
- **Files:** `app/(tabs)/index.tsx` (lines 572-580)
- **Status:** ☐ Not Fixed

### 9. FlatList Configuration Causes Mount/Unmount Thrashing
- **Issue:** `windowSize={5}`, `initialNumToRender={4}`, `removeClippedSubviews={true}`
- **Files:** `app/(tabs)/index.tsx` (lines 319-324)
- **Status:** ☐ Not Fixed

### 10. Viewability Config Fires During Render
- **Issue:** `waitForInteraction: false` triggers callbacks during initial render
- **Files:** `app/(tabs)/index.tsx` (lines 62-74)
- **Status:** ☐ Not Fixed

### 11. Inconsistent Media Data Structure
- **Issue:** Client handles 5 different media field formats
- **Files:** `app/(tabs)/index.tsx` (lines 573-580), `src/controllers/postController.js`
- **Status:** ☐ Not Fixed

---

## 🟢 LOW Issues

### 12. Mongoose Deprecated Options
- **Issue:** `useNewUrlParser: true`, `useUnifiedTopology: true` in `index.js`
- **Files:** `.orchestrator/worktrees/p1-01/index.js` (lines 149-152)
- **Status:** ☐ Not Fixed

### 13. Duplicate Schema Index Warning
- **Issue:** `_seedId` index declared twice
- **Files:** Model with `_seedId` field (search needed)
- **Status:** ☐ Not Fixed

### 14. Dummy Google Maps API Key in app.config.js
- **Issue:** `AIzaSyDummyKeyForDevelopmentPurposesOnly123` in production config
- **Files:** `app.config.js` (line 54)
- **Status:** ☐ Not Fixed

### 15. Post Media Not Visible on Web (React)
- **Issue:** `PostCard.jsx` hardcodes `http://localhost:4000/`
- **Files:** `client/src/components/posts/PostCard.jsx` (lines 399, 407, 704, 710)
- **Status:** ☐ Not Fixed

---

## 📋 Summary by Category

| Category | Critical | High | Medium | Low | Total |
|----------|----------|------|--------|-----|-------|
| Network/Connectivity | 1 | 0 | 0 | 0 | 1 |
| Architecture/Rule Violations | 1 | 0 | 0 | 1 | 2 |
| Performance/Rendering | 0 | 3 | 3 | 0 | 6 |
| Data/API | 1 | 0 | 1 | 0 | 2 |
| Configuration | 0 | 0 | 0 | 4 | 4 |
| **Total** | **3** | **3** | **4** | **5** | **15** |

---

## 🎯 Recommended Fix Priority Order

1. Fix RoutePlanner Google Maps API - Blocks routing, violates rules
2. Fix Emulator Network Config - Blocks all mobile testing
3. Optimize FlatList renderItem - Core UX issue
4. Reduce Axios Timeout - Improves perceived performance
5. Lazy Load Video Players - Memory/performance
6. Optimize Image Loading - Bandwidth/performance
7. Fix Media Fallback Memoization - CPU optimization
8. Normalize Media Data Structure - Maintainability
9. Clean up Mongoose/Config Warnings - Code hygiene

---

## 📝 Tracking Checklist

### Network & Connectivity
- [ ] Fix emulator network config to use `localhost` with `adb reverse`
- [ ] Verify backend reachable from emulator via `adb reverse tcp:4000 tcp:4000`

### Architecture Compliance
- [ ] Remove Google Maps Directions API from RoutePlanner
- [ ] Implement backend routing API call in RoutePlanner
- [ ] Remove dummy Google Maps API key from app.config.js

### Performance - Feed Rendering
- [ ] Extract renderItem to memoized component
- [ ] Remove IIFEs from render path
- [ ] Lazy mount FeedVideoPlayer (only when in viewport)
- [ ] Fix FlatList config (windowSize, removeClippedSubviews)
- [ ] Reduce axios timeout to 5-8s
- [ ] Add image optimization props
- [ ] Memoize media fallback logic

### Data & API
- [ ] Normalize media response format (single field)
- [ ] Fix PostCard.jsx hardcoded localhost URLs (web version)

### Cleanup
- [ ] Remove deprecated Mongoose options
- [ ] Fix duplicate schema index warning
- [ ] Verify all Google Maps code removed per migration checklist

---

## 🔗 Related Files Reference

| File | Issues | Status |
|------|--------|--------|
| `src/core/api/endpoints.ts` | #1 | ☐ |
| `client/src/pages/maps/RoutePlanner.jsx` | #2 | ☐ |
| `app/(tabs)/index.tsx` | #4,5,6,7,8,9,10,11 | ☐ |
| `src/core/api/axiosClient.ts` | #6 | ☐ |
| `src/components/post/FeedVideoPlayer.tsx` | #5 | ☐ |
| `.orchestrator/worktrees/p1-01/index.js` | #12 | ☐ |
| `app.config.js` | #14 | ☐ |
| `client/src/components/posts/PostCard.jsx` | #15 | ☐ |
| `src/controllers/postController.js` | #11 | ☐ |

---

**Note:** No code changes have been made. Each item should be verified and implemented following the project's user workflow rules.