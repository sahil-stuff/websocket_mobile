# Orchestrator — Autonomous Repo Improvement Platform

Give it a git repository. It scans, finds issues with evidence, plans fixes, runs worker agents in sandboxes, verifies with real gates, opens PRs, deploys through environments, and rescans. A dashboard shows every step, every agent, and the evidence behind every issue.

## Read in this order

| # | Doc | Purpose |
|---|-----|---------|
| 1 | [vision-and-scope](docs/00-overview/vision-and-scope.md) | What it is, what it is not, success metrics |
| 2 | [glossary](docs/00-overview/glossary.md) | Shared vocabulary |
| 3 | [adr-log](docs/00-overview/adr-log.md) | Stack decisions and why |
| 4 | [system-architecture](docs/01-architecture/system-architecture.md) | Components and data flow |
| 5 | [data-model](docs/01-architecture/data-model.md) | Tables and relations |
| 6 | [issue-lifecycle](docs/01-architecture/issue-lifecycle.md) | The state machine everything hangs off |
| 7 | [scan-pipeline](docs/01-architecture/scan-pipeline.md) | How issues are detected |
| 8 | [agent-runtime](docs/01-architecture/agent-runtime.md) | Sandboxes, worktrees, workers |
| 9 | [llm-router](docs/01-architecture/llm-router.md) | Multi-provider, free-tier handling |
| 10 | [verification-gates](docs/01-architecture/verification-gates.md) | What counts as "fixed" |
| 11 | [deployment-pipeline](docs/01-architecture/deployment-pipeline.md) | Staging, prod, rollback |
| 12 | [events-and-realtime](docs/01-architecture/events-and-realtime.md) | Event bus and SSE |
| 13 | [security-and-safety](docs/01-architecture/security-and-safety.md) | Guardrails |
| 14 | [observability](docs/01-architecture/observability.md) | Logs, metrics, cost |
| 15 | [dashboard docs](docs/02-dashboard/) | IA, pages, evidence trail, live view, API |
| 16 | [implementation docs](docs/03-implementation/) | Repo layout, config, roadmap, tests, prompts |
| 17 | [operations docs](docs/04-operations/) | Running the orchestrator itself |

## Tree

```
orchestrator-docs/
├── README.md
├── AGENTS.md                      # rules for coding assistants building this
└── docs/
    ├── 00-overview/       vision-and-scope, glossary, adr-log
    ├── 01-architecture/   system-architecture, data-model, issue-lifecycle,
    │                      scan-pipeline, agent-runtime, llm-router,
    │                      verification-gates, deployment-pipeline,
    │                      events-and-realtime, security-and-safety, observability
    ├── 02-dashboard/      information-architecture, pages-and-features,
    │                      issue-detail-evidence-trail, live-agent-view,
    │                      api-spec, frontend-architecture
    ├── 03-implementation/ repo-layout, configuration, roadmap-and-milestones,
    │                      testing-strategy, prompts-and-personas
    └── 04-operations/     deploying-the-orchestrator, runbook
```

## Core principle

Machines detect, fix, and verify. Humans approve what ships. Every issue must carry the evidence that created it, and every fix must pass a machine-checkable gate.
