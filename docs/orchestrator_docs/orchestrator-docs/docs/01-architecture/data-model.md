# Data Model (PostgreSQL)

All ids are UUIDv7. All tables have `created_at`, `updated_at`.

## Core
```
projects(id, name, repo_url, default_branch, git_credentials_ref, settings jsonb,
         autonomy_level, status)
runs(id, project_id, trigger, base_commit, status, started_at, finished_at,
     token_budget, tokens_used, summary_report_id)
scans(id, run_id, commit_sha, status, started_at, finished_at)
findings(id, scan_id, tool, rule_id, severity, file, line_start, line_end,
         message, raw jsonb, fingerprint)
issues(id, project_id, first_run_id, status, category, severity, confidence,
       title, summary, fingerprint, regressed_from_issue_id, assignee_task_id)
issue_findings(issue_id, finding_id)
evidence(id, issue_id, kind, tool, command, raw_output_ref, location jsonb,
         commit_sha, captured_at)
```

## Execution
```
tasks(id, issue_id, run_id, persona, plan jsonb, acceptance_checks jsonb,
      status, max_attempts, priority)
attempts(id, task_id, number, worker_adapter, provider, model, branch, worktree,
         container_id, status, started_at, finished_at, tokens_in, tokens_out,
         diff_ref, failure_reason)
attempt_events(id, attempt_id, seq, ts, type, payload jsonb)   -- log stream
gate_results(id, attempt_id, gate, status, output_ref, duration_ms)
artifacts(id, owner_type, owner_id, kind, storage_uri, size, sha256)
```

## Delivery
```
pull_requests(id, task_id, attempt_id, provider_pr_id, url, status)
approvals(id, subject_type, subject_id, kind, requested_at, decided_by,
          decision, decided_at, note)
environments(id, project_id, name, deploy_adapter, config_ref, requires_approval)
deployments(id, environment_id, pull_request_id, commit_sha, status,
            started_at, finished_at, rolled_back_from_id)
health_checks(id, deployment_id, kind, status, detail jsonb, checked_at)
```

## Platform
```
providers(id, kind, base_url, credentials_ref, enabled, rpm_limit, tpm_limit, tier)
models(id, provider_id, name, roles text[], context_window, supports_tools)
provider_usage(id, provider_id, model_id, attempt_id, ts, tokens_in, tokens_out,
               latency_ms, status, error)
reports(id, scope_type, scope_id, kind, markdown_ref, generated_at)
users(id, email, role, ...)
audit_log(id, ts, actor_type, actor_id, action, subject_type, subject_id, detail jsonb)
events(id, ts, type, project_id, run_id, issue_id, task_id, attempt_id, payload jsonb)
```

## Key constraints
- `issues.fingerprint` unique per project: dedupe key (tool + rule + normalized location + code hash).
- `evidence` NOT NULL for every issue (enforced by trigger: at least one row before status leaves `DETECTED`).
- `attempts.number <= tasks.max_attempts`.
- Large blobs (raw tool output, diffs, logs) go to object storage; tables hold URIs.
