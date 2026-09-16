# Feature Parity Implementation Plan Generator Prompt

## Role
Senior System Architect & Technical Planner

## Goal
Produce an executable implementation checklist for achieving 100% feature parity between `WebSocket-Mobile` (mobile) and `WebSocket` (webapp).

## Constraints
**Input sources you MUST consume in full before planning:**
- `/home/shahid/projects/WebSocket-Mobile/documents/webapp_analysis/webapp_features.md` (Source of Truth)
- `/home/shahid/projects/WebSocket-Mobile/documents/webapp_analysis/comparison_report.md` (Execution log & gap analysis)
- `/home/shahid/projects/WebSocket-Mobile/src/` (Mobile app source - focus on `api/domains/`, `components/`, `features/`, `hooks/`)
- `/home/shahid/projects/WebSocket-Mobile/app/` (Expo Router structure)
- `/home/shahid/projects/WebSocket-Mobile/MOBILE_DEVELOPMENT_STEERING.md` (Critical: "Do NOT create custom backend routes")

**Output format:** Machine-readable, step-by-step implementation checklist. **Zero fluff.** Lower model will execute this verbatim.

**Verification:** For every item, specify *exactly how to confirm completion* (file changes, UI behavior, API calls).

**Assumptions:**
- Backend (`/home/shahid/projects/WebSocket/`) is stable and matches webapp spec.
- Mobile app uses Expo SDK 51+, React Native, TypeScript, Redux Toolkit, Socket.io.
- Follow existing patterns in codebase (do not invent new structures).

---

## Planning Instructions

### STEP 1: ABSORB SOURCE OF TRUTH
- Read `webapp_features.md` → Extract **every** numbered feature (1.1 through 10.6) as a canonical requirement.
- For each, note:
  - Webapp component names (e.g., `VideoCall.jsx`)
  - Key UI elements (e.g., "mute/unmute controls, participant lists")
  - Critical API endpoints (e.g., `GET /call/history`)
  - Socket events (e.g., `call:initiated`)

### STEP 2: CROSS-REFERENCE WITH EXECUTION LOG
- Read `comparison_report.md` → Identify:
  - ✅ **FIXED** items: Verify they match webapp spec *exactly* (if not, flag for rework)
  - ⚠️ **PARTIAL** items: Detail *exactly* what’s missing (e.g., "Breakout Rooms: host can create rooms but cannot assign users")
  - ❌ **MISSING** items: (None per log, but verify)

### STEP 3: AUDIT CURRENT MOBILE APP
- Spot-check 2-3 implemented features against webapp spec (e.g., open `app/call/[roomId].txs` and compare to `VideoCall.jsx` description).
- Confirm:
  - API calls use `src/api/domains/*.api.ts` (no inline `fetch`/`axios`)
  - Real-time data uses socket bus (no polling)
  - Design tokens match `ARCHITECTURE.md` (`#090d16`, `#0f172a`, etc.)

### STEP 4: GENERATE EXECUTION CHECKLIST
For **each canonical feature** from `webapp_features.md` (1.1 to 10.6), output:
```
[FEATURE ID] [FEATURE NAME]
STATUS: [✅ VERIFIED | ⚠️ PARTIAL: [gap description] | ❌ MISSING]
ACTIONS:
  1. FILE: [Absolute path to file]
     - MODIFY: [Exact change]
     - OR CREATE: [New file path]
     - FOLLOW PATTERN: [Reference existing file]
  2. API: [Endpoint, file, action]
  3. SOCKET: [Event, file, action]
  4. REDUX: [Slice, action] (if needed)
  5. UI SPEC: [Must match webapp, design tokens]
  6. VERIFICATION: [Run command, check, API call, socket event]
```

### STEP 5: FINAL VALIDATION
- Ensure checklist covers **all 36 features** from webapp_features.md.
- For ✅ VERIFIED items: Add one-line confirmation.
- Output **only the checklist** — no explanations, no preamble.

---

## Why This Saves Tokens
- **Higher model does heavy lifting once**: Reads all docs, audits code, resolves ambiguities.
- **Lower model gets pure execution**: Just follows numbered steps — no re-reading, no interpretation.
- **Verification built-in**: Prevents "false completion" (lower model can’t skip hard parts).
- **Zero ambiguity**: Absolute paths, exact file changes, expected outcomes.

## Acknowledgement of Requirements
I confirm I understand:
1. You need a **plan-generating prompt** for a high-capacity model (to minimize its token usage on repeated context loading).
2. The output must be **executable by a lower-capacity model** without additional research.
3. The plan must guarantee **100% feature parity** by leveraging the webapp as the source of truth.
4. All constraints from your repo (Expo Router, shared backend, no custom API routes) are honored.