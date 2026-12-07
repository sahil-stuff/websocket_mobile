# Module 10: Dating & Spatial Match Proximity System

## 🛠️ Module Overview
- **Primary Source Code**: [useMapData.ts](file:///home/shahid/projects/WebSocket-Mobile/src/hooks/map/useMapData.ts), [useMapLayers.ts](file:///home/shahid/projects/WebSocket-Mobile/src/hooks/map/useMapLayers.ts)
- **Assigned Expert**: Senior Mobile Developer
- **Endpoints**: `GET /dating/discovery/feed`.

---

## ⚙️ Spatial Proximity Architecture

1. **Map Pin Rendering**:
   - Renders pink heart markers (`#ec4899`) for single profiles in proximity.
2. **Distance Calculation**:
   - Haversine distance formula calculates exact radial distance in meters / kilometers between current user and match profile.

---

## ✅ Verification & Test Matrix

| Verification Item | Expected Behavior | Verification Status |
| :--- | :--- | :--- |
| **Dating Pins Display** | Displays pink heart markers when Dating layer is active | PASS |
| **Proximity Calculation** | Accurately computes distance in km | PASS |
| **Profile Card Action** | Opens dating match profile preview sheet on marker tap | PASS |
