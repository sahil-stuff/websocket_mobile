# Agent Runtime

## Personas, not separate services
Roles are task types with a prompt persona, tool allowlist, and acceptance check template.

| Persona | Typical tasks | Evidence source |
|---------|---------------|-----------------|
| `dev` | Failing tests, bugs, lint, type errors | pytest, ruff, mypy |
| `security` | SAST findings, vulnerable deps, secrets | semgrep, bandit, pip-audit, gitleaks |
| `qa` | Coverage gaps, missing tests, flaky tests | coverage, test history |
| `ui` | Frontend lint, a11y, build errors | eslint, tsc, axe |
| `architect` | Planning, decomposition, review of large diffs | Planner and reviewer calls (no code edits) |

## WorkerAdapter interface
```python
class WorkerAdapter(Protocol):
    name: str
    def run(self, task: Task, ctx: AttemptContext) -> AttemptResult: ...
    def cancel(self, attempt_id: str) -> None: ...
```
`AttemptContext`: worktree path, persona prompt, repo summary slice, acceptance checks, prior failure log, router endpoint, limits.
`AttemptResult`: status, diff, commit sha, transcript ref, token usage.

Adapters: `OpenHandsAdapter` (default), `AiderAdapter`. A `FakeAdapter` ships for tests.

## Attempt execution
1. Create branch `orc/<issue-short-id>/a<N>` and a git worktree.
2. Start container from the project's sandbox image; mount only the worktree.
3. Inject env: router base URL and a short-lived key. No provider keys inside.
4. Run adapter with timeout and token cap.
5. Stream transcript lines as `attempt_events`.
6. On exit: collect diff, commit, push branch (via orchestrator, not from inside the sandbox).
7. Hand off to gate runner.

## Retry feedback
On gate failure the next attempt receives: previous diff summary, failing gate output (truncated to the relevant section), and a rule that the same approach must not be repeated unchanged. Attempt 3 may switch to a stronger model via router policy.

## Concurrency
- Global sandbox slots (default 4).
- One active task per file-set: dispatcher checks path overlap with in-flight attempts to avoid merge conflicts; overlapping tasks are serialized.
- Per-project max parallel attempts.

## Context handling
Workers receive a repo map plus only the files in the task scope. Large files are windowed. Never the whole repo.
