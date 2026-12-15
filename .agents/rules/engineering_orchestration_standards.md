# Engineering, Orchestration & Handoff Standards

## 1. Challenge Logic & Implementations
- Never accept existing code, plans, or quick fixes at face value.
- Before writing or approving changes, explicitly challenge:
  - Race conditions and concurrency (e.g., concurrent 401 refreshes, logout mid-flight, socket reconnects during active calls).
  - Failure modes, offline/timeout behavior, and fallback paths.
  - Security boundaries (authz checks, token/secret isolation, server-enforced privacy).
  - Cross-repo contract drift between Backend (`W`), Mobile (`M`), and 3D (`W3`).

## 2. Best Programming Practices
- Enforce strict TypeScript (`npx tsc --noEmit` must pass with 0 errors).
- Maintain clean separation of concerns and explicit dependency injection—never use circular `require()` workarounds or silent fallbacks that mask broken state.
- Keep `MOBILE_DEVELOPMENT_STEERING.md` and `all_services.md` as the mobile contract boundaries; do not invent custom mobile-only backend routes.
- Pair every non-trivial logic fix with verifiable unit/integration tests.

## 3. Free & Open-Source Stack Only
- **No paid services:** Do not introduce paid APIs, paid SaaS tools, paid cloud tiers, or paid SDKs.
- Use free, open-source tooling and local Ubuntu/Docker infrastructure (e.g., local Dockerized MongoDB replica sets, Redis, Playwright, ngrok free-tier/dev tunnels) for staging and verification.

## 4. Orchestrated Execution with Nemotron
- Plan every multi-step implementation as an orchestrated workflow following `.agents/skills/astra-master-orchestrator/SKILL.md` and `.agents/rules/cline_nemotron_delegation.md`.
- Break work into clear subtasks with exclusive file ownership, delegate parallel implementation or independent verification tasks to the configured **Nemotron** helper agent where appropriate, and review outputs before finalizing.

## 5. Gemini Review & Handoff Protocol
- **Branch discipline:** Always work on a dedicated feature/fix branch (never push directly to `master`).
- **Pre-handoff verification:** Run `npx tsc --noEmit` and targeted tests before wrapping up.
- **Handoff report:** Write a concise completion report to `astra_audit/HANDOFF.md` containing:
  - Branch name and commit SHA
  - Summary of changes and architectural/edge-case decisions
  - Exact list of modified files
  - Exact verification commands run and pass/fail outputs
  - Any open blockers or manual steps required
- **Push:** Commit and push the branch to `origin` so it can be reviewed on GitHub.