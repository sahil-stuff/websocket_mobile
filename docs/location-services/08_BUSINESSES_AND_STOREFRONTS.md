# Module 08: Nearby Businesses & Storefronts Hub

## 🛠️ Module Overview
- **Primary Source Code**: [business.tsx](file:///home/shahid/projects/WebSocket-Mobile/app/(tabs)/location/business.tsx), [locationApi.ts](file:///home/shahid/projects/WebSocket-Mobile/src/services/locationApi.ts)
- **Assigned Expert**: UI/UX & Local Services Specialist
- **Endpoints**: `GET /businesses`, `GET /businesses/nearby`, `POST /businesses/:id/checkin`.

---

## ⚙️ Business Integration Architecture

1. **Map Pin Rendering**:
   - Renders orange storefront markers (`#f59e0b`) on the Leaflet map.
2. **Business Details Sheet**:
   - Displays cover photo, rating stars, category tags, opening hours, active promos, check-in button, and 1-tap route navigation.

---

## ✅ Verification & Test Matrix

| Verification Item | Expected Behavior | Verification Status |
| :--- | :--- | :--- |
| **Business Data Fetch** | Retrieves nearby businesses matching active radius | PASS |
| **Map Pin Selection** | Opens business details sheet on marker press | PASS |
| **Promo Redemption** | Validates promotion code via backend API | PASS |
| **Route Initiation** | Draws route to business coordinates from current location | PASS |
