# Frontend Architecture

## Stack
React 18, Vite, TypeScript, Tailwind, shadcn/ui, TanStack Query, TanStack Table, React Router, Recharts, Monaco (diff viewer), xterm-style log viewer.

## Structure
```
web/src/
  app/           router, layout, providers
  api/           generated client from OpenAPI, query keys
  realtime/      EventSource hook, event -> cache updater
  features/
    overview/ projects/ issues/ issue-detail/ runs/ agents/
    prs/ deployments/ approvals/ providers/ reports/ audit/ system/
  components/    DataTable, StatusChip, SeverityBadge, DiffViewer, LogTail, EvidenceCard
  lib/           formatters, permissions
```

## Realtime pattern
One `EventSource` per session. A reducer maps event types to TanStack Query cache updates (`issue.status_changed` patches the issue in list and detail caches). Log lines append to a ring buffer per attempt (cap 5k lines in memory).

## State rules
- Server state in TanStack Query; UI state local.
- Permission checks via `can(user, action)`; the API is still the authority.
- All entity links are deep links.

## Quality
Accessible components, keyboard navigation for board and tables, skeleton loaders, error boundaries per feature, Playwright smoke tests for the main flows.
