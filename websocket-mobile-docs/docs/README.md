# WebSocket-Mobile — Project Docs (Start Here)

This folder is the complete source of truth for building **WebSocket-Mobile**, the Expo/React Native app achieving feature parity with the 33-domain Node/Express/MongoDB/Socket.io/WebRTC backend.

**Antigravity: read this file first, before touching any code, and re-read it at the start of every new session.**

---

## What's in this folder

| File | What it is | When to read it |
|---|---|---|
| `README.md` | This file — orchestration rules | Every session, first |
| `ARCHITECTURE.md` | The approved spec: directory tree, design tokens, component list, state/socket architecture | Every session, before writing any code |
| `MISSION-BRIEF.md` | The phase-by-phase build plan with scope and verification criteria | Every session, to know current phase scope |
| `PROGRESS.md` | Live checklist of what's done, what's pending, and any logged deviations | Every session, before starting or resuming work |

Nothing outside these four files overrides them — not this conversation's chat history, not assumptions from a previous session, not a "better idea" mid-task. If a better idea comes up, it goes in the Deviation Log in `PROGRESS.md` with a flag for human review, not a silent change.

---

## How to work through this project

### On every session start, in this order:
1. Read `README.md` (this file).
2. Read `ARCHITECTURE.md` in full.
3. Read `MISSION-BRIEF.md` — find the current phase.
4. Read `PROGRESS.md` — see what's already checked off and what isn't. **Do not redo or re-verify checked-off items without a stated reason.**
5. Resume at the first unchecked item in the current phase.

### While working:
- Work **one phase at a time**, in the order listed in `MISSION-BRIEF.md`. Do not start a later phase's subtasks early, even if they seem quick.
- Before writing code for a phase, produce an **implementation plan artifact** for that phase.
- As you complete each subtask, **immediately** check it off in `PROGRESS.md` — do this as part of finishing the subtask, not saved up for later.
- If something requires deviating from `ARCHITECTURE.md` (a different color token, a different folder, a different state shape, skipping the socket-first rule for real-time data, ejecting from Expo managed workflow) — **stop, log it in the Deviation Log section of `PROGRESS.md`, and flag it for review before proceeding.** Do not resolve architecture-level ambiguity by picking silently.

### At the end of a phase:
- Run every verification check listed for that phase in `MISSION-BRIEF.md`.
- Produce a verification artifact (screenshots, recordings, logs — whatever the check calls for).
- **Stop.** Do not begin the next phase until a human confirms the current phase is approved.

### Standing rules (apply throughout, every phase):
- Every REST call goes through `src/api/domains/*.api.ts` — one file per backend domain. No inline `fetch`/`axios` in components.
- Every piece of real-time data (presence, messages, map deltas, call signaling) goes through the typed socket event bus — never polling.
- Match the exact design tokens, directory structure, and state shape in `ARCHITECTURE.md` — do not restructure for convenience.

---

## File relationship at a glance

```
README.md          → how to navigate this folder and behave (you are here)
  ↓
ARCHITECTURE.md     → what to build (the spec: structure, design, state, sockets)
  ↓
MISSION-BRIEF.md    → in what order, and how to know each phase is done
  ↓
PROGRESS.md         → what's actually been done so far, and what deviated
```

Think of it as: **README tells you how to read the other three. ARCHITECTURE tells you what. MISSION-BRIEF tells you when. PROGRESS tells you where you left off.**
