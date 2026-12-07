# Module 09: Nearby Events & Meetups Hub

## 🛠️ Module Overview
- **Primary Source Code**: [events.tsx](file:///home/shahid/projects/WebSocket-Mobile/app/(tabs)/location/events.tsx), [locationApi.ts](file:///home/shahid/projects/WebSocket-Mobile/src/services/locationApi.ts)
- **Assigned Expert**: Community Features & UI/UX Specialist
- **Endpoints**: `GET /events/nearby`, `POST /events/:id/rsvp`.

---

## ⚙️ Event Integration Architecture

1. **Map Pin Rendering**:
   - Renders green event markers (`#22c55e`) on the Leaflet map.
2. **Event Details Modal**:
   - Renders event banner image, host info, category, start/end time, attendee avatars, RSVP toggle button, and venue route navigation.

---

## ✅ Verification & Test Matrix

| Verification Item | Expected Behavior | Verification Status |
| :--- | :--- | :--- |
| **Event Location Pins** | Displays green markers for active upcoming events | PASS |
| **RSVP Toggle** | Posts RSVP status and updates attendee counter | PASS |
| **Venue Route Planning** | Calculates turn-by-turn route directly to event venue | PASS |
