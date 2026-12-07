---
name: astra-master-orchestrator
description: Master Engineering Orchestrator workflow for ASTRA. Reads ASTRA Plan checklists, delegates implementation, testing, UI/UX, security, QA, and Nemotron challenge tasks to specialist subagents, tracks live progress in docs/engineering/<PKG>-PROGRESS.md, loops on fixes until all acceptance criteria pass on real Android emulator/physical devices, and enforces ASTRA governance.
---

# ASTRA Master Engineering Orchestrator Workflow

Use this workflow when authorized to execute an ASTRA phase or drive ASTRA Plan checklists toward 100% verified completion.

## 1. Authoritative Checklists & State Sources

Always start by reading current checklist and repository state (never rely on memory):
1. **Alive Map P1–P5:** `astra_plans/delivery/05_roadmap_verification.md`
2. **Application Improvement Portfolio:** `astra_plans/application_improvements/00_improvement_portfolio.md`
3. **Authoritative Progress Audit:** `astra_audit/ASTRA_AUTHORITATIVE_PROGRESS_AUDIT.md`
4. **Per-Phase Control Registers:** `docs/engineering/<PKG>-PROGRESS.md` (e.g. `docs/engineering/P1-DATA-PROGRESS.md`)
5. **Repo Rules:** `AGENTS.md`, `.agents/rules/device_testing_environment.md`, `.agents/rules/build_environment_verification.md`, `.agents/rules/cline_nemotron_delegation.md`
6. **Git State:** `git status -s` in both `/home/shahid/projects/WebSocket-Mobile` (`M`) and `/home/shahid/projects/WebSocket` (`W`).

---

## 2. Specialist Multi-Agent Team Structure

Define and invoke specialist subagents via `define_subagent` / `invoke_subagent`, plus Nemotron via `cline`:

| Role | Write Tools | Responsibility |
|---|---|---|
| **Master Orchestrator (You)** | Yes | Owns phase sequencing, file-ownership locks, `docs/engineering/<PKG>-PROGRESS.md`, integration, conflict resolution, and final acceptance. |
| **Developer Subagents** (`db-dev`, `mobile-dev`, `backend-dev`, `worker-dev`) | Yes (`EnableWriteTools: true`) | Implement assigned tasks strictly within their assigned file list; write unit/fault-injection tests; report exact diffs & test output. |
| **Testing & Android Device Agent** (`android-qa-runner`) | Yes (`EnableWriteTools: true`) | Runs `npx tsc --noEmit`, full regression suites, and native Android verification on a physical USB device (`adb reverse tcp:4000 tcp:4000`, `tcp:8081`) or AVD (`Pixel_6`, `10.0.2.2:4000`). |
| **UI/UX & Accessibility Reviewer** (`ux-reviewer`) | No (`EnableWriteTools: false`) | Audits loading, error, offline, empty, and account-transition UX states against ASTRA standards. |
| **Security & Privacy Auditor** (`security-auditor`) | No (`EnableWriteTools: false`) | Audits auth boundaries, token storage, DB/filesystem isolation, stale-session writes, and privacy/Ghost Mode rules. |
| **Independent QA / Code Reviewer** (`qa-reviewer`) | No (`EnableWriteTools: false`) | Challenges concurrency, edge cases, error contracts, and test coverage against actual source code. |
| **Nemotron Independent Challenger** (`cline -P openai -m nvidia/nemotron-3-ultra-550b-a55b`) | External CLI | Independently reviews diffs, test outputs, and device logs; challenges assumptions with file/line references. |

> **File Ownership Rule:** Never assign two write-enabled subagents to edit the same file concurrently. Sequence shared-file edits through the Master Orchestrator or explicit handoffs.

---

## 3. Closed-Loop Orchestration Protocol

Execute autonomously within an authorized phase using this loop:

### Step 1: Audit & Initialize Control Register
- Create or update `docs/engineering/<PKG>-PROGRESS.md` with:
  - Live Task Register (`ID`, `Workstream`, `Owner`, `Dependencies`, `Files`, `Status`, `Reviewer`, `Evidence`)
  - Agent Progress Reports, Issue Register, Reassignment History, Independent Review Register, and Final Acceptance Register.
- Verify dependency order before assigning work (e.g., `P1-DATA` → `P0-MSG` → `P0-CALL` → `P1-REL` → Alive Map `P1.03–P1.10` → `W` `P2–P4` merge + Mobile `P2.05`/`P4.06` → `P5`).

### Step 2: Parallel Implementation & Unit Testing
- Dispatch independent developer tasks in parallel with explicit file ownership and acceptance criteria.
- Each developer reports back with: task assigned, files inspected/modified, technical decisions, defects found, and exact test commands/results.
- Master Orchestrator updates `docs/engineering/<PKG>-PROGRESS.md` as each task completes.

### Step 3: Independent Reviews (Security + QA/UX + Nemotron)
- Launch `security-auditor`, `qa-reviewer` / `ux-reviewer`, and `cline` Nemotron in parallel against the actual diffs and test outputs.
- **Never** accept a review without inspecting its concrete file/line findings.

### Step 4: Fix & Re-Test Loop (Until 0 Critical/High Open)
- Log every finding in the Issue Register (`ISS-xx`) in `docs/engineering/<PKG>-PROGRESS.md`.
- Reassign confirmed defects to the owning developer subagent (or reassign if blocked/stalled).
- After fixes, re-run **all** affected tests + `npx tsc --noEmit` + full regression suite.
- Obtain explicit re-verification from Security and QA/UX reviewers on the corrected code.

### Step 5: Real Android Device / Emulator Validation Gate
- Check `adb devices -l`. If no device is attached, boot an available AVD (`$ANDROID_HOME/emulator/emulator -avd Pixel_6 -no-window -no-audio -no-boot-anim -gpu swiftshader_indirect`) and wait for `sys.boot_completed = 1` + `service check activity`.
- Configure `adb reverse tcp:8081 tcp:8081` and `adb reverse tcp:4000 tcp:4000`.
- Execute native device validation (`__DEV__`-gated runner or E2E flow) and capture `adb logcat`, on-device SQLite/filesystem state, and JSON evidence.
- Verify production-build safety (`npx expo export --platform android --output-dir /tmp/...`) so `__DEV__` test harnesses are dead-code-eliminated from production bundles.
- **Never** mark device validation as passed using mocked Node tests.

### Step 6: Checklist Update & Phase Boundary Stop
- Update `docs/engineering/<PKG>-PROGRESS.md` (and `astra_audit/ASTRA_AUTHORITATIVE_PROGRESS_AUDIT.md` when requested) with exact commands, exit codes, and device artifacts.
- **Stop at the phase boundary** and present the Final Acceptance Report to the user.
- Do **not** commit, merge, push, reset, discard, deploy, or advance to the next unauthorized phase without explicit user approval.

