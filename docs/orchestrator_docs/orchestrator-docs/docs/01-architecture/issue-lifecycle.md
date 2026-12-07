# Issue Lifecycle (state machine)

```mermaid
stateDiagram-v2
  [*] --> DETECTED
  DETECTED --> TRIAGED
  DETECTED --> DUPLICATE
  TRIAGED --> PLANNED
  TRIAGED --> WONTFIX
  PLANNED --> QUEUED
  QUEUED --> IN_PROGRESS
  IN_PROGRESS --> VERIFYING
  VERIFYING --> PR_OPEN: gates pass
  VERIFYING --> RETRYING: gates fail, attempts left
  RETRYING --> IN_PROGRESS
  VERIFYING --> NEEDS_HUMAN: attempts exhausted
  IN_PROGRESS --> NEEDS_HUMAN: budget or timeout
  PR_OPEN --> AWAITING_APPROVAL
  PR_OPEN --> MERGED: auto-merge class
  AWAITING_APPROVAL --> MERGED: approved
  AWAITING_APPROVAL --> REJECTED
  MERGED --> DEPLOYING_STAGING
  DEPLOYING_STAGING --> STAGING_VERIFIED
  DEPLOYING_STAGING --> ROLLED_BACK
  STAGING_VERIFIED --> AWAITING_PROD_APPROVAL
  STAGING_VERIFIED --> DEPLOYING_PROD: auto-prod class
  AWAITING_PROD_APPROVAL --> DEPLOYING_PROD: approved
  DEPLOYING_PROD --> MONITORING
  DEPLOYING_PROD --> ROLLED_BACK
  MONITORING --> RESOLVED
  MONITORING --> REGRESSED
  REGRESSED --> DETECTED: new issue linked
  NEEDS_HUMAN --> QUEUED: human re-queues
  RESOLVED --> [*]
```

## Rules
- Transitions go through `core/lifecycle.py::transition(issue, to, actor, reason)`; it validates, writes `audit_log`, emits an event.
- `DETECTED -> TRIAGED` requires at least one `evidence` row.
- `PLANNED` requires `acceptance_checks` that are executable commands.
- `RESOLVED` requires: rescan at the merged commit no longer reproduces the fingerprint, and the monitoring window passed.

## Stop conditions (the loop must end)
| Limit | Default |
|-------|---------|
| Attempts per task | 3 |
| Wall-clock per attempt | 20 min |
| Tokens per run | configurable budget; hit -> pause run |
| Re-opens of the same fingerprint | 2, then `NEEDS_HUMAN` |
| Rescan finds no new issues | run ends `COMPLETED` |
| Consecutive provider failures | 5 -> pause run, alert |

## Autonomy levels (per project)
| Level | Behaviour |
|-------|-----------|
| 0 observe | Scan and report only |
| 1 propose | Fix and open PRs; human merges |
| 2 staging | Auto-merge allowlisted classes, auto-deploy staging, prod gated |
| 3 full | Auto-merge and auto-prod for allowlisted classes only |

Default is 1. Level 3 is never offered for non-allowlisted classes.
