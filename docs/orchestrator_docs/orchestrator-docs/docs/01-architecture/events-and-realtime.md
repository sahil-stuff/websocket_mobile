# Events and Realtime

Every state change emits an event. The dashboard consumes events; it does not poll private tables.

## Transport
Redis Stream `events` (persisted) -> API fan-out -> SSE at `/api/v1/stream`. Clients resume with `Last-Event-ID`.

## Envelope
```json
{
  "id": "1732530000000-0",
  "ts": "2026-11-25T10:00:00Z",
  "type": "issue.status_changed",
  "project_id": "...", "run_id": "...", "issue_id": "...",
  "task_id": null, "attempt_id": null,
  "payload": {"from": "QUEUED", "to": "IN_PROGRESS", "actor": "orchestrator"}
}
```

## Event types
| Group | Types |
|-------|-------|
| run | `run.started`, `run.paused`, `run.completed`, `run.budget_exceeded` |
| scan | `scan.started`, `scan.detector_finished`, `scan.completed` |
| issue | `issue.created`, `issue.status_changed`, `issue.evidence_added`, `issue.regressed` |
| task | `task.planned`, `task.assigned`, `task.completed`, `task.needs_human` |
| attempt | `attempt.started`, `attempt.log` (high volume), `attempt.diff_ready`, `attempt.finished` |
| gate | `gate.started`, `gate.finished` |
| delivery | `pr.opened`, `approval.requested`, `approval.decided`, `deploy.started`, `deploy.finished`, `deploy.rolled_back`, `health.failed` |
| platform | `provider.cooling`, `provider.recovered`, `budget.warning` |

## Rules
- `attempt.log` is sampled for SSE (batched every 250 ms) but stored in full in `attempt_events`.
- Subscriptions filter by `project_id`, `run_id`, `issue_id` query params.
- Events are append-only and are the audit-friendly source for the Timeline views.
