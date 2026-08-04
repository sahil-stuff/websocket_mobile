# WebSocket-Mobile — Execution Guide

This document defines the strict workflow for executing and verifying all phases of the `WebSocket-Mobile` project.

---

## 🔁 Execution Loop

For every subtask in each phase:

1. **Implement**: Build the subtask exactly as scoped in `MISSION-BRIEF.md`, matching `ARCHITECTURE.md` for structure, tokens, and naming.
2. **Test**: Run appropriate tests (build checks, node test scripts, Metro bundler checks) to confirm it actually works.
3. **Verify**: Verify against pass/fail criteria listed for that subtask/phase in `MISSION-BRIEF.md`. Produce a verification log or artifact.
4. **Update**: Update `docs/PROGRESS.md` immediately — check off the completed item. If you deviated from `ARCHITECTURE.md`, add an entry to the Deviation Log.
5. **Continue**: Move to the next subtask.

---

## 🚫 Rules
- Do NOT skip test/verify/update steps.
- Produce a Phase Summary artifact at the end of each phase before proceeding.
