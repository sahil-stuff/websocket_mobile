# Glossary

| Term | Meaning |
|------|---------|
| Project | A registered git repository plus its settings |
| Scan | One full detection pass over a commit |
| Finding | Raw detector output (one tool result row) |
| Issue | De-duplicated, triaged problem derived from one or more findings |
| Evidence | Stored proof of how an issue was found: tool, rule, raw output, location, commit |
| Task | A unit of work to resolve one issue; has attempts |
| Attempt | One worker run on a task (own branch, own sandbox) |
| Worker | The coding agent runtime that edits code (OpenHands or Aider adapter) |
| Persona | A prompt profile attached to a task type (security, ui, qa, dev, architect) |
| Gate | A machine-checkable condition that must pass (tests, scanners, lint) |
| Run | One orchestrated pass: scan plus all resulting tasks |
| Environment | Deploy target: `staging`, `production` |
| Approval | A recorded human decision for a gated transition |
| Provider | An LLM backend behind the router |
| Router | Component choosing provider and model per call |
