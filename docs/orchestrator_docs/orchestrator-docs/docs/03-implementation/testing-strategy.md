# Testing Strategy

## Layers
| Layer | What | Tools |
|-------|------|-------|
| Unit | lifecycle transitions, fingerprinting, diff policy, router fallback, token buckets | pytest |
| Contract | WorkerAdapter, Detector, DeployAdapter interfaces against fakes | pytest |
| Integration | scan -> issue pipeline against fixture repos; gate runner; sandbox manager with real Docker | pytest + docker |
| E2E | Full loop on fixture repos using `FakeAdapter` and a fake provider | pytest |
| Frontend | Components and key flows | vitest, Playwright |

## Fixture repos (`tests/fixtures/repos/`)
Small repos with known planted problems: failing test, lint errors, a SQL injection, a vulnerable dependency, a leaked fake secret, a flaky test, a project where a fix introduces a regression.

## Must-have tests
- Illegal lifecycle transitions are rejected.
- Issue cannot leave `DETECTED` without evidence.
- Diff policy rejects test deletion and protected-path edits.
- Router falls back on 429, timeout, and malformed tool call; circuit breaker opens and closes.
- Loop stops at attempt cap, token budget, and re-open limit.
- Rollback triggers on failed health check.
- Sandbox has no provider keys in env and no egress outside the allowlist.

## Evaluation harness (separate from unit tests)
Nightly run of the orchestrator on a benchmark set of fixture issues per persona and model. Records success rate, attempts, tokens. Feeds the router's per-persona model preference and the success-rate dashboard.
