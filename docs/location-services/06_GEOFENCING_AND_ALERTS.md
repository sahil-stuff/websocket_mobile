# Module 06: Geofencing & Perimeter Alert System

## 🛠️ Module Overview
- **Primary Source Code**: [locationApi.ts](file:///home/shahid/projects/WebSocket-Mobile/src/services/locationApi.ts), [index.tsx](file:///home/shahid/projects/WebSocket-Mobile/app/(tabs)/location/index.tsx)
- **Assigned Expert**: Security & Background Service Expert
- **Endpoints**: `GET /geofences`, `POST /geofences`, `DELETE /geofences/:id`.

---

## ⚙️ Geofence Boundary Architecture

1. **Circular Radius Creation**:
   - Allows users to create circular geofence zones (e.g. 500m radius) around current location or long-press map coordinates.
2. **Perimeter Detection**:
   - `notifyOnEnter` & `notifyOnExit` triggers boundary breach alerts when user enters or exits the geofenced circle.

---

## ✅ Verification & Test Matrix

| Verification Item | Expected Behavior | Verification Status |
| :--- | :--- | :--- |
| **Geofence Creation** | Posts center coordinates and radius to `/geofences` | PASS |
| **Geofence Rendering** | Renders circular boundary overlay on map | PASS |
| **Entry/Exit Trigger** | Sends push notification when device crosses perimeter | PASS |
| **Geofence Deletion** | Deletes geofence ID and removes circle layer | PASS |
