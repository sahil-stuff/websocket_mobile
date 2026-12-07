# Module 05: Places Search & Geocoding Service

## 🛠️ Module Overview
- **Primary Source Code**: [locationApi.ts](file:///home/shahid/projects/WebSocket-Mobile/src/services/locationApi.ts), [index.tsx](file:///home/shahid/projects/WebSocket-Mobile/app/(tabs)/location/index.tsx)
- **Assigned Expert**: Backend Integration Specialist
- **Endpoints**: `GET /places`, `GET /places/nearby`.

---

## ⚙️ Search Flow & Recent Search Memory

1. **Query Input & Debounced Fetch**:
   - `searchPlaces(query, lat, lng)` fetches geocoded locations matching user input.
2. **Suggestions Dropdown**:
   - Renders a floating suggestion card below the search bar.
3. **Recent Search History**:
   - Persisted via `AsyncStorage` (`@recent_searches_key`), loading last 5 search queries automatically on search focus.

---

## ✅ Verification & Test Matrix

| Verification Item | Expected Behavior | Verification Status |
| :--- | :--- | :--- |
| **Search Query Autocomplete** | Returns matching place coordinates and names | PASS |
| **Suggestion Selection** | Pans map view to selected place and draws route | PASS |
| **Recent Searches Storage** | Saves unique search strings to AsyncStorage | PASS |
| **Keyboard Dismissal** | Dismisses keyboard smoothly on suggestion tap | PASS |
