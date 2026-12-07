# System Architecture

```mermaid
flowchart TD
  UI[Dashboard SPA] -->|REST + SSE| API[API service]
  API --> PG[(PostgreSQL)]
  API --> RD[(Redis: queue + streams)]
  RD --> ORCH[Orchestrator workers]
  ORCH --> SCAN[Scan service]
  ORCH --> PLAN[Planner]
  ORCH --> DISP[Dispatcher]
  DISP --> SBX[Sandbox manager]
  SBX --> W1[Worker container: attempt A]
  SBX --> W2[Worker container: attempt B]
  W1 & W2 --> RTR[LLM router]
  PLAN --> RTR
  RTR --> P1[NVIDIA NIM]
  RTR --> P2[Gemini free]
  RTR --> P3[OpenRouter free]
  RTR --> P4[Ollama local]
  ORCH --> GATE[Gate runner]
  ORCH --> GIT[Git host adapter: GitHub]
  ORCH --> DEP[Deploy adapter]
  ORCH -->|events| RD
```

## Services

| Service | Responsibility | Scales by |
|---------|----------------|-----------|
| `api` | REST, SSE, auth, approvals | replicas |
| `orchestrator` | Run controller, lifecycle transitions, scheduling | single leader + workers |
| `scan-worker` | Run detectors in sandbox, normalize findings | replicas |
| `agent-worker` | Execute attempts through WorkerAdapter | replicas, bounded by sandbox slots |
| `gate-worker` | Run verification gates on attempt output | replicas |
| `deploy-worker` | Merge, deploy, smoke test, rollback | replicas |
| `web` | Static SPA | CDN |

## Main loop (per run)

1. `Run` created (manual, webhook, or schedule).
2. Scan -> findings -> issues (dedupe, triage, evidence stored).
3. Planner turns issues into tasks with machine-checkable acceptance checks.
4. Dispatcher assigns tasks to workers within concurrency and budget limits.
5. Attempt executes; gates run; pass -> PR; fail -> error log fed back, retry up to cap.
6. Approval (if required) -> merge -> staging deploy -> smoke -> prod gate.
7. Rescan commit; new or regressed issues create the next cycle. Stop conditions in `issue-lifecycle.md`.

## Boundaries
- Only `core/lifecycle.py` changes issue or task status.
- Only the router talks to LLM providers.
- Only the sandbox manager touches Docker.
- Only adapters talk to GitHub or deploy targets.
