# ASTRA Alive Map Mobile — Live Orchestration Progress Register

**Master Orchestrator:** Antigravity  
**Branches:** `feat/local-replica-ngrok-qa` (`539db3d9`, Wave 1) → `feat/mobile-alive-map-p2-p3` (`05f1636c`, Wave 2) → `feat/mobile-alive-map-p4-ui` (Wave 3)  
**Completed:** 2026-12-17  
**Governance:** `.agents/skills/astra-master-orchestrator/SKILL.md`, `.agents/rules/engineering_orchestration_standards.md`, `.agents/rules/cline_nemotron_delegation.md`

---

## 1. Live Task Register

| ID | Wave | Workstream | Owner | Files (Exclusive) | Status | Reviewer | Evidence |
|---|---|---|---|---|---|---|---|
| `W1-01` | Wave 1 | Fix stale socket lifecycle in `useRealTime.ts` + privacy/null guards | Antigravity Lead | `src/hooks/map/useRealTime.ts` | `done` (`539db3d9`) | `qa-reviewer`, `security-auditor` | 0 Critical/High; `3/3` pass |
| `W1-02` | Wave 1 | Unit test for `useRealTime.ts` (`null -> sock1 -> sock2 -> unmount`) | Nemotron (Cline) | `tests/test_map_realtime_lifecycle.ts` | `done` (`539db3d9`) | Antigravity Lead, `qa-reviewer` | `test_map_realtime_lifecycle.ts` `3/3` |
| `W1-03` | Wave 1 | Wave 1 Verification Gate (`tsc` + 3 test suites) | Antigravity Lead | `docs/engineering/ALIVE-MAP-MOBILE-PROGRESS.md` | `done` | `qa-reviewer`, `security-auditor` | `tsc` 0 errors; `3/3`, `7/7`, `3/3` |
| `W2-01` | Wave 2 | P2 350ms rAF lerp + `>30m` snap + P3 `leaflet.markercluster` (SRI) + 8-marker CSS halos | Antigravity Lead | `src/components/map/LeafletMapView.tsx` | `done` (`05f1636c`) | `qa-reviewer`, `security-auditor` | 0 Critical/High; `4/4` pass |
| `W2-02` | Wave 2 | Unit tests for bridge payload, lerp/snap math, 5Hz batching | Antigravity Lead | `tests/test_leaflet_bridge.ts` | `done` (`05f1636c`) | `qa-reviewer` | `test_leaflet_bridge.ts` `4/4` |
| `W2-03` | Wave 2 | Wave 2 Verification Gate (`tsc` + `test_leaflet_bridge.ts`) | Antigravity Lead | `src/components/map/LeafletMapView.tsx` | `done` | `qa-reviewer`, `security-auditor` | `tsc` 0 errors; `4/4` |
| `W3-01` | Wave 3 | Modularize `FloatingMapHeader.tsx`, `DiscoverySheet.tsx`, `QuickDetailDrawer.tsx` | Antigravity Lead | `src/components/map/FloatingMapHeader.tsx`, `DiscoverySheet.tsx`, `QuickDetailDrawer.tsx` | `done` | `qa-reviewer` | Strict TS props + `GhostModeBanner` |
| `W3-02` | Wave 3 | Wire modular P4 overlays into `LocationHubScreen` preserving sub-routes | Antigravity Lead | `app/(tabs)/location/index.tsx` | `done` | `qa-reviewer` | All 5 sub-routes & FAB intact |
| `W3-03` | Wave 3 | Wave 3 Verification Gate + Handoff Sync | Antigravity Lead | `astra_audit/HANDOFF.md` | `done` | `qa-reviewer` | `tsc` 0 errors; all 4 suites pass |

---

## 2. Issue & Challenge Register (`ISS-xx`)

| ID | Wave | Severity | Finding | Resolution | Status |
|---|---|---|---|---|---|
| `ISS-01` | Wave 1 | High | `entity:revoked` did not filter `discoveryResults`; `location:update` did not fail closed on Ghost Mode / nullified coordinates; handlers crashed on `null` payloads (`security-auditor`) | Added fail-closed removal of `markers` + `discoveryResults` on Ghost Mode / `visibility: 'nobody'` / `revoked` / null coords, plus `null` & numeric/bounds guards in `useRealTime.ts` | `resolved` (re-verified 0 Critical/High) |
| `ISS-02` | Wave 2 | High | `pulsingEventCount` reset per `updateMarkers` batch; `.leaflet-marker-icon` CSS `transition` conflicted with rAF lerp & `>30m` snap (`qa-reviewer`) | Replaced per-batch counter with persistent `pulsingEventIds` Set; removed conflicting CSS transitions on `.leaflet-marker-icon` | `resolved` (re-verified 0 Critical/High) |
| `ISS-03` | Wave 2 | Medium | `leaflet.markercluster@1.5.3` CDN assets omitted SRI `integrity` attributes; `clusterGroup` remained visible at `zoom < 14` (`qa-reviewer`, `security-auditor`) | Added verified `sha384-...` SRI hashes; toggled `clusterGroup` on/off map in `renderCategoryHeatmap` at `isMacroZoom` | `resolved` |
| `ISS-04` | Wave 3 | Medium | `FloatingMapHeader` `activeBg: 'transparent'` hid white active text; `DiscoverySheet` `top: 150` overlapped header; `QuickDetailDrawer` lacked `name` fallback & `id` guard (`qa-reviewer`) | Resolved `'transparent'` to `#0284c7`; moved `DiscoverySheet` to `top: 192` + disabled empty expand; added `name` fallback & `cardId != null` guard | `resolved` |

---

## 3. External / Manual Gates (User Hardware / Cloud Console Required)
- `BLK-02`: 2-phone outdoor GNSS + WebRTC QA via `ngrok http 4001` + `npx expo start --dev-client --tunnel -c`.
- `BLK-01`: MongoDB Atlas credential rotation + live/staging `P1.09` migration + `master` merge + production deploy.
