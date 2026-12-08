# ASTRA Non-Executing Git Integration Runbook & MongoDB Rotation Plan

**Status:** **PREPARED FOR OWNER AUTHORIZATION (NOT EXECUTED)**
**Integration Status:** `Integration Preparation: COMPLETE — OWNER-AUTHORIZED INTEGRATION PREREQUISITES OUTSTANDING`
**Policy:** Zero `git rm`, `git add`, `git commit`, `git merge`, `git push`, or history rewrites executed. All files preserved on disk.

---

## 0. Verified Current Repository & Sibling Worktree State (Revalidated 2026-12-08)

### Mobile (`/home/shahid/projects/WebSocket-Mobile`)
- **Primary Worktree:** `/home/shahid/projects/WebSocket-Mobile` → `master` at `926b471d` (`Fixes`)
  - **Staged:** `0` | **Unstaged Modified (`12`):** `.gitignore`, `app.config.js`, `app.json`, `app/(tabs)/location/index.tsx`, `astra_audit/ASTRA_AUTHORITATIVE_PROGRESS_AUDIT.md`, `astra_audit/ASTRA_GIT_INVENTORY.md`, `docs/engineering/ASTRA_FULL_EXECUTION_PROGRESS.md`, `playwright.config.js`, `src/components/map/LeafletMapView.tsx`, `src/hooks/map/useMapData.ts`, `tests/e2e/alive-map.spec.js`, `tests/test_mobile_alive_map_parity.ts`
  - **Untracked (`2`):** `docs/engineering/ASTRA_EXTERNAL_VALIDATION_RUNBOOK.md`, `docs/engineering/ASTRA_GIT_CLEANUP_PLAN.md`
  - **Tracked Artifact Cleanup Targets (`59`):** `scratch/` (`52`), `logs/` (`2`), `astra_plans.zip` (`1`), `docs/user_discovery_architecture_plan.zip` (`1`), `.expo/` (`2`), `node_modules/.package-lock.json` (`1`)
- **Sibling Worktree:** `/home/shahid/.astra_worktrees/mobile_00b0b522` → `astra/mobile-sec-remediation` at `00b0b522` (`fix(mobile): P0-CALL strict call matching, cleanup, and incoming-call listeners`)
  - **Status:** `319` entries (includes `M .expo/devices.json`, `M app/(auth)/biometric-unlock.tsx`, `M app/(tabs)/_layout.tsx`, `M app/(tabs)/chats/[chatId].tsx`, `M app/(tabs)/location/index.tsx`, `M app/_layout.tsx`, `M node_modules/.package-lock.json`, and `D node_modules/@babel/...` deletions). Keep isolated; do not touch or prune without separate owner authorization.

### Backend (`/home/shahid/projects/WebSocket`)
- **Primary Worktree:** `/home/shahid/projects/WebSocket` → `astra/p2-motion-geometry` at `54ebe76` (`Backend Fix`)
- **Sibling Worktrees:**
  - `/home/shahid/.astra_worktrees/be_remediation` → `astra/sec-remediation` at `7e68e5f`
  - `/home/shahid/projects/WebSocket-Mobile/.orchestrator/worktrees/p1-01` → `d32baaf` (detached `HEAD`)
- **Verified Ancestry & Merge-Tree (Checked 2026-12-08):**
  - `merge-base(main, astra/sec-remediation)` = `d32baaf34df4eabc7dcf8932efabbc2f2397612f`
  - `merge-base(main, astra/p2-motion-geometry)` = `d32baaf34df4eabc7dcf8932efabbc2f2397612f`
  - `merge-base(astra/sec-remediation, astra/p2-motion-geometry)` = `7e68e5f61401fa83d3ee07d89fdcb38738cb4770`
  - `git merge-tree d32baaf main astra/p2-motion-geometry` = **`0` `changed in both` conflicts**
  - **Caveat:** A clean `merge-tree` indicates syntactic 3-way mergeability only and **does not prove semantic compatibility** (semantic compatibility relies on full test/E2E/review verification and committing all 9 unstaged `W` security fixes prior to merging).
- **Unstaged Non-Coverage Modified (`9`):** `fix-friends.js`, `src/services/realTimeService.js`, `src/tests/services/aliveMapPhase1.test.js`, `src/websocket/eventHandlers.js`, `test-curl2.js`, `test-curl3.js`, `test-fr01-direct.js`, `test-fr01.js`, `test-server.js`
- **Tracked Artifact Cleanup Targets (`287`):** `coverage/` (`287`)

---

## 1. Phase A — External MongoDB Atlas Credential Rotation & Config Check (PENDING OWNER ACTION)

- **Config Consumers Verified:**
  - `W/render.yaml:10-11`: `MONGODB_URI` uses `sync: false` (injected via Render secret store; no hardcoded secret).
  - `W/docker-compose.yml:61`: parameterized `mongodb://${MONGO_USERNAME:-admin}:${MONGO_PASSWORD:-password}@mongodb:27017/${MONGO_DB:-websocket_chat}?authSource=admin` (local container only).
  - `W/index.js:36,149`, `W/src/config/database.js:44`, `W/src/config/platform.js:27,274`, `W/src/migrations/*`, `W/src/scripts/*`: consume `process.env.MONGODB_URI`.
- **Owner Actions (Never Expose Credentials):**
  1. Rotate the database user password in MongoDB Atlas Console.
  2. Update `MONGODB_URI` in `W/.env`, `W/docker-compose.yml` env, Render Dashboard (`sync: false` secrets), and staging secret stores.
  3. Verify connectivity with the new credential and confirm the old credential fails authentication (`Authentication failed`).
  4. *(Optional)*: `git filter-repo` only if the repository will ever become public.

---

## 2. Phase B — Complete Backup & Rollback Procedure (Staged, Unstaged, Untracked & Binary)

Before running any cleanup, commit, or branch-switching command, create full recoverable snapshots and verify restoration is possible:
```bash
# 1. Mobile full backup (branches + binary patches + untracked archive)
cd /home/shahid/projects/WebSocket-Mobile
git branch backup/pre-integration-master HEAD
git diff --binary --cached > /tmp/astra_mobile_staged.patch
git diff --binary > /tmp/astra_mobile_unstaged.patch
tar -czf /tmp/astra_mobile_untracked_and_artifacts.tar.gz \
  docs/engineering/ASTRA_EXTERNAL_VALIDATION_RUNBOOK.md \
  docs/engineering/ASTRA_GIT_CLEANUP_PLAN.md \
  scratch/ logs/ astra_plans.zip docs/user_discovery_architecture_plan.zip .expo/

# Verify Mobile patches & archive are readable/applicable:
git apply --check /tmp/astra_mobile_unstaged.patch
tar -tzf /tmp/astra_mobile_untracked_and_artifacts.tar.gz >/dev/null

# 2. Backend full backup (branches + binary patches + isolate 9 unstaged changes + coverage tarball)
cd /home/shahid/projects/WebSocket
git branch backup/pre-integration-main main
git branch backup/pre-integration-sec astra/sec-remediation
git branch backup/pre-integration-p2 astra/p2-motion-geometry
git diff --binary --cached -- . ':!coverage/' > /tmp/astra_backend_staged.patch
git diff --binary -- . ':!coverage/' > /tmp/astra_backend_unstaged.patch
tar -czf /tmp/astra_backend_coverage.tar.gz coverage/

# Verify Backend patch & archive are readable/applicable:
git apply --check /tmp/astra_backend_unstaged.patch
tar -tzf /tmp/astra_backend_coverage.tar.gz >/dev/null
```
**Rollback Commands (if any step fails before push):**
- Abort merge: `git merge --abort`
- Restore index without deleting disk files: `git reset --mixed HEAD`
- Restore exact branch pointer: `git checkout <branch> && git reset --hard backup/pre-integration-<name>`
- Re-apply binary patch if needed: `git apply /tmp/astra_<repo>_unstaged.patch`

---

## 3. Phase C — Isolate Backend Modifications & Index-Only Cleanup (Preserves All Files on Disk)

**Critical Order:** Commit or stash/isolate the 9 unstaged `W` modifications **on `astra/p2-motion-geometry`** BEFORE ever checking out `main`:
```bash
# Mobile index-only cleanup (59 tracked artifact paths)
cd /home/shahid/projects/WebSocket-Mobile
git rm -r --cached scratch/
git rm -r --cached logs/
git rm --cached astra_plans.zip docs/user_discovery_architecture_plan.zip
git rm -r --cached .expo/
git rm --cached node_modules/.package-lock.json
git status --short

# Backend index-only cleanup (287 tracked coverage paths) on astra/p2-motion-geometry
cd /home/shahid/projects/WebSocket
git rm -r --cached coverage/
git status --short
```

---

## 4. Phase D — Branch-Scoped Commits (Separated from Merges)

```bash
# Mobile commit on master (HEAD 926b471d -> new commit)
cd /home/shahid/projects/WebSocket-Mobile
git add .gitignore app.config.js app.json app/\(tabs\)/location/index.tsx \
  astra_audit/ASTRA_AUTHORITATIVE_PROGRESS_AUDIT.md \
  astra_audit/ASTRA_GIT_INVENTORY.md \
  docs/engineering/ASTRA_FULL_EXECUTION_PROGRESS.md \
  docs/engineering/ASTRA_EXTERNAL_VALIDATION_RUNBOOK.md \
  docs/engineering/ASTRA_GIT_CLEANUP_PLAN.md \
  playwright.config.js src/components/map/LeafletMapView.tsx \
  src/hooks/map/useMapData.ts tests/e2e/alive-map.spec.js \
  tests/test_mobile_alive_map_parity.ts
git commit -m "fix(astra): security remediation, v2 map data parity, live E2E, and hygiene exclusions"

# Backend commit on astra/p2-motion-geometry (isolates all 9 unstaged fixes before switching to main)
cd /home/shahid/projects/WebSocket
git add fix-friends.js src/services/realTimeService.js \
  src/tests/services/aliveMapPhase1.test.js src/websocket/eventHandlers.js \
  test-curl2.js test-curl3.js test-fr01-direct.js test-fr01.js test-server.js
git commit -m "fix(astra): fail-closed event auth, scoped updates, and root script URI scrub"
```

---

## 5. Phase E — Separated Merge Operations (`W` `main` Integration)

```bash
cd /home/shahid/projects/WebSocket
git checkout main
git merge --no-ff astra/sec-remediation -m "merge: integrate ASTRA P0 security remediation"
git merge --no-ff astra/p2-motion-geometry -m "merge: integrate ASTRA Alive Map and final hardening"
```
*(Do **not** push, tag, or deploy until separate release authorization and external validation gates are complete.)*
