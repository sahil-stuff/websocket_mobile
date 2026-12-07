# Module 02: Turn-by-Turn Navigation & Routing Engine

## 🛠️ Module Overview
- **Primary Source Code**: [index.tsx](file:///home/shahid/projects/WebSocket-Mobile/app/(tabs)/location/index.tsx), [locationApi.ts](file:///home/shahid/projects/WebSocket-Mobile/src/services/locationApi.ts)
- **Assigned Expert**: Application Architecture Expert
- **Core APIs**: `/api/map/route`, `/api/routing/plan`, OSRM Routing Protocol.

---

## ⚙️ Navigation Architecture & State Machine

```
       [ USER SELECTS DESTINATION ]
                    │
                    ▼
     [ REQUEST ROUTE: POST /api/map/route ]
                    │
                    ▼
   [ DRAW 3-LAYER ORGANIC POLYLINE ON MAP ]
                    │
                    ▼
  [ START LIVE NAVIGATION: isNavigating = true ]
                    │
                    ├───────────────────────────────┐
                    ▼                               ▼
    [ LIVE SPEED & HEADING WATCH ]     [ AUTO STEP ADVANCEMENT ]
                    │                               │
                    ▼                               ▼
      [ VOICE TTS INSTRUCTION ]        [ OFF-ROUTE RECALCULATION ]
```

---

## 💡 Key Features & UI Components

1. **Sky-Blue Turn Card**:
   - Displays distance to next maneuver (`330 m`), direction icon (`turn-right`, `turn-left`, `straight`), and target street header.
2. **Organic 3-Layer Polyline**:
   - Polyline glow layer (`#0284c7`, weight 8), core line (`#38bdf8`, weight 4), and outline shadow (`#090d16`, weight 12).
3. **Bottom Metrics Dashboard**:
   - Real-time speed readout ($\text{km/h}$), sky-blue arrival time ETA, remaining distance, and Stop Navigation button.

---

## ✅ Verification & Test Matrix

| Verification Item | Expected Behavior | Verification Status |
| :--- | :--- | :--- |
| **Route Calculation** | Returns polyline points and maneuver step array | PASS |
| **Maneuver Advancement** | Step index increments as user moves within 30m of turn | PASS |
| **Off-Route Recalculation** | Triggers route recalculation if distance > 60m from polyline | PASS |
| **Voice Trigger** | Announces step instruction upon step change | PASS |
| **Metrics Calculation** | Accurately converts m/s to km/h and estimates ETA | PASS |
