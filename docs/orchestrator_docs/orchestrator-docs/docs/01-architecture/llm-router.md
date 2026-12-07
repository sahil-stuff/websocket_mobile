# LLM Router

Single entry point for every model call: planner, triage, workers, reviewer.

## Providers (initial)
| Kind | Notes |
|------|-------|
| NVIDIA NIM (Nemotron) | OpenAI-compatible endpoint; verify current free-tier limits |
| Gemini free tier | Tight RPM/TPM; good for triage and review |
| OpenRouter free models | Varies by model; availability changes |
| Ollama (local) | No quota; slower; capped by hardware |

Antigravity is an IDE, not a provider API. Do not design around it unless an API is confirmed.

## Policy table (config)
```yaml
roles:
  planner:   [nim/nemotron-large, gemini/pro-free, openrouter/best-free]
  triage:    [gemini/flash-free, ollama/qwen-coder]
  worker:    [nim/nemotron-large, openrouter/coder-free, ollama/qwen-coder]
  reviewer:  [gemini/pro-free, nim/nemotron-large]
  security:  [nim/nemotron-large, gemini/pro-free]
fallback: next-in-list on 429, 5xx, timeout, or malformed tool call
escalate_on_attempt: {3: strongest-available}
```

## Behaviour
- Per-provider token bucket (RPM and TPM) with a shared Redis counter.
- On 429: back off with jitter, mark provider `cooling` for its reset window, go to next.
- Circuit breaker: 5 failures in 60s opens the circuit for 5 min.
- Tool-call validation: if a response is malformed, retry once on the same model, then fall back.
- Every call writes `provider_usage` (tokens, latency, status, attempt_id).
- Per-run and per-project token budgets enforced here; exceeding returns `BudgetExceeded`.
- Workers get a scoped virtual key so provider secrets never enter sandboxes.

## Interface
```python
router.complete(role="worker", messages=[...], tools=[...], attempt_id=...)
router.health() -> list[ProviderHealth]   # powers the dashboard Providers page
```

## Honest caveat
Free tiers change often and have no SLA. The router must treat every provider as unreliable by default.
