# ASTRA Orchestrator — Open-Source Architecture Intelligence & Gap Analysis

**Report Date**: 2026-11-28  
**Scope**: Read-only technical study of 8 open-source AI software-engineering orchestrators compared against ASTRA Orchestrator (Phases 1–3D) across `/home/shahid/projects/WebSocket-Mobile` and `/home/shahid/projects/WebSocket`.

---

## 1. Executive Summary

**Core Question**: *What must ASTRA Orchestrator learn or improve so that it can independently manage the ASTRA roadmap, select the correct work, delegate it to the correct specialists, implement it, verify it, recover from failures, and deliver the completed application safely — without requiring the user to act as its project manager?*

ASTRA Orchestrator already possesses a remarkably strong **execution-safety and governance core** (SQLite Schema v8, Git worktree isolation, dirty-worktree overlap detection, pre-apply diff/secret/test-weakening policy, atomic file locking, safe cancellation + quarantine, commit-bound QA freshness, physical-device gates, and a five-surface SSE Command Center). Across several safety dimensions, ASTRA already matches or exceeds the studied open-source projects.

However, **five structural gaps** still force the user to act as ASTRA's project manager:
1. **No Multi-Factor Priority & Engineering Manager Engine**: ASTRA selects tasks via static `priority` + FIFO (`COALESCE(m.priority, 50) DESC, t.created_at ASC`), lacking severity/impact/urgency/risk/effort scoring, blocked-front-queue restoration (`issue-orchestrator`), or next-best-action recommendations.
2. **Coarse Milestone Decomposition**: `plansDiscovery.ts` maps 1 roadmap table row (`P1.01`..`P4.07`) to 1 monolithic task, lacking bounded subtask decomposition with file-hint overlap flags (`agentgrid`) or validated Plan schemas (`AgentBridge`).
3. **No Persistent Engineering Knowledge Base**: ASTRA injects only the last single failure into `priorAttemptContext`, lacking a persistent architectural/gotcha/decision memory (`metaswarm` `.beads/knowledge/`, `agent-fleet-orchestrator` `MemoryService`) or context compaction (`OpenHands` condensers).
4. **Antigravity Typed-Subagent Bridge Gap**: `hostSupervisor.ts` can launch top-level Antigravity conversations via `ConversationService`, whereas typed specialist subagents (`astra-developer`, `astra-qa-engineer`, `astra-code-reviewer`, `astra-security-auditor`) are only callable inside an active agent turn (`invoke_subagent`).
5. **Automated Visual & Device Verification Wiring**: ASTRA enforces `PHYSICAL_DEVICE_VERIFICATION` and `qaFresh` gates, but lacks an automated browser/screenshot verifier loop (`agentgrid` Playwright verifier, `metaswarm` `ux-reviewer`) wired into `hostSupervisor.ts`.

---

## 2. Projects Studied & Maturity Assessment

| # | Repository | Language / Stack | Activity (`pushed_at`) | Maturity Assessment | Verified Evidence |
|---|---|---|---|---|---|
| 1 | [OpenHands/OpenHands](https://github.com/OpenHands/OpenHands) | TypeScript / Python | 2026-11-28 (94.5k★) | **Production-oriented** | Full web/Electron app, Playwright live & mock-LLM suites, Stryker mutation testing (`stryker.config.mjs`). |
| 2 | [OpenHands/software-agent-sdk](https://github.com/OpenHands/software-agent-sdk) | Python | 2026-11-28 (1.4k★) | **Production-oriented SDK** | Modular 4-package v1 SDK (`openhands-sdk`, `openhands-tools`, `openhands-workspace`, `openhands-agent-server`), typed immutable event log, LLM summarizing condensers. |
| 3 | [yoonjae26/AgentBridge](https://github.com/yoonjae26/AgentBridge) | Python 3.12+ | 2026-11-08 (0★) | **Well-structured prototype + benchmark harness** | Strict mypy, SQLite + Alembic migrations, Git worktrees, Docker validation sandbox, `AgentBench` harness; Antigravity adapter is **manual handoff** (`remote_handoff`). |
| 4 | [ishanavasthi/agentgrid](https://github.com/ishanavasthi/agentgrid) | Python | 2026-07-16 (1★) | **Hackathon prototype** | 9 Gemini roles (`roster.py`), parallel worktrees, adversarial Breaker, Playwright screenshot check; ships deterministic `MockBackend` + fixture demos alongside Gemini/Managed Agents. |
| 5 | [issue-orchestrator/issue-orchestrator](https://github.com/issue-orchestrator/issue-orchestrator) | Python | 2026-11-18 (11★) | **High-rigor control-plane prototype** | Extensive `control/` state machines (`blocked_front_queue.py`, `action_liveness.py`, `awaiting_merge_reconciler.py`), typed `contracts/public/`, GitHub + HTCondor lane executors. |
| 6 | [dsifry/metaswarm](https://github.com/dsifry/metaswarm) | Shell / JS / Markdown Skills | 2026-11-27 (441★) | **Production-proven CLI plugin** | 18+ specialist agents, parallel Design Review Gate, TDD + adversarial reviewer, BEADS git-native tracking, `.beads/knowledge/*.jsonl` self-improvement memory. |
| 7 | [ZeekrBaha/agent-fleet-orchestrator](https://github.com/ZeekrBaha/agent-fleet-orchestrator) | Python FastAPI / asyncio / SQLite | 2026-07-02 (0★) | **Well-tested offline MVP** | 371 pytest tests + 11 Playwright tests (offline `MockBackend`), WAL SQLite event-sourced state, YAML fail-closed policy (`rules.py`), `0005_evidence_commit_sha.sql`, `MemoryService`. |
| 8 | [SWE-agent/SWE-agent](https://github.com/SWE-agent/SWE-agent) | Python / Docker (SWE-ReX) | 2026-11-23 (20.9k★) | **Research / benchmark production** | YAML-driven ACI tool bundles, sandboxed persistent shell sessions, `run-batch` parallel issue evaluation, history processors. |

---

## 3. Detailed Architectural Findings (Capabilities A–G)

### A. Engineering Management & Prioritisation
- **Structured Plan Validation (`AgentBridge`)**: `src/agentbridge/core/planner.py` defines deterministic `single`/`standard` templates and a `provider` mode that validates LLM-generated JSON plans against Pydantic `Plan`/`TaskSpec` schemas, falling back safely with a recorded warning if invalid.
- **Unblocked-Task Front-Queuing (`issue-orchestrator`)**: `src/issue_orchestrator/control/blocked_front_queue.py` tracks previously blocked items and promotes them to a ledgered front-queue lane (`prioritize_blocked_front`) as soon as their dependency or approval gate clears, without overwriting operator-set priorities.
- **Work Decomposition with File Hints (`agentgrid`)**: `agentgrid/agents/roster.py` instructs the Planner to split work into 1–3 independent subtasks with explicit `files_hint` and `overlap: true/false` flags so parallel Coders and the Integrator anticipate merge contention.
- **ASTRA Comparison**: ASTRA (`autonomousConductor.ts`) relies on static `priority` + `created_at` and hardcodes `inferBatchAndDeps()` in `plansDiscovery.ts` (`1 milestone = 1 task`). It lacks multi-factor scoring (severity, unblock fan-out, risk, effort) and unblocked-front-queue promotion.

### B. Agent Architecture & Delegation
- **Typed Event Log & Hierarchical Delegation (`OpenHands software-agent-sdk`)**: Replaced pub-sub with a synchronous, append-only typed event log (`MessageEvent`, `ActionEvent`, `ObservationEvent`) and `register_agent` delegation tools (`openhands-sdk/openhands/sdk/agent/`).
- **Antigravity Integration Reality (`AgentBridge`, `agentgrid`)**:
  - `AgentBridge`'s `src/agentbridge/agents/antigravity/adapter.py` explicitly documents: *"No documented, verified headless task API was available... AgentBridge does **not** start remote executions"* — it generates a task packet for manual user launch and `remote import`.
  - `agentgrid` uses Gemini function-calling + Managed Agents (`roster.py`), not Antigravity IDE subagents.
  - **ASTRA's `hostSupervisor.ts`** (`AntigravityConversationTransport`) already surpasses `AgentBridge` by calling `ConversationService/CreateConversation` and `GetConversation` over `ANTIGRAVITY_LS_ADDRESS`, while honestly noting that typed `astra-*` subagents are only available via in-turn `invoke_subagent`.

### C. Autonomous Execution & Supervision
- **Event-Sourced Crash Recovery (`agent-fleet-orchestrator`)**: `fleet/agents/session.py` + ADR-004 write every mutation to an append-only SQLite event log before updating derived agent rows; restart replays the log. `fleet/agents/budget.py` enforces per-agent USD budgets and pauses on cap.
- **Liveness & Stalled-Work Custody (`issue-orchestrator`)**: `control/action_liveness.py`, `action_liveness_escalation.py`, and `blocked_item_custody.py` separate process liveness from forward progress.
- **ASTRA Comparison**: ASTRA Phases 3A–3D already implement `host_dispatch_journal`, `supervisor_heartbeats` with `STALLED` detection, idempotent `/ack`, and `QUARANTINED` preservation of worktrees/locks on uncertain crashes. ASTRA lacks **token/cost budget caps** per task/day and **loop/no-progress detection** across repeated correction cycles.

### D. Engineering Quality & Verification
- **Parallel Pre-Code Design Review Gate (`metaswarm`)**: Before coding starts, PM, Architect, Designer, Security Design, and CTO agents review the plan in parallel (`skills/start/SKILL.md`), capping revision loops at 10 rounds before human escalation.
- **Adversarial Breaker & UI Screenshot Verifier (`agentgrid`)**: Runs an adversarial Breaker agent that writes failing tests against Coder output, plus a Playwright screenshot Verifier (`tools/screenshot.py`) for UI tasks.
- **Commit-SHA Evidence Gate (`agent-fleet-orchestrator`, `AgentBridge`)**: `fleet/migrations/0005_evidence_commit_sha.sql` rejects merge evidence whose `commit_sha` does not match the branch tip. `AgentBridge` runs lint/typecheck/tests inside a network-isolated Docker sandbox (`execution/sandbox.py`).
- **ASTRA Comparison**: ASTRA enforces `assertIndependentReviewer()`, `target_files_sha256` freshness (`teamRunner.ts`), `requires_physical_device`, and `BLOCKED` `P1.03`. ASTRA lacks an automated **adversarial test-breaker pass** and an automated **Playwright visual-verifier pass** wired into `TEST` / `REGRESSION_TEST`.

### E. Repository Safety & Integration
- `AgentBridge`, `agentgrid`, and `agent-fleet-orchestrator` all isolate agents in Git worktrees (`fleet/review/conflict.py`, `agentbridge/workspace/`). `agent-fleet-orchestrator` enforces fail-closed YAML tool manifests (`fleet/policy/rules.py`).
- **ASTRA Strength**: ASTRA's existing safety stack — dirty-worktree overlap blocking across both repo roots (`workspaceManager.ts`), `authorizeProtectedPath()` task-scoped lockfile allowlists, secret redaction, test-weakening detection (`.skip`/`.only`/`xit`), serialized `integratePatch()`, and quarantine-first recovery — is **already stronger** than most studied repos and must be preserved intact.

### F. Knowledge & Continuous Improvement
- **Persistent JSONL Knowledge Base (`metaswarm`)**: `.beads/knowledge/{decisions,gotchas,patterns,api-behaviors}.jsonl` curated by `knowledge-curator-agent.md` and `/self-reflect`, primed before every new task.
- **Typed Memory & Context Compaction (`agent-fleet-orchestrator`, `OpenHands SDK`)**: `fleet/memory/service.py` stores `compaction` and `note` records in SQLite; `OpenHands SDK` runs `llm_summarizing_condenser.py` (`_DEFAULT_COMPACTION_THRESHOLD = 80_000` in `Fleet`) when context grows large.
- **ASTRA Gap**: ASTRA only passes the single most recent failed test/review in `priorAttemptContext` (`agentAdapter.ts:132-151`). Repeated mistakes across milestones or post-compaction sessions are not persisted into a searchable architectural memory.

### G. Dashboard & Engineering Visibility
- **Baseline Comparison (`orchestration/ui/`)**: ASTRA's five-surface Command Center (`Command Center`, `Roadmap & DAG`, `Agent Workspace & Executions`, `Team & Skills Studio`, `Workflow & Governance`) with live SSE, `SUPERVISOR: ACTIVE/STALLED/NONE`, `AWAITING_HOST_DISPATCH` vs `CONFIRMED_RUNNING` vs `QUARANTINED`, and `P1.03` Human Approval Inbox is **more operationally complete** than `agentgrid`'s static HTML or `agent-fleet-orchestrator`'s htmx tail.
- **Remaining UX Gap**: ASTRA's Command Center does not yet surface a **"Recommended Next Action / Priority Rationale"** panel explaining *why* the top task was chosen over the remaining 51 milestones, nor does it show **token/cost burn** or **knowledge-base hits**.

---

## 4. Comparative Capability Matrix

| Capability | Reference Project | Their Implementation Approach | ASTRA Current State | Gap | Recommended Action |
|---|---|---|---|---|---|
| Multi-factor task prioritisation & next-best-work selection | `issue-orchestrator` | Typed availability predicates + `blocked_front_queue.py` + lane priority | Static `priority` + FIFO in `autonomousConductor.ts` | **PARTIALLY IMPLEMENTED** | Add Priority & Dependency Scoring Engine + unblocked front-queue in `autonomousConductor.ts`. |
| Subtask decomposition & file-hint overlap | `AgentBridge`, `agentgrid` | Pydantic `Plan` validation; Planner `files_hint` + `overlap` | 1:1 roadmap row -> task in `plansDiscovery.ts` | **PARTIALLY IMPLEMENTED** | Add bounded milestone-to-subtask planner with `target_files` overlap detection. |
| Git worktree isolation & dirty-repo guard | `AgentBridge`, `agent-fleet-orchestrator` | Branch-per-worker worktrees + dirty check | `workspaceManager.ts` + `checkDirtyOverlap()` | **ALREADY IMPLEMENTED** | Preserve as-is. |
| Pre-apply diff, secret & test-weakening policy | `AgentBridge`, `agent-fleet-orchestrator` | Diff scanner + fail-closed YAML manifest | `teamRunner.ts` `enforceDiffPolicy()` + `authorizeProtectedPath()` | **ALREADY IMPLEMENTED** | Preserve as-is; optionally add AST/entropy check later. |
| Idempotent host dispatch & crash quarantine | `issue-orchestrator`, `agent-fleet-orchestrator` | Append-only event log + custody reader | `agentAdapter.ts` (`dispatchNonce`, `host_dispatch_journal`, `QUARANTINED`) | **IMPLEMENTED BUT NEEDS VALIDATION** | Validate under continuous live Antigravity load. |
| Persistent host supervisor & heartbeat | `issue-orchestrator`, `agent-fleet-orchestrator` | Background job supervisor + SSE | `hostSupervisor.ts` (`ConversationService`) + `supervisor_heartbeats` | **IMPLEMENTED BUT NEEDS VALIDATION** | Add typed-subagent bridge or turn-based supervisor handoff + budget caps. |
| Commit-SHA & file-hash bound QA freshness | `agent-fleet-orchestrator` | `0005_evidence_commit_sha.sql` | `teamRunner.ts` `git_commit_sha` + `target_files_sha256` | **ALREADY IMPLEMENTED** | Preserve as-is. |
| Physical-device verification gate | ASTRA-specific | N/A (not present in studied OSS repos) | `plansDiscovery.ts` + `teamRunner.ts` `PHYSICAL_DEVICE_VERIFICATION` | **ALREADY IMPLEMENTED** | Wire `adb` evidence helper into QA flow. |
| Adversarial testing & visual UI verifier | `agentgrid`, `metaswarm` | Breaker agent + Playwright screenshot verifier | Standard `qa_engineer` + `design_reviewer` | **MISSING** | Add Playwright visual check & adversarial test step for UI/critical tasks. |
| Persistent engineering knowledge & compaction | `metaswarm`, `OpenHands SDK`, `agent-fleet-orchestrator` | `.beads/knowledge/*.jsonl`, `MemoryService`, LLM condenser | Single-attempt `priorAttemptContext` only | **MISSING** | Add SQLite `engineering_knowledge` table + pre-dispatch retrieval. |
| Per-task token/cost budget & loop breaker | `agent-fleet-orchestrator` | `BudgetEnforcer` (`paused_budget`) | `max_retries` cap only | **PARTIALLY IMPLEMENTED** | Add token/cost tracking + no-progress loop detector. |
| Five-surface operations Command Center | `AgentBridge`, `agent-fleet-orchestrator` | React/htmx + SSE | `orchestration/ui/` (5 surfaces, SSE, `SUPERVISOR` badge) | **ALREADY IMPLEMENTED** | Add "Recommended Next" rationale & knowledge/budget cards. |

---

## 5. ASTRA Gaps & Risks (Verified State Across Both Repos)

- **Verified Codebase State**:
  - `/home/shahid/projects/WebSocket-Mobile/orchestration/`: 8 passing test suites (`test_phase1_backend.ts`, `test_reliability.ts`, `test_phase2b_controls.ts`, `test_phase2b_migration.ts`, `test_phase3_migration.ts`, `test_phase3b_core.ts`, `test_phase3c_server.ts`, `test_phase3d_supervisor.ts`), Schema v8 live DB (`52` tasks, `23` historical executions, `P1.03` `BLOCKED` on `ADR-01..08`), and 5-surface UI verified in Playwright Chrome.
  - `/home/shahid/projects/WebSocket`: Backend Node/Express/Socket.IO repository with active uncommitted user changes preserved untouched.
- **Top Risks**:
  1. **Project-Manager Burden**: Without automated priority scoring and unblocked-front-queue promotion, ASTRA cannot intelligently choose among 52 milestones when multiple branches of the DAG are `READY`.
  2. **Monolithic Milestones**: Large milestones (`P2.06`, `P3.06`) touching multiple files risk timeout or correction-cycle exhaustion if not decomposed into smaller verifiable work units.
  3. **Repeated Failure Loops**: Without persistent architectural knowledge, a new specialist conversation after retry or host restart can repeat anti-patterns rejected in earlier milestones.
  4. **Antigravity Session Coupling**: `hostSupervisor.ts` depends on `ANTIGRAVITY_LS_ADDRESS` / `ANTIGRAVITY_CSRF_TOKEN` of the active IDE session and spawns top-level conversations rather than typed `astra-*` subagents.

---

## 6. Recommended Incremental Architecture

Keep **TypeScript + SQLite + ASTRA Plans + Antigravity + existing worktree/diff/approval safety** intact. Add four focused modules incrementally:

1. **Priority & Engineering Manager Engine (`priorityEngine.ts`, called by `autonomousConductor.ts`)**:
   - Computes a deterministic score per `READY` task from: DAG unblock fan-out (how many downstream milestones depend on it), phase criticality (`P1` > `P2` > `P3` > `P4`), risk level, whether it was recently unblocked (`blocked_front_queue` boost), and file-lock/dirty-worktree readiness.
   - Persists the top recommendation and rationale in `orchestrator_decisions` (`ELIGIBILITY_EVALUATED`) and surfaces it in the Command Center.
2. **Engineering Knowledge Store (`knowledgeStore.ts` + SQLite `engineering_knowledge` table)**:
   - Records verified architectural decisions, rejected-review lessons, and codebase gotchas (extracted from `review_findings`, `test_reports`, and `orchestrator_decisions`).
   - Injects top-K relevant knowledge items into `AgentDispatchPacket` alongside `priorAttemptContext`.
3. **Bounded Subtask Decomposition (`plansDiscovery.ts` / `taskEngine.ts`)**:
   - Allows complex milestones (>3 target files or multi-layer mobile+backend scope) to be split into dependent sub-units while keeping parent milestone `VERIFIED`/`COMPLETED` gated on all child units.
4. **Automated Visual & Adversarial Verification Hooks (`teamRunner.ts` / `hostSupervisor.ts`)**:
   - Integrates Playwright DOM/screenshot checks for web/Command Center tasks and `adb` evidence capture for `requires_physical_device = 1` tasks into `REGRESSION_TEST`.

---

## 7. Ranked Implementation Roadmap

### P0 — Necessary Before Dependable Autonomous Development
1. **P0.1 — Engineering Manager Priority Engine & Unblocked Front-Queue**:
   - *Inspiration*: `issue-orchestrator/control/blocked_front_queue.py` + `scheduler.py`.
   - *Changes*: Add `priorityEngine.ts`, expose `GET /api/recommendations/next` in `commandCenterServer.ts`, wire into `stepAvailableSlots()` and Command Center Surface 1.
   - *Dependencies*: Existing Schema v8 + `autonomousConductor.ts`.
   - *Acceptance Criteria*: Given 10+ `READY` tasks across phases, `selectNextEligibleTask()` selects the highest-leverage unblocked task with a persisted score breakdown, and newly unblocked tasks jump ahead of fresh backlog.
2. **P0.2 — Persistent Engineering Knowledge & Anti-Repeat Memory**:
   - *Inspiration*: `dsifry/metaswarm` `.beads/knowledge/*.jsonl` + `agent-fleet-orchestrator` `fleet/memory/service.py`.
   - *Changes*: Schema v9 `engineering_knowledge` table, auto-capture on `CHANGES_REQUESTED` / `CORRECTION_CYCLE` / `MILESTONE_COMPLETED`, injection into `AgentDispatchPacket`.
   - *Dependencies*: `agentAdapter.ts`, `teamRunner.ts`.
   - *Acceptance Criteria*: When a review rejects an approach on task `T1`, a subsequent attempt or related task `T2` receives that lesson in `AgentDispatchPacket.knowledgeContext`.
3. **P0.3 — Real Live Unattended Milestone End-to-End Validation (Non-Blocked Milestone)**:
   - *Changes*: Run `hostSupervisor.ts` against an eligible, non-`P1.03` milestone (or isolated branch) with real `ConversationService` + real `.astra-result-<nonce>.json` handoff.
   - *Acceptance Criteria*: Full `AUDIT -> IMPLEMENT -> TEST -> INDEPENDENT_REVIEW -> INTEGRATE -> REGRESSION_TEST -> COMPLETED` with real `host_conversation_id`s, zero manual per-stage steps, and `P1.03` untouched (`BLOCKED`).

### P1 — Materially Increase Engineering Quality & Autonomy
1. **P1.1 — Bounded Milestone-to-Subtask Decomposition**:
   - *Inspiration*: `AgentBridge` `planner.py` + `agentgrid` `roster.py` (`files_hint`, `overlap`).
   - *Acceptance Criteria*: Multi-file milestones split into 2–3 sub-units with explicit `target_files_json` and parent completion gated on all children.
2. **P1.2 — Adversarial QA & Automated Playwright/ADB Evidence Capture**:
   - *Inspiration*: `agentgrid` Breaker + Playwright verifier.
   - *Acceptance Criteria*: UI tasks attach Playwright screenshot + zero-console-error evidence; device tasks attach `adb` device ID + commit SHA.
3. **P1.3 — Token/Budget Guard & No-Progress Circuit Breaker**:
   - *Inspiration*: `agent-fleet-orchestrator` `fleet/agents/budget.py` + `issue-orchestrator` `action_liveness.py`.
   - *Acceptance Criteria*: Tasks exceeding token/time budget or repeating identical failures pause cleanly with `PAUSED_OR_BLOCKED` rather than burning retries.

### P2 — Advanced Capabilities That Can Wait
1. **P2.1 — Cross-Model Review Routing** (`metaswarm` style: e.g., Gemini/Claude cross-checking).
2. **P2.2 — Containerized / Network-Isolated Validation Sandbox** (`AgentBridge` Docker sandbox / `SWE-ReX`).
3. **P2.3 — Automated PR Shepherd & CI Babysitting** (`metaswarm` `pr-shepherd-agent.md`).

---

## 8. Measurable Acceptance Criteria (Overall)
- **Zero PM Intervention**: Given a clean eligible milestone, ASTRA selects it, decomposes if needed, dispatches via `hostSupervisor.ts`, runs QA + independent review, integrates safely, and reaches `VERIFIED`/`COMPLETED` without manual stage stepping.
- **Safety Invariants**: `P1.03` (`ADR-01..08`) stays `BLOCKED`; dirty user files in both repos are never overwritten; uncertain crashes quarantine rather than delete worktrees/locks.

---

## 9. Source Links & Relevant Code Locations

- **ASTRA**: `orchestration/autonomousConductor.ts`, `orchestration/agentAdapter.ts`, `orchestration/hostSupervisor.ts`, `orchestration/teamRunner.ts`, `orchestration/workspaceManager.ts`, `orchestration/plansDiscovery.ts`, `orchestration/commandCenterServer.ts`, `orchestration/db.ts`, `orchestration/ui/`.
- **OpenHands / SDK**: `https://github.com/OpenHands/OpenHands`, `https://github.com/OpenHands/software-agent-sdk` (`openhands-sdk/openhands/sdk/agent/`, `context/condenser/`).
- **AgentBridge**: `https://github.com/yoonjae26/AgentBridge` (`src/agentbridge/agents/antigravity/adapter.py`, `core/planner.py`, `execution/sandbox.py`).
- **AgentGrid**: `https://github.com/ishanavasthi/agentgrid` (`agentgrid/agents/roster.py`, `pipeline/orchestrator.py`, `tools/screenshot.py`).
- **Issue-Orchestrator**: `https://github.com/issue-orchestrator/issue-orchestrator` (`src/issue_orchestrator/control/blocked_front_queue.py`, `action_liveness.py`, `contracts/public/`).
- **MetaSwarm**: `https://github.com/dsifry/metaswarm` (`skills/start/SKILL.md`, `.beads/knowledge/README.md`, `agents/`).
- **Agent Fleet Orchestrator**: `https://github.com/ZeekrBaha/agent-fleet-orchestrator` (`fleet/agents/session.py`, `fleet/memory/service.py`, `fleet/policy/rules.py`, `fleet/migrations/0005_evidence_commit_sha.sql`).
- **SWE-agent**: `https://github.com/SWE-agent/SWE-agent` (`sweagent/`, `config/`, `tools/`).

---

## 10. Verified Facts vs. Assumptions

- **Verified Facts**: All repository structures, file paths, Antigravity manual-handoff notes in `AgentBridge`, `MockBackend` usage in `agentgrid` and `agent-fleet-orchestrator`, `0005_evidence_commit_sha.sql`, `blocked_front_queue.py`, `metaswarm` `.beads/knowledge/`, and ASTRA's Phase 1–3D files/test results were directly observed in source files and command outputs.
- **Assumptions / Inferences**: `P0.1`–`P0.3` effort estimates and expected reduction in manual PM intervention are engineering projections based on the observed codebase and have not yet been benchmarked on live multi-milestone runs.

