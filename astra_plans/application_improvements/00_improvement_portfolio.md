# Application Improvement Portfolio

Date: 2026-10-01. Status: plans only; no production changes authorized or made by this portfolio.

## Scope and Priorities

Complement the [Alive Map master blueprint](../00_master_plan.md) with application-wide reliability and security improvements. W means /home/shahid/projects/WebSocket (backend/web); M means /home/shahid/projects/WebSocket-Mobile. MODIFY paths exist; NEW paths are proposals. Existing uncommitted work must be preserved.

| Priority | Plan | Why this matters |
|---|---|---|
| P0 | [Session security and account isolation](01_session_security.md) | Credentials are included in persisted auth state; refresh termination and account changes need one coordinated boundary |
| P0 | [Message delivery and reconnect reliability](02_message_reliability.md) | A durable outbox exists, but acknowledgement/storage failure and retry scheduling need explicit guarantees |
| P0 | [Call isolation and resource lifecycle](03_call_reliability.md) | Current signaling match fallback admits unrelated call events; microphone/peer cleanup needs deterministic ownership |
| P0/P1 | [Offline data and media integrity](04_offline_data_integrity.md) | Account-scoped local storage, migration crash recovery and media lifecycle protect private data and unsent messages |
| P1 | [Release quality and operational visibility](05_release_quality.md) | Repeatable gates must catch the failures above and distinguish unavailable services from valid empty states |

P0 means address before a public release or expansion of affected features, not proof of an exploited production incident. P1 means required hardening after the blocking correctness work. No runtime exploit, device failure, production load, or database health is certified by source inspection.

## Initial Source Evidence

| Evidence | Observation | Confidence and consequence |
|---|---|---|
| M/src/store/index.ts + M/src/features/auth/authSlice.ts | AsyncStorage persistence whitelists auth, and auth contains token plus user | Confirmed storage design; move credentials out of persisted Redux and allowlist profile fields |
| M/src/core/api/axiosClient.ts | Missing refresh token returns without settling failedQueue; refresh uses a separate axios call without an explicit timeout | Confirmed control paths; test concurrent 401 requests and bound every terminal outcome |
| M/src/core/api/axiosClient.ts | Network failover retries requests without checking method or idempotency | Confirmed generic retry behavior; duplicate mutation impact depends on backend semantics |
| M/src/services/outboxService.ts | Ack callback marks itself fired before asynchronous database update; .then branches lack rejection handlers | Confirmed unsettled-promise path if SQLite rejects; reproduce through fault injection |
| M/src/hooks/useCallManager.ts | isCallMatch returns true for any signal once an active/initial call ID is set | Confirmed overly broad client predicate; server authorization remains a separate verification requirement |

## Delivery Order and Boundaries

1. Establish baseline tests and session generation before adding more background retries.
2. Implement account-scoped storage opening/closing and coordinated logout; pair this with outbox cancellation so old work cannot run as a new user.
3. Implement strict call identity/participant checks and resource teardown in parallel work only when explicitly authorized.
4. Harden outbox acknowledgement, retry and server idempotency contracts using the existing services.
5. Finish migration/media durability, release automation and operational rollout evidence.

Do not replace chat, authentication or WebRTC wholesale. Preserve supported APIs using explicit adapters where contract changes are required. Do not add Redis, Kafka, a new state framework or an analytics vendor merely to satisfy this plan.

Each implementation ticket records owner, status (Planned/In Progress/Implemented/Verified/Blocked), affected files, acceptance tests, baseline exceptions, rollout flag and rollback behavior. All tickets start Planned. Security changes are not rolled back to known unsafe behavior to recover cosmetic functionality.

## Completion Definition

Technical pass: focused executable failure tests, compilation/build gates, authorization checks, recovery scenarios and bounded resource measurements. Experience pass: pending/retrying/failed/offline states, accessible recovery controls, truthful delivery/call status, and native-device permission/background scenarios.

Document validation checks links, existing file ownership and requirement coverage. It does not substitute for application tests. Runtime, backend integration and native-device gates remain unexecuted until implementation is authorized.