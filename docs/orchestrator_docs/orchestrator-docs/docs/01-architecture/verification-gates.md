# Verification Gates

An attempt is "fixed" only if every required gate passes. LLMs never decide pass or fail.

## Gate list
| Gate | Command (examples) | Required |
|------|--------------------|----------|
| `repro_cleared` | Issue's `reproduce` command no longer reports the fingerprint | always |
| `tests` | Full test suite, or impacted subset plus nightly full | always |
| `lint` | ruff / eslint on changed files | always |
| `types` | mypy / tsc | if project has types |
| `sast_delta` | semgrep/bandit: no new findings versus base | always |
| `deps_delta` | audit: no new vulnerable deps | always |
| `secrets` | gitleaks on diff | always |
| `build` | project build command | if configured |
| `diff_policy` | size limit, no edits to protected paths, no test deletion | always |
| `reviewer` | LLM review of diff; advisory score, can block only on `severity: high` flags | advisory |

## Diff policy (blocks common agent cheating)
- Cannot delete or skip tests (`xfail`, `skip`, assertion removal detected).
- Cannot edit CI config, lockfiles (unless dependency task), or `.orchestrator/protected` paths.
- Max changed lines per attempt (default 300); larger needs planner split.

## Results
`gate_results` rows per attempt with output URI and duration. The dashboard shows each gate as pass/fail/skipped with expandable output.

## Regression guard
After merge, rescan at the merge commit. If the original fingerprint reappears or new findings of equal or higher severity appear in touched files, mark `REGRESSED` and link both issues.
