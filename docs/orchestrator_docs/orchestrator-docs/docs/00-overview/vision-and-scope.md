# Vision and Scope

## Goal
A service that takes a git repository and runs an autonomous improve loop:

`scan -> issue -> plan -> fix -> verify -> PR -> deploy(staging) -> verify -> deploy(prod, gated) -> rescan`

## What the user sees
- Which issues exist and **how each was identified** (tool, rule, raw output, file, line).
- Which agent and model is working on which issue, live.
- Every attempt, diff, gate result, and retry.
- Generated documentation per issue and per scan.
- Deployments, health checks, and rollbacks.

## In scope (v1)
- Python and JS/TS repositories on GitHub (GitLab later).
- Detectors: tests, lint, types, SAST, dependency audit, secrets, coverage.
- Worker agents via pluggable adapter (OpenHands or Aider).
- Providers: NVIDIA NIM (Nemotron), Gemini free tier, OpenRouter free, local Ollama.
- Staging auto-deploy, production behind approval.

## Out of scope (v1)
- Feature development from vague requirements.
- Business-logic correctness not encoded in tests.
- Multi-tenant SaaS billing.
- Auto-deploy to production without a gate.

## Honest limits
- Detection quality equals detector quality. An LLM-suspected issue is labelled `confidence: low`.
- Free models have rate limits and weaker tool use. Success rates drop on ambiguous tasks; those go to `NEEDS_HUMAN`.

## Success metrics
| Metric | Target (MVP) |
|--------|--------------|
| Mechanical issues auto-fixed (lint, failing tests, dep bumps) | >= 60% |
| Fix PRs that pass gates first or second attempt | >= 50% |
| Regressions introduced by merged fixes | < 5% |
| Issues with complete evidence trail | 100% |
| Cost per fixed issue (tokens on free tier) | tracked, no target |
