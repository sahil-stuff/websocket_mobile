# Issue Detail: Evidence Trail

The page that answers "how was this identified, who worked on it, what changed, did it work".

## Layout
```
Header: title | severity | category | confidence | status chip | actions
─────────────────────────────────────────────────────────────
Tabs: Overview | Evidence | Plan | Attempts | PR & Deploy | Docs | Timeline
```

## Overview
Summary, affected files, current assignee (agent, model), progress stepper mapped to the lifecycle, key numbers (attempts, tokens, time open).

## Evidence tab (how it was identified)
- Source: tool name and version, rule id with link to rule docs, severity from tool vs triaged severity.
- Location: file and lines with code excerpt (syntax-highlighted, highlighted range).
- Raw output viewer (JSON) for the exact finding.
- **Reproduce** box: the command, copy button, "Run in sandbox" button (operator).
- Commit sha the finding was captured at, scan and run links.
- For `confidence: low` issues: model, prompt, and reasoning shown, with a clear badge.
- Merged findings list if several findings were grouped into this issue.

## Plan tab
- Planner output: root-cause hypothesis, approach, files in scope, acceptance checks (commands), risk class, auto-approve eligibility.

## Attempts tab
Per attempt: number, adapter, provider/model, branch, duration, tokens, outcome, failure reason.
- Transcript viewer (collapsible tool calls, searchable).
- Diff viewer (unified/split).
- Gate results table with expandable output.
- "Why retry" note: the failure feedback given to the next attempt.

## PR and Deploy tab
PR link and status, approval record (who, when, note), merge commit, staging and prod deployments with health checks, rollback if any.

## Docs tab
Generated write-up (see template). Editable by operators; regenerate button.

## Timeline tab
Every event for this issue in order (state changes, assignments, attempts, gates, approvals, deploys) with actor and timestamp.

## Actions
Re-queue, change priority, mark won't fix, escalate to human, force model/adapter for next attempt, cancel attempt, open PR in GitHub, watch.

## Generated doc template
```md
# <issue title>
- Severity / category / confidence
- Detected by: <tool> <rule> in <file>:<lines> at <commit>
- Root cause: ...
- Fix summary: ...
- Files changed: ...
- Verification: gates passed (list), reproduce command no longer triggers
- Deployment: staging <time>, production <time>, health OK
- Risks / follow-ups: ...
```
