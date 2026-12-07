# Roadmap and Milestones

Rule: finish a milestone's exit criteria before starting the next. Features listed under later milestones are out of scope until then.

## M0 — Foundations
- Repo skeleton, docker-compose (postgres, redis, api), alembic, auth stub, events module.
- `core/lifecycle.py` with full state machine and tests.
- **Exit:** can create a project, create an issue, transition it, see events on `/stream`.

## M1 — Scan to evidence
- Sandbox manager, checkout, indexer.
- Detectors: pytest, ruff, semgrep, pip-audit. Normalize, fingerprint, dedupe, evidence records.
- Dashboard: Projects, Issues table, Issue detail (Evidence tab).
- **Exit:** register a real repo, run scan, see issues with reproducible evidence.

## M2 — Single-agent fix loop
- LLM router with one provider (NIM or Gemini) and fallback skeleton.
- Planner, dispatcher, worktrees, OpenHandsAdapter, gate runner (repro_cleared, tests, lint, diff_policy).
- PR creation. Human merges.
- Dashboard: Attempts tab, diff viewer, Live Agent View, PR page.
- **Exit:** at least 50% of lint and simple failing-test issues on a fixture repo get a gate-green PR.

## M3 — Retry loop and stop conditions
- Retry feedback, attempt caps, budgets, `NEEDS_HUMAN`, rescan after merge, regression detection.
- Run detail page, budget gauges.
- **Exit:** full loop terminates cleanly on fixtures with no manual steps except merge.

## M4 — Multi-provider router
- All four providers, token buckets, circuit breaker, cooldown handling, usage tracking.
- Providers and Usage page, policy editor.
- **Exit:** killing one provider mid-run does not stop the run.

## M5 — Delivery
- Approvals inbox, deploy adapters (start with `github_actions`), staging deploy, health checks, rollback.
- Autonomy levels 2, production approval flow, auto-approve classes.
- **Exit:** a fix flows PR -> staging -> approval -> prod -> monitoring -> RESOLVED, and a forced failure rolls back.

## M6 — Personas and more detectors
- Security persona with bandit, gitleaks, trivy; QA persona (coverage gaps); UI persona (eslint, tsc, a11y).
- JS/TS support.
- **Exit:** each persona has fixture-repo success cases.

## M7 — Docs, reports, polish
- Report generator, changelog, audit log page, notifications, schedules and webhooks, kill switch UI, analytics.
- **Exit:** every resolved issue has a generated write-up; dashboard feature list in `pages-and-features.md` is complete.

## Not in this roadmap
GitLab, multi-tenant billing, feature development from vague specs, fine-tuning models.

## Risks to watch
| Risk | Mitigation |
|------|------------|
| Free provider limits throttle the loop | Local Ollama fallback; budgets; smaller tasks |
| Weak models produce bad diffs | Strict gates; escalate model on attempt 3; `NEEDS_HUMAN` |
| Scope creep into "build features" | Only evidence-backed issues become tasks |
| Sandbox escape or secret leak | `security-and-safety.md` rules enforced from M2 |
