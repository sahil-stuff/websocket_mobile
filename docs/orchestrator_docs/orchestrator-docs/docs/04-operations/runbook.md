# Runbook

| Symptom | Likely cause | Action |
|---------|--------------|--------|
| Run paused: budget exceeded | Token budget hit | Review usage; raise budget or resume with a smaller scope |
| All attempts failing at the same gate | Bad detector config, broken base branch, or weak model | Check `gate_results` pattern; run the gate manually in sandbox; switch model for persona |
| Providers all cooling | Free-tier quotas exhausted | Wait for reset; enable Ollama fallback; reduce parallelism |
| Issues stuck in QUEUED | No sandbox slots, path conflicts, or paused system | Check capacity bar and queue strip reasons |
| SSE stream drops | Proxy buffering or timeouts | Disable buffering, raise idle timeout, confirm `Last-Event-ID` resume |
| Same fingerprint keeps reopening | Fix is superficial | After 2 reopens it moves to NEEDS_HUMAN; review attempts |
| Rollback fired | Health check failed after deploy | Open deployment detail; see health evidence; issue is `REGRESSED` |
| Suspected sandbox misbehaviour | Prompt injection or tool abuse | Hit kill switch, inspect transcript and network logs, rotate router keys |

## Kill switch
`POST /api/v1/system/pause` or the dashboard System page. Cancels active attempts and stops dispatch. Does not roll back deployments.

## Routine checks (weekly)
Success rate by persona and model, rollback count, provider error rates, disk usage of artifacts, expired credentials.
