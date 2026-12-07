# ADR Log

## ADR-001 API framework: FastAPI
Need SSE streaming, async I/O, pydantic validation, generated OpenAPI. Flask is workable but async and SSE are awkward. Keep routers thin so a swap stays cheap.

## ADR-002 Database: PostgreSQL
Relational state machine, JSONB for evidence, strong constraints. SQLite only for local dev.

## ADR-003 Queue and events: Redis
Redis Streams for events, Arq for the async job queue. One dependency for both.

## ADR-004 Do not write an agent loop
Use OpenHands or Aider behind `WorkerAdapter`. We own orchestration, gates, state, and UI, not edit-format handling.

## ADR-005 Router: LiteLLM
OpenAI-compatible unification of NIM, Gemini, OpenRouter, Ollama. Our fallback and rate-limit logic wraps it.

## ADR-006 Sandboxing: one Docker container and one git worktree per attempt
Isolation and parallelism. Network limited to allowlisted LLM hosts and package registries.

## ADR-007 Frontend: React + Vite + TypeScript + Tailwind + TanStack Query
Realtime via EventSource (SSE). Components: shadcn/ui.

## ADR-008 Evidence-first issues
Issues come from tool output, not LLM opinion. LLM-suspected issues are allowed but flagged low confidence.

## ADR-009 Humans gate production
Staging is automatic. Production requires approval except for an allowlisted low-risk class.
