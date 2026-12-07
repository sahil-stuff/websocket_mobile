# Cline / NVIDIA Nemotron Delegation Rule

## 1. Agent Responsibilities
- **Antigravity** is the lead coordinator: owns planning, task scoping, cross-repo integration, final test execution, and user reporting.
- **Cline / Nemotron** (`-P openai -m nvidia/nemotron-3-ultra-550b-a55b` via `https://integrate.api.nvidia.com/v1`) is a development-time specialist for bounded implementation, debugging, and code review. Never add Nemotron as an ASTRA runtime dependency.
- **Antigravity native agents** handle independent research, test engineering, and independent QA evaluation.

## 2. Delegation Requirements
Every delegated task must specify:
1. Target repository and exact allowed files (exclusive ownership).
2. Read-only reference files.
3. Clear acceptance criteria.
4. Exact verification/test commands to execute.
5. Forbidden paths and operations (`orchestration/`, `astra_plans/`, unrelated features, Git mutations).
6. Required structured completion report: files changed, decisions made, tests executed with exact results, and remaining risks.

## 3. Parallel Execution
- Parallelize independent tasks across separate repositories or non-overlapping files.
- Never allow two agents to edit the same file concurrently.
- Use isolated `git worktree`s (e.g., `cline --worktree` or Antigravity `Workspace: "share"`) for simultaneous work in the same repository.
- Antigravity must review and integrate all delegated changes.

## 4. Security & Git Protection
- Never print, log, copy into prompts/files, or commit API keys, tokens, or `~/.cline/data/secrets.json`.
- Never automatically stage, commit, push, or deploy.
- Never run `git reset`, `clean`, `stash`, `rebase`, or overwrite existing dirty/untracked user work.
- Never modify ASTRA Orchestrator (`orchestration/`).

## 5. Verification
- Independently inspect every delegated diff and run relevant tests/`tsc`/build checks before accepting work.
- Never mark work complete based solely on an agent's self-reported success.
- Report unverified live-backend or physical-device behavior separately and honestly.

