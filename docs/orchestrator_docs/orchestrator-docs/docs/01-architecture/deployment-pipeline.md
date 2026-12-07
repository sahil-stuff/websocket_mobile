# Deployment Pipeline

## Environments
`staging` and `production` per project, each with a deploy adapter and `requires_approval` flag.

## Flow
```mermaid
flowchart LR
  PR[PR open, gates green] --> A{approval required?}
  A -->|yes| H[Human approves]
  A -->|auto class| M[Merge]
  H --> M
  M --> S[Deploy staging]
  S --> SM[Smoke + health checks]
  SM -->|fail| RB1[Rollback + reopen issue]
  SM -->|pass| P{prod approval?}
  P -->|yes| H2[Human approves]
  P -->|auto class| D[Deploy prod]
  H2 --> D
  D --> HC[Health checks + watch window]
  HC -->|fail| RB2[Auto-rollback + alert]
  HC -->|pass| R[RESOLVED]
```

## Deploy adapters
| Adapter | Mechanism |
|---------|-----------|
| `github_actions` | Trigger workflow_dispatch, poll run status |
| `ssh_script` | Run a pinned script on a host |
| `docker_compose` | Pull and recreate services |
| `webhook` | POST to a custom endpoint |

Interface: `deploy(commit) -> DeployHandle`, `status(handle)`, `rollback(handle)`.

## Health checks
HTTP probes, project-defined smoke test command, error-rate delta from a metrics URL (optional). Watch window default 15 min on production.

## Auto-approve classes (allowlist, per project)
`docs_only`, `test_only`, `patch_dependency_bump`, `lint_formatting`. Everything else needs a human. For sensitive projects, set all classes to manual.

## Rollback
Redeploy previous known-good commit; mark deployment `rolled_back_from`; reopen the issue with `REGRESSED` and attach health-check evidence. Rollback itself never needs approval.
