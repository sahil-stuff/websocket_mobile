# Configuration

## Environment (`.env`)
```
DATABASE_URL=postgresql+psycopg://orc:orc@postgres:5432/orc
REDIS_URL=redis://redis:6379/0
OBJECT_STORE_URI=s3://orc-artifacts        # or file:///data/artifacts for dev
SECRET_BACKEND=env                         # env | vault | aws
GITHUB_APP_ID=...
GITHUB_APP_PRIVATE_KEY_REF=...
NIM_API_KEY_REF=...
GEMINI_API_KEY_REF=...
OPENROUTER_API_KEY_REF=...
OLLAMA_BASE_URL=http://ollama:11434
SANDBOX_SLOTS=4
SANDBOX_NETWORK_ALLOWLIST=router,pypi.org,files.pythonhosted.org,registry.npmjs.org
DEFAULT_AUTONOMY_LEVEL=1
```

## Per-project (`.orchestrator/config.yml` in the target repo, mirrored in DB)
```yaml
autonomy_level: 1
languages: [python]
detectors: [pytest, ruff, mypy, semgrep, bandit, pip_audit, gitleaks]
test_command: "pytest -q"
build_command: null
protected_paths: [".github/**", "deploy/**", "*.lock"]
auto_approve_classes: [docs_only, test_only]
limits:
  max_attempts: 3
  attempt_timeout_min: 20
  max_changed_lines: 300
  run_token_budget: 2000000
environments:
  staging:    {adapter: github_actions, workflow: deploy-staging.yml, requires_approval: false}
  production: {adapter: github_actions, workflow: deploy-prod.yml,    requires_approval: true}
health:
  - {kind: http, url: "https://staging.example.com/health", expect: 200}
schedule: {scan: "0 2 * * *"}
```

## Routing policy
See `docs/01-architecture/llm-router.md`; stored in DB, editable in the dashboard.
