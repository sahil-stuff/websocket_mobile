# Module 07: Location Privacy & Ghost Mode System

## 🛠️ Module Overview
- **Primary Source Code**: [GhostModeBanner.tsx](file:///home/shahid/projects/WebSocket-Mobile/src/components/map/GhostModeBanner.tsx), [locationApi.ts](file:///home/shahid/projects/WebSocket-Mobile/src/services/locationApi.ts)
- **Assigned Expert**: Security & Privacy Engineer
- **Endpoints**: `PUT /location/privacy`.

---

## ⚙️ Privacy & Location Fuzzing Architecture

1. **Ghost Mode**:
   - Completely hides user's position from public map radar (`ghostMode: true`).
2. **Fuzzy Location**:
   - Offsets actual coordinates by a random fuzzy radius (e.g. 500m) to obscure exact home address while preserving general neighborhood proximity.

---

## ✅ Verification & Test Matrix

| Verification Item | Expected Behavior | Verification Status |
| :--- | :--- | :--- |
| **Ghost Mode Toggle** | Updates privacy setting via `PUT /location/privacy` | PASS |
| **Position Masking** | Hides user avatar from other users' nearby map radar | PASS |
| **Fuzzy Radius Offset** | Applies mathematical jitter to coordinate broadcast | PASS |
| **Banner UI State** | Displays dark purple banner when Ghost Mode is enabled | PASS |
