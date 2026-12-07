# Deploying the Orchestrator Itself

## Local dev
`docker compose up` runs: postgres, redis, api, orchestrator worker, scan/agent/gate/deploy workers, web (vite dev), optional ollama.

## Single-host production (v1)
- Docker Compose on one VM with a rootless Docker or gVisor runtime dedicated to sandboxes, separate from the compose network that runs the API and DB.
- Postgres with daily backups; Redis with AOF persistence.
- Object storage (S3 or MinIO) for logs, diffs, raw outputs.
- Reverse proxy with TLS; SSE needs proxy buffering disabled.
- Secrets from a secrets manager, not committed env files.

## Sizing starting point
4 vCPU / 16 GB for API, DB, Redis, and 4 sandbox slots. Add RAM if running Ollama locally; a GPU if you want useful local models.

## Upgrades
Run migrations first, drain the queue (`POST /system/pause`), upgrade workers, resume. In-flight attempts are cancelled and re-queued safely because attempts are idempotent per branch.

## Backups and retention
Keep events and audit log indefinitely; keep raw logs and transcripts 90 days; keep diffs and reports for the life of the issue.
