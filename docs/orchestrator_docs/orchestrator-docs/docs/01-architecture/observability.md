# Observability

## Logs
Structured JSON with `run_id`, `issue_id`, `task_id`, `attempt_id` on every line. Worker transcripts stored as `attempt_events` and mirrored to object storage.

## Metrics (Prometheus)
| Metric | Why |
|--------|-----|
| `orc_issues_by_status` | Pipeline health |
| `orc_attempt_duration_seconds` | Throughput |
| `orc_attempt_success_ratio{persona,model}` | Which model works for which task |
| `orc_gate_failures_total{gate}` | Where fixes fail |
| `orc_provider_requests_total{provider,status}` | Provider reliability |
| `orc_provider_cooldown_seconds` | Free-tier pressure |
| `orc_tokens_total{provider,model,role}` | Cost and quota |
| `orc_queue_depth` | Backlog |
| `orc_sandbox_slots_in_use` | Capacity |
| `orc_rollbacks_total` | Fix quality |

## Tracing
OpenTelemetry spans: run -> scan/detector, task -> attempt -> router call -> gate. Trace id surfaced in the dashboard issue detail.

## Alerts
Provider all-down, run paused by budget, rollback fired, queue depth above threshold for 15 min, attempt success ratio below 30% over 24h.

## Dashboard-facing analytics
Success rate by persona and model, tokens per fixed issue, mean time to fix, rollback rate, regressions per week.
