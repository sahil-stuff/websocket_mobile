# Security and Safety

The orchestrator runs LLM-driven code edits and holds repo and deploy credentials. Treat it as a high-risk system.

## Threats and controls
| Threat | Control |
|--------|---------|
| Agent damages repo | Worktree branches only; protected default branch; PRs required |
| Malicious repo content (prompt injection in code, README, issues) | Repo text is untrusted data; workers have no deploy or git-push credentials; tool allowlist; diff policy |
| Secret exfiltration from sandbox | No provider keys in sandbox; egress allowlist (router, package registries); secrets scanned on every diff |
| Escape from sandbox | Rootless Docker or gVisor, no privileged mode, no Docker socket mount, CPU/mem/pid limits, read-only base image |
| Runaway cost or loops | Token budgets, attempt caps, wall-clock limits, global kill switch |
| Unauthorized deploy | Approvals recorded with user id; prod gated by default; audit log immutable |
| Credential theft from orchestrator | Secrets in a secrets manager; short-lived tokens; per-project scoped GitHub App rather than personal tokens |
| Security-tester misuse | Scanners run only on registered projects, inside the sandbox, never against external hosts |

## Rules
1. Workers never push. The orchestrator pushes branches after collecting the diff.
2. Workers never see provider API keys; they get a scoped router key.
3. Repo content is never concatenated into system prompts; it is passed as quoted, labelled data.
4. Protected paths (`.github/`, deploy scripts, lockfiles, `.orchestrator/protected`) require a human.
5. A kill switch (`POST /api/v1/system/pause`) halts dispatch and cancels attempts.
6. Health-data projects (for example ABDM or DigiLocker services) default to autonomy level 1 and manual approval on every class. Never send PHI or real credentials to free third-party providers; use a local model or scrub fixtures.

## Auth
Dashboard users with roles: `viewer`, `operator` (re-queue, pause), `approver` (approve merges and deploys), `admin` (providers, projects, secrets). OIDC or email+password for v1; API tokens for CI.
