# API Spec (v1)

Base: `/api/v1`. JSON. Auth: bearer token or session cookie. Pagination: `?cursor=&limit=`. Errors: `{ "error": {"code","message","details"} }`.

## Projects
| Method | Path | Notes |
|--------|------|-------|
| GET/POST | `/projects` | list, create |
| GET/PATCH/DELETE | `/projects/{pid}` | |
| GET/PUT | `/projects/{pid}/settings` | autonomy, budgets, classes |
| POST | `/projects/{pid}/runs` | `{mode: "scan"|"full"}` |
| POST | `/projects/{pid}/webhook/github` | push and PR events |

## Runs and scans
| GET | `/projects/{pid}/runs`, `/runs/{rid}` | |
| POST | `/runs/{rid}/pause`, `/resume`, `/cancel` | operator |
| GET | `/runs/{rid}/scans`, `/scans/{sid}/findings` | |

## Issues
| GET | `/projects/{pid}/issues?status=&severity=&category=&tool=&persona=&q=` | |
| GET | `/issues/{iid}` | with evidence summary |
| GET | `/issues/{iid}/evidence` | full evidence and raw refs |
| GET | `/issues/{iid}/timeline` | events |
| POST | `/issues/{iid}/requeue`, `/wontfix`, `/escalate` | operator |
| PATCH | `/issues/{iid}` | priority, labels |
| POST | `/issues/{iid}/reproduce` | run reproduce command in sandbox |

## Tasks and attempts
| GET | `/issues/{iid}/tasks`, `/tasks/{tid}/attempts` | |
| GET | `/attempts/{aid}`, `/attempts/{aid}/events?after=`, `/attempts/{aid}/diff`, `/attempts/{aid}/gates` | |
| POST | `/attempts/{aid}/cancel` | operator |
| GET | `/agents/active` | live view snapshot |

## Delivery
| GET | `/projects/{pid}/prs`, `/prs/{id}` | |
| GET | `/approvals?status=pending` | |
| POST | `/approvals/{id}/decide` | `{decision, note}` approver |
| GET | `/projects/{pid}/deployments`, `/deployments/{id}` | |
| POST | `/deployments/{id}/rollback` | approver |

## Platform
| GET | `/providers`, `/providers/{id}/health`, `/usage?group_by=` | |
| PUT | `/providers/{id}`, `/routing-policy` | admin |
| POST | `/providers/{id}/test` | admin |
| GET | `/reports`, `/reports/{id}` | |
| POST | `/reports/generate` | |
| GET | `/audit?actor=&action=&subject=` | |
| POST | `/system/pause`, `/system/resume` | admin |
| GET | `/system/health` | |

## Realtime
`GET /stream?project_id=&run_id=&issue_id=` -> `text/event-stream`. Events per `events-and-realtime.md`. Supports `Last-Event-ID`.

## Idempotency
Mutating endpoints accept `Idempotency-Key`. Approvals and rollbacks require it.
