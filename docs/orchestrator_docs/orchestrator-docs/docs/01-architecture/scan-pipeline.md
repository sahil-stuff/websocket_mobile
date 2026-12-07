# Scan Pipeline (how issues are identified)

## Stages
1. **Checkout** commit into a read-only sandbox.
2. **Index** (deterministic, no LLM): file tree, language detection, symbol map (tree-sitter), dependency graph, repo summary.
3. **Detect**: run detectors in parallel, capture raw output.
4. **Normalize**: map each tool result to a `finding`.
5. **Dedupe and group**: compute `fingerprint`; merge findings into issues.
6. **Triage** (LLM allowed): severity, category, plain-language summary, suspected root cause. Never changes evidence.
7. **Optional LLM review**: targeted file review for hotspots; results flagged `confidence: low`.

## Detector registry
| Category | Python | JS/TS |
|----------|--------|-------|
| Tests | pytest | vitest / jest |
| Lint | ruff | eslint |
| Types | mypy | tsc |
| SAST | semgrep, bandit | semgrep |
| Dependencies | pip-audit | npm audit |
| Secrets | gitleaks | gitleaks |
| Container / IaC | trivy | trivy |
| Coverage gaps | coverage.py | c8 |

Each detector is a plugin: `detect(workdir) -> list[RawFinding]` plus command, version, and exit code recorded.

## Evidence record (per issue)
```json
{
  "kind": "tool_finding",
  "tool": "semgrep",
  "tool_version": "x.y.z",
  "command": "semgrep --config p/python --json",
  "rule_id": "python.flask.security.injection...",
  "location": {"file": "app/routes.py", "line_start": 42, "line_end": 47},
  "commit_sha": "abc123",
  "raw_output_ref": "s3://.../scan_9f/semgrep.json#result[12]",
  "reproduce": "semgrep --config p/python app/routes.py"
}
```
`reproduce` is mandatory: the dashboard shows it, and the gate reuses it to confirm the fix.

## Fingerprint
`sha256(tool | rule_id | normalized_path | hash(code_snippet_normalized))`. Line numbers excluded so unrelated edits do not create duplicates.

## Failure handling
- Detector crash or timeout: scan continues; detector marked `errored` on the scan record; dashboard shows it.
- Flaky tests: re-run failing tests 2x; mark `flaky` and do not auto-fix.
