# Repository Layout (code project)

```
orchestrator/
├── pyproject.toml
├── docker-compose.yml
├── .env.example
├── alembic/                         # DB migrations
├── orchestrator/
│   ├── api/
│   │   ├── main.py                  # FastAPI app
│   │   ├── deps.py                  # auth, db session
│   │   ├── routers/                 # projects, runs, issues, attempts, prs,
│   │   │                            # approvals, deployments, providers,
│   │   │                            # reports, audit, system, stream
│   │   └── schemas/                 # pydantic models
│   ├── core/
│   │   ├── lifecycle.py             # ONLY place that mutates status
│   │   ├── events.py                # emit/consume (Redis Streams)
│   │   ├── budgets.py               # token and time limits
│   │   ├── autonomy.py              # autonomy levels, auto-approve classes
│   │   └── audit.py
│   ├── db/
│   │   ├── models.py                # SQLAlchemy
│   │   └── session.py
│   ├── scan/
│   │   ├── pipeline.py              # checkout, index, detect, normalize
│   │   ├── indexer.py               # tree-sitter repo map
│   │   ├── fingerprint.py
│   │   ├── triage.py
│   │   └── detectors/               # base.py, pytest.py, ruff.py, mypy.py,
│   │                                # semgrep.py, bandit.py, pip_audit.py,
│   │                                # gitleaks.py, eslint.py, tsc.py, ...
│   ├── planner/
│   │   ├── planner.py               # issue -> task + acceptance checks
│   │   └── classifier.py            # risk class, auto-approve eligibility
│   ├── dispatch/
│   │   ├── dispatcher.py            # slots, path-conflict serialization
│   │   └── scheduler.py             # cron scans, webhooks
│   ├── agents/
│   │   ├── base.py                  # WorkerAdapter protocol
│   │   ├── openhands_adapter.py
│   │   ├── aider_adapter.py
│   │   ├── fake_adapter.py          # tests
│   │   └── personas/                # dev.md, security.md, qa.md, ui.md, architect.md
│   ├── sandbox/
│   │   ├── manager.py               # Docker lifecycle, limits, egress rules
│   │   └── worktree.py              # git worktree ops
│   ├── router/
│   │   ├── router.py                # policy, fallback, circuit breaker
│   │   ├── limits.py                # token buckets
│   │   └── providers/               # nim.py, gemini.py, openrouter.py, ollama.py
│   ├── gates/
│   │   ├── runner.py
│   │   └── gates/                   # repro_cleared, tests, lint, types,
│   │                                # sast_delta, deps_delta, secrets,
│   │                                # build, diff_policy, reviewer
│   ├── delivery/
│   │   ├── github.py                # PRs, merges, webhooks
│   │   ├── deploy/                  # github_actions.py, ssh_script.py,
│   │   │                            # docker_compose.py, webhook.py
│   │   └── health.py
│   ├── reports/
│   │   └── generator.py             # issue, run, changelog reports
│   └── workers/
│       ├── orchestrator_worker.py   # Arq: run controller
│       ├── scan_worker.py
│       ├── agent_worker.py
│       ├── gate_worker.py
│       └── deploy_worker.py
├── web/                             # React app (see frontend-architecture.md)
├── sandbox-images/                  # Dockerfiles for python, node
└── tests/                           # unit, integration, e2e, fixtures/repos/
```
