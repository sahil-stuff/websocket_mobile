# ASTRA Alive Map Mobile — Live Orchestration Progress Register

**Master Orchestrator:** Antigravity  
**Branch:** `feat/local-replica-ngrok-qa` (Wave 1) → `feat/mobile-alive-map-p2-p3` (Wave 2) → `feat/mobile-alive-map-p4-ui` (Wave 3)  
**Started:** 2026-12-17  
**Governance:** `.agents/skills/astra-master-orchestrator/SKILL.md`, `.agents/rules/engineering_orchestration_standards.md`, `.agents/rules/cline_nemotron_delegation.md`

---

## 1. Live Task Register

| ID | Wave | Workstream | Owner | Files (Exclusive) | Status | Reviewer | Evidence |
|---|---|---|---|---|---|---|---|
| `W1-01` | Wave 1 | Fix stale socket lifecycle in `useRealTime.ts` | Antigravity Lead | `src/hooks/map/useRealTime.ts` | `in_progress` | `qa-reviewer`, `security-auditor` | Pending |
| `W1-02` | Wave 1 | Unit test for `useRealTime.ts` (`null -> sock1 -> sock2 -> unmount`) | Nemotron (Cline) | `tests/test_map_realtime_lifecycle.ts` | `in_progress` | Antigravity Lead | Pending |
| `W1-03` | Wave 1 | Wave 1 Verification Gate (`tsc` + 3 test suites) | Antigravity Lead | `astra_audit/HANDOFF.md` | `pending` | `qa-reviewer` | Pending |
| `W2-01` | Wave 2 | P2 350ms rAF lerp + `>30m` snap + P3 `leaflet.markercluster` + 8-marker CSS halos | Antigravity Lead | `src/components/map/LeafletMapView.tsx` | `pending` | `qa-reviewer`, `security-auditor` | Pending |
| `W2-02` | Wave 2 | Unit tests for bridge payload, lerp/snap math, 5Hz batching | Nemotron (Cline) | `tests/test_leaflet_bridge.ts` | `pending` | Antigravity Lead | Pending |
| `W2-03` | Wave 2 | Wave 2 Verification Gate (`tsc` + `test_leaflet_bridge.ts`) | Antigravity Lead | `astra_audit/HANDOFF.md` | `pending` | `qa-reviewer` | Pending |
| `W3-01` | Wave 3 | Scaffold `FloatingMapHeader.tsx`, `DiscoverySheet.tsx`, `QuickDetailDrawer.tsx` | Nemotron (Cline) | `src/components/map/FloatingMapHeader.tsx`, `DiscoverySheet.tsx`, `QuickDetailDrawer.tsx` | `pending` | Antigravity Lead | Pending |
| `W3-02` | Wave 3 | Wire modular P4 overlays into `LocationHubScreen` preserving sub-routes | Antigravity Lead | `app/(tabs)/location/index.tsx` | `pending` | `qa-reviewer`, `security-auditor` | Pending |
| `W3-03` | Wave 3 | Wave 3 Verification Gate + Audit Sync (`ASTRA_COMPLETION_MASTER.md`, `HANDOFF.md`) | Antigravity Lead | `astra_audit/*` | `pending` | `qa-reviewer`, `security-auditor` | Pending |

---

## 2. Issue & Challenge Register (`ISS-xx`)

*(Populated during independent QA/Security/Nemotron challenges)*

---

## 3. Independent Review Register

*(Populated at each Wave exit gate)*

---

## 4. External / Manual Gates (User Hardware / Cloud Console Required)
- `BLK-02`: 2-phone outdoor GNSS + WebRTC QA via `ngrok http 4001` + `npx expo start --dev-client --tunnel -c`.
- `BLK-01`: MongoDB Atlas credential rotation + live/staging `P1.09` migration + `master` merge + production deploy.

