# AGENTS.md — rules for coding assistants building this project

1. Read the doc for the milestone before writing code (see `docs/03-implementation/roadmap-and-milestones.md`).
2. Build only the current milestone. Do not pull features forward from later milestones.
3. The issue state machine in `docs/01-architecture/issue-lifecycle.md` is the source of truth. Transitions are enforced in one place (`core/lifecycle.py`); no other code mutates `issues.status`.
4. Every issue is created with an `evidence` record. No evidence, no issue.
5. LLMs never decide pass/fail. Gates in `verification-gates.md` decide.
6. All LLM calls go through the router. No direct provider SDK calls elsewhere.
7. All repo mutations happen inside a sandbox on a worktree branch. Never on the default branch.
8. Every state change emits an event (`events-and-realtime.md`). The dashboard reads events, not private tables.
9. Provide full file contents with explicit paths when proposing code.
10. Add or update tests with each change (`testing-strategy.md`).
