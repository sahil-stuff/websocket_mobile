# Dashboard Information Architecture

## Navigation
```
Sidebar
├── Overview                  (global)
├── Projects                  -> Project workspace
│   ├── Summary
│   ├── Issues                (board + table)
│   ├── Runs
│   ├── Agents (live)
│   ├── Pull requests
│   ├── Deployments
│   ├── Reports & docs
│   └── Settings
├── Approvals                 (inbox)
├── Providers & Usage
├── Audit log
└── System (pause, health, config)
```

## Global elements
- Project switcher, global search (issue id, file path, rule id), notifications bell (approvals, failures, rollbacks).
- Kill switch banner when the system is paused.
- Realtime indicator for the SSE connection.

## Roles and visibility
| Role | Can |
|------|-----|
| viewer | Read everything except secrets |
| operator | Start runs, re-queue, pause, cancel |
| approver | Approve merges and deploys |
| admin | Projects, providers, secrets, users |

## URL scheme
```
/                                   Overview
/projects/:pid                      Summary
/projects/:pid/issues               Board/table
/projects/:pid/issues/:iid          Issue detail (evidence trail)
/projects/:pid/runs/:rid            Run detail
/projects/:pid/agents               Live agent view
/projects/:pid/prs                  Pull requests
/projects/:pid/deployments          Deployments
/projects/:pid/reports/:id          Report
/approvals                          Inbox
/providers                          Providers & usage
/audit                              Audit log
```
