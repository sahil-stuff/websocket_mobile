# Pages and Features

## 1. Overview
- Cards: open issues by severity, in-progress attempts, awaiting approval, last deploy, system health.
- Charts: issues found vs resolved (30d), success rate by persona, tokens used.
- Feed: latest events across projects.

## 2. Projects
- List with status, last scan, open issue count, autonomy level.
- Add project wizard: repo URL, credentials (GitHub App install), detect languages, pick detectors, set autonomy, environments, deploy adapter, protected paths, auto-approve classes.

## 3. Project Summary
- Health score, trend, last run result, quick actions: Run scan, Run full loop, Pause project.
- Top risks (high severity open issues), cost and token usage this week.

## 4. Issues (board and table)
- Board columns map to lifecycle groups: Detected, Planned, In progress, Verifying, PR / Approval, Deploying, Resolved, Needs human.
- Card shows: title, severity, category, confidence, assigned agent and model, attempt n/N, detector badge.
- Table: sort and filter by severity, category, tool, status, persona, model, file, age. Bulk actions: re-queue, mark won't fix, set priority.
- Saved views.

## 5. Issue detail (see `issue-detail-evidence-trail.md`)
- Evidence trail, plan, attempts, diffs, gates, PR, deployments, generated documentation, full timeline, actions.

## 6. Runs
- List and detail: trigger, base commit, stages with durations, issue counts per stage, budget gauge, stop reason.
- Actions: pause, resume, cancel, rerun failed stage.

## 7. Live Agent View (see `live-agent-view.md`)
- Real-time grid of active attempts; which agent works on which issue.

## 8. Pull requests
- Table linking issue, branch, gates summary, reviewer score, approval state, merge button (approver role).
- Inline diff viewer with gate results sidebar.

## 9. Deployments
- Per environment timeline: commit, status, health checks, rollback links.
- Approve production deploy; view watch-window health graph.

## 10. Reports and docs
- Auto-generated: per-issue write-up, per-run summary, weekly changelog, security summary. Markdown render, export to `.md` or PDF, optional commit to `docs/orchestrator/` via PR.

## 11. Approvals inbox
- Pending items with diff, gate summary, risk class, evidence link. Approve, reject with note, request retry.

## 12. Providers and Usage
- Provider cards: status (healthy, cooling, down), RPM/TPM usage vs limit, error rate, latency, enabled models.
- Policy editor: role -> ordered model list. Test-call button.
- Usage charts: tokens by provider, model, persona; budget gauges.

## 13. Project Settings
- Detectors on/off and configs, autonomy level, retry caps, budgets, protected paths, auto-approve classes, environments, webhooks, schedules (cron scan), notification channels.

## 14. Audit log
- Filterable list of every transition and human action, exportable.

## 15. System
- Pause/resume all, queue depths, sandbox slots, service health, version, config dump (redacted).

## Cross-cutting features
- Global search; keyboard shortcuts; dark mode; copy-as-curl for API; deep links to every entity; empty and error states; toasts for events on watched issues; watch/unwatch issue.
