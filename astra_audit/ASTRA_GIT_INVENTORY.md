# ASTRA Complete Git Working-Tree & Branch Inventory

**Generated:** 2026-12-07
**Policy:** Preserved untouched (zero commits, merges, pushes, resets, or deletions).

## 1. Mobile (/home/shahid/projects/WebSocket-Mobile) — All 223 Entries
```
A  .agents/astra_plans_implementation_report.md
A  .agents/rules/build_environment_verification.md
A  .agents/rules/device_testing_environment.md
A  .agents/rules/user_workflow.md
M  .agents/steering.md
M  .env.production
MM .expo/devices.json
D  .expo/settings.json
MM .gitignore
A  AGENTS.md
M  app.config.js
M  app.json
 M app/(auth)/biometric-unlock.tsx
MM app/(auth)/login.tsx
 M app/(auth)/otp-verify.tsx
MM app/(auth)/register.tsx
M  app/(tabs)/chats/[chatId].tsx
M  app/(tabs)/chats/groups/[id].tsx
M  app/(tabs)/chats/groups/settings/[id].tsx
M  app/(tabs)/chats/index.tsx
M  app/(tabs)/dating/index.tsx
M  app/(tabs)/events/index.tsx
MM app/(tabs)/index.tsx
M  app/(tabs)/location/_layout.tsx
M  app/(tabs)/location/business.tsx
M  app/(tabs)/location/events.tsx
M  app/(tabs)/location/geofences.tsx
A  app/(tabs)/location/history.tsx
MM app/(tabs)/location/index.tsx
M  app/(tabs)/location/privacy.tsx
M  app/(tabs)/profile/[id].tsx
M  app/(tabs)/profile/index.tsx
D  app/(tabs)/settings/about.tsx
D  app/(tabs)/settings/index.tsx
M  app/(tabs)/voice/index.tsx
 M app/_layout.tsx
M  app/events/create.tsx
M  app/meetings/room/[id].tsx
 M app/settings/index.tsx
A  astra_plans.zip
A  astra_plans/00_master_plan.md
A  astra_plans/application_improvements/00_improvement_portfolio.md
A  astra_plans/backend/04_data_pipeline.md
AM astra_plans/delivery/05_roadmap_verification.md
A  astra_plans/motion/02_motion_interaction.md
A  astra_plans/ui/03_component_architecture.md
A  astra_plans/visual/01_design_system.md
M  docs/CLAUDE_MOBILE_ARCHITECTURE_PROMPT.md
A  docs/location-services/00_MASTER_LOCATION_SERVICES_PLAN.md
A  docs/location-services/01_MAP_ENGINE_AND_TILES.md
A  docs/location-services/02_ROUTING_AND_NAVIGATION_ENGINE.md
A  docs/location-services/03_VOICE_TTS_GUIDANCE.md
A  docs/location-services/04_GPS_SENSORS_AND_COMPASS.md
A  docs/location-services/05_PLACES_AND_GEOCODING.md
A  docs/location-services/06_GEOFENCING_AND_ALERTS.md
A  docs/location-services/07_LOCATION_PRIVACY_AND_GHOST_MODE.md
A  docs/location-services/08_BUSINESSES_AND_STOREFRONTS.md
A  docs/location-services/09_EVENTS_AND_MEETUPS.md
A  docs/location-services/10_DATING_AND_SPATIAL_PROXIMITY.md
A  docs/location-services/11_REALTIME_SOCKET_RADAR.md
A  docs/location-services/12_EXTERNAL_MAPS_DEEPLINKING.md
A  docs/location-services/13_QA_TESTING_AND_VERIFICATION_MATRIX.md
A  docs/user_discovery_architecture_plan.md
A  docs/user_discovery_architecture_plan.zip
M  eas.json
M  feature_parity_checklist.md
AM logs/combined.log
AM logs/error.log
M  node_modules/.package-lock.json
AM orchestration/cli.ts
AM orchestration/db.ts
A  orchestration/gitSafety.ts
D  orchestration/output/progress-report-1787124614723.md
D  orchestration/output/progress-report-1787124679313.md
D  orchestration/output/progress-report-1787125080540.md
D  orchestration/output/progress-report-1787125090539.md
A  orchestration/seed_demo.ts
A  orchestration/seed_modernization.ts
A  orchestration/seed_p0.ts
A  orchestration/seed_p8.ts
A  orchestration/taskEngine.ts
AM orchestration/workspaceManager.ts
M  package.json
A  scratch/alive_map_astra_mockup.html
A  scratch/check_batch2a_test_data.js
A  scratch/check_feed_comments.js
A  scratch/current_screen.png
A  scratch/evidence_batch2a_comments_modal.png
A  scratch/evidence_home_screen.png
A  scratch/evidence_story_viewer.png
A  scratch/evidence_story_viewer_opened.png
A  scratch/execute_authorized_batch2a_mutations.js
A  scratch/render_proxy_4000.js
A  scratch/screen.xml
A  scratch/screen_after_tab.png
A  scratch/screen_now.png
A  scratch/screencap_now.png
AM scratch/window_dump.xml
A  scripts/dev-agent/auto-fixer.js
A  scripts/dev-agent/cli.js
A  scripts/dev-agent/context-collector.js
A  scripts/dev-agent/dashboard.js
A  scripts/dev-agent/issue-clusterer.js
A  scripts/dev-agent/live-demo-test.js
A  scripts/dev-agent/log-ingestor.js
A  scripts/dev-agent/test-auto-debug.js
A  scripts/dev-agent/validator.js
A  scripts/reverse-devices.js
A  scripts/verify-build-env.js
AM src/components/auth/GoogleAuthButton.tsx
M  src/components/auth/OTPVerificationModal.tsx
M  src/components/chat/ChatProfilePanel.tsx
MM src/components/map/LeafletMapView.tsx
A  src/components/post/FeedVideoPlayer.tsx
M  src/components/post/PostOptionsModal.tsx
A  src/components/ui/ChatSkeleton.tsx
A  src/components/ui/DatingSkeleton.tsx
A  src/components/ui/MediaLightboxModal.tsx
M  src/components/ui/ModalWrapper.tsx
A  src/components/ui/VoiceSkeleton.tsx
 M src/core/api/axiosClient.ts
M  src/core/notifications/pushNotificationManager.ts
 M src/core/storage/database.ts
 M src/core/storage/fileManager.ts
M  src/features/groups/groupSlice.ts
M  src/features/post/postSlice.ts
MM src/hooks/map/useMapData.ts
M  src/hooks/map/useMapState.ts
MM src/hooks/map/useRealTime.ts
 M src/hooks/useCallManager.ts
M  src/hooks/usePushNotifications.ts
A  src/services/backgroundGeofenceService.ts
 M src/services/chatMigrationCoordinator.ts
M  src/services/chatMigrationService.ts
M  src/services/googleDriveService.ts
MM src/services/locationApi.ts
 M src/services/mediaCacheService.ts
A  src/services/nativeGeofenceModule.ts
 M src/services/outboxService.ts
M  src/utils/mediaManager.ts
M  src/utils/mediaUtils.ts
A  src/utils/navigationHelper.ts
A  src/utils/speechHelper.ts
A  tests/test_client_migration_runner.js
A  tests/test_client_migration_runner.ts
 M tests/test_p0_call_isolation.ts
A  tests/test_phase5b_mobile_outbox.ts
A  tests/test_phase5b_mobile_outbox_runner.js
A  tests/test_real_sqlite_migration.ts
?? .agents/rules/cline_nemotron_delegation.md
?? .agents/skills/
?? WebSocket-Mobile.code-workspace
?? app/p1-data-verify.tsx
?? astra_audit/
?? docs/engineering/
?? docs/orchestrator_docs.zip
?? docs/orchestrator_docs/
?? orchestration/agentAdapter.ts
?? orchestration/autonomousConductor.ts
?? orchestration/commandCenterServer.ts
?? orchestration/hostSupervisor.ts
?? orchestration/plansDiscovery.ts
?? orchestration/priorityEngine.ts
?? orchestration/research/
?? orchestration/roleRegistry.ts
?? orchestration/skillsDiscovery.ts
?? orchestration/teamRunner.ts
?? orchestration/test_orchestrator_e2e.ts
?? orchestration/test_p0_1_priority.ts
?? orchestration/test_p0_2_remediation.ts
?? orchestration/test_phase1_backend.ts
?? orchestration/test_phase2b_controls.ts
?? orchestration/test_phase2b_migration.ts
?? orchestration/test_phase3_migration.ts
?? orchestration/test_phase3b_core.ts
?? orchestration/test_phase3c_server.ts
?? orchestration/test_phase3d_supervisor.ts
?? orchestration/test_reliability.ts
?? orchestration/ui/
?? scratch/screen_after_deeplink.png
?? scratch/screen_after_dismiss.png
?? scratch/screen_after_option2.png
?? scratch/screen_after_real_tap.png
?? scratch/screen_after_reload.png
?? scratch/screen_all.png
?? scratch/screen_app_loaded.png
?? scratch/screen_app_open.png
?? scratch/screen_auto_updated.png
?? scratch/screen_avatar_tapped.png
?? scratch/screen_bike_tapped.png
?? scratch/screen_bundle_loading.png
?? scratch/screen_burger_tapped.png
?? scratch/screen_card_dismissed.png
?? scratch/screen_card_opened.png
?? scratch/screen_card_x.png
?? scratch/screen_details_view.png
?? scratch/screen_details_view2.png
?? scratch/screen_dev_loaded.png
?? scratch/screen_dismissed.png
?? scratch/screen_event_card.png
?? scratch/screen_events_layer.png
?? scratch/screen_events_layer_refetched.png
?? scratch/screen_events_tab_with_event.png
?? scratch/screen_goal_start.png
?? scratch/screen_irc_closed.png
?? scratch/screen_loaded_ready.png
?? scratch/screen_location_fresh.png
?? scratch/screen_location_tab.png
?? scratch/screen_location_view.png
?? scratch/screen_map_loaded.png
?? scratch/screen_restarted.png
?? scratch/screen_root.png
?? scratch/screen_sheet_dismissed.png
?? scratch/screen_soccer_tapped.png
?? scratch/screen_zoomed_in.png
?? scratch/screen_zoomed_out.png
?? src/core/auth/
?? src/core/storage/__dev__/
?? tests/e2e/alive-map.spec.js
?? tests/test_mobile_alive_map_parity.ts
?? tests/test_p0_msg_crash_recovery.ts
?? tests/test_p1_data_account_isolation.ts
?? tests/test_p1_rel_wal_soak.ts
```

## 2. Backend (/home/shahid/projects/WebSocket) — Non-Coverage Entries (22 files; +289 generated coverage/ files)
```
M client/src/components/map/v3/AliveMapOverlay.test.jsx
 M client/src/components/map/v3/DiscoverySheet.jsx
 M index.js
 M src/services/geofencingService.js
 M src/services/privacyService.js
 M src/services/realTimeService.js
 M src/websocket/geofenceHandlers.js
 M src/websocket/index.js
 M src/websocket/locationHandlers.js
 M src/websocket/mapMarkerHandlers.js
?? check-password.js
?? check-user.js
?? src/migrations/aliveMapV2.js
?? src/models/LocationCurrent.js
?? src/models/MapOutbox.js
?? src/services/eventActivationService.js
?? src/services/locationFilterService.js
?? src/services/locationIngestionService.js
?? src/services/locationPersistenceWorker.js
?? src/services/mapOutboxWorker.js
?? src/services/mapProjectionService.js
?? src/tests/services/aliveMapPhase1.test.js
```

## 3. Backend Branches (Unmerged Work)
```
* astra/p2-motion-geometry                        3225d05 Fixes
+ astra/sec-remediation                           7e68e5f (/home/shahid/.astra_worktrees/be_remediation) fix(backend): P0-CALL participant authorization and signaling validation
  clean_test_reports_mdfiles                      5286bbf Voice channels
  develop                                         6086942 [origin/develop] Release 0.0
  feature/api-only-backend                        3350120 [origin/feature/api-only-backend] New features ideas
  feature/google_security_fix                     503355e [origin/feature/google_security_fix] Stories bug fix
  feature/improve_ui                              f540e89 [origin/feature/improve_ui] chore: add google site verification meta and html file
  feature/location_services                       1acf757 [origin/feature/location_services] Fix CORS: add Vercel domain pattern to index.js (actual production entry point)
  feature/release_v_0.0                           6086942 [origin/feature/release_v_0.0] Release 0.0
  feature/stable_development                      4989121 [origin/feature/stable_development] feat: Add production build setup for Render deployment
  feature/video_conferencing                      41f89ba [origin/feature/video_conferencing] Notification alerts
  feature/voice-channels-discovery                751d125 [origin/feature/voice-channels-discovery] Voice channels
  feature/voice_chat_feature                      3432fa5 [origin/feature/voice_chat_feature] Add security questions documentation
  main                                            d32baaf [origin/main] Fixes
  master                                          04adbae websocket
  staging                                         d32baaf [origin/staging] Fixes
  subagent-Chats-Screen-Designer-self-fba1ded4    eb001ab Push
  subagent-Home-Screen-Designer-self-0c3ded4d     eb001ab Push
  subagent-Hub-Screen-Designer-self-f8eae97e      eb001ab Push
  subagent-Meetings-Screen-Designer-self-ff4100c3 eb001ab Push
```


## 4. Pre-Integration Security & Hygiene Risk Classification

### Must-Exclude / Delete Before Any Commit or Merge (BLOCKER)
- **Secrets / PII / Password Scripts:**
  - `W/check-password.js` (untracked: hardcoded bcrypt hash + candidate password list)
  - `W/check-user.js` (untracked: queries `conwick007@gmail.com` & logs password hash)
  - `W/src/tests/integration/manual-websocket-broadcast-test.js:57` (pre-existing tracked file: hardcoded `mongodb+srv://...` Atlas URI)
- **Generated / Debug / Binary Artifacts:**
  - `M/scratch/` (screenshots, XML dumps, `render_proxy_4000.js`, one-off scripts)
  - `M/logs/`, `W/coverage/`, `M/coverage/`, `.ai-debug.pid`
  - `M/astra_plans.zip`, `M/docs/user_discovery_architecture_plan.zip`
  - `M/node_modules/.package-lock.json`, `M/.expo/devices.json`
- **Release Config Drift:**
  - `M/app.json` (`"usesCleartextTraffic": true` at L32, `version: 1.0.1` vs `app.config.js` `1.0.0`)

### Safe Integration Ancestry (`W`)
- `main` = `d32baaf34df4eabc7dcf8932efabbc2f2397612f`
- `astra/sec-remediation` (`7e68e5f`) → direct fast-forward descendant of `main`
- `astra/p2-motion-geometry` (`3225d05`) → direct fast-forward descendant of `astra/sec-remediation` (`0` merge-tree conflicts vs `main`)


### Pre-Integration Remediation Gate Resolution (2026-12-07)
- **Non-Destructive Remediations Applied (Zero Deletions / Zero Git Ops):**
  - `W/src/tests/integration/manual-websocket-broadcast-test.js:57-61`: Removed hardcoded Atlas URI; requires `process.env.MONGODB_URI`.
  - `W/src/websocket/index.js:182-201`: Fixed degraded-mode `userRateLimit` double-increment bug.
  - `W/src/websocket/eventHandlers.js:102-134`: Added organizer/creator ownership check & `safeUpdates` whitelist on `event:notify_update`.
  - `M/app.json:6,15,28-33`: Removed `usesCleartextTraffic: true` and aligned `version` (`1.0.0`) / `versionCode` (`1`) with `app.config.js`.
  - `M/src/components/map/LeafletMapView.tsx:36,72`: Tightened CSP `img-src` and stripped `[<>]` from `id` in `sanitizeMarkersForBridge`.
  - `W/.gitignore` & `M/.gitignore`: Added exclusions for `coverage/`, `scratch/`, `logs/`, `*.zip`, `.ai-debug.pid`, `check-password.js`, `check-user.js` (files preserved on disk).
- **Independent Gate Verdicts:** Security Auditor (`ab53dbf8`) **`CONDITIONALLY READY`** (pending `git rm --cached` on previously-tracked excluded artifacts at commit time); Nemotron (`task-1219`) **`READY`** (`7/7 PASS`).
- **Post-Final-Edit Regressions:** **372 / 372 PASS** (`M` `task-1207`: **210/210** + `tsc` 0 errors; `W` `task-1208`: **133/133**; `W/client`: **29/29**).


## 5. Final Integration Readiness Audit Reconciliation (2026-12-08)
- **Mobile (`M`) Current Git State:** `HEAD` on `master` at `926b471d Fixes` (previous working tree committed by owner). Current working tree: **0** staged, **6** unstaged (`M .gitignore`, `M app.json`, `M astra_audit/ASTRA_AUTHORITATIVE_PROGRESS_AUDIT.md`, `M astra_audit/ASTRA_GIT_INVENTORY.md`, `M docs/engineering/ASTRA_FULL_EXECUTION_PROGRESS.md`, `M src/components/map/LeafletMapView.tsx`), **1** untracked (`docs/engineering/ASTRA_EXTERNAL_VALIDATION_RUNBOOK.md`).
- **Tracked Generated/Debug Artifacts in Git Index:**
  - `M` (**59 files committed in `HEAD` `926b471d`**): `scratch/` (52), `logs/` (2), `astra_plans.zip` (1), `docs/user_discovery_architecture_plan.zip` (1), `.expo/` (2), `node_modules/.package-lock.json` (1). **Disposition:** `git rm --cached` before pushing `M`.
  - `W` (**287 files tracked**): `coverage/`. **Disposition:** `git rm -r --cached coverage/` before committing/merging `W`.
- **MongoDB URI Git History Exposure (`W`):** `git log --all --oneline -S "mongodb+srv://"` matched 10+ historical commits (`d2ba6c4`, `54df42a`, `87e35c5`, ..., `b40e9de`). Working tree is clean, but **MongoDB Atlas password rotation + optional history rewrite is mandatory**.


## 6. Final Integration Security Remediation Closure (2026-12-08)
- **Git Index Cleanup Plan (Prepared, Not Executed):** [ASTRA_GIT_CLEANUP_PLAN.md](file:///home/shahid/projects/WebSocket-Mobile/docs/engineering/ASTRA_GIT_CLEANUP_PLAN.md) — preserves all 59 `M` artifacts & 287 `W` `coverage/` files on disk, ready for owner-authorized `git rm --cached`.
- **External Atlas Rotation Status:** Isolated external dependency (not yet rotated; requires Atlas console access; no credentials logged). Working tree clean; historical `mongodb+srv://` exposure documented for rotation + optional history rewrite.
- **Reviewer Verdicts:** Security Auditor (`70783ef8`): **`APPROVED`**; Nemotron (`task-1300`): **`APPROVED`**.
- **Post-Final-Edit Regression:** **374 / 374 PASS** (`M` `task-1301`: **211/211** + `tsc` 0 errors; `W` `task-1302`: **134/134**; `W/client`: **29/29**).


## 7. Pre-Integration Finalization Verification (2026-12-08)
- **Verified HEADs & Working Trees:**
  - `M`: `HEAD` = `926b471d Fixes` (`master`); `8` unstaged modified + `2` untracked (`ASTRA_EXTERNAL_VALIDATION_RUNBOOK.md`, `ASTRA_GIT_CLEANUP_PLAN.md`); `0` staged.
  - `W`: `HEAD` = `54ebe76 Backend Fix` (`astra/p2-motion-geometry`, above `3225d05` & `7e68e5f`); `3` non-coverage unstaged modified (`realTimeService.js`, `aliveMapPhase1.test.js`, `eventHandlers.js`) + `287` tracked `coverage/` files. Merge-tree vs `main` (`d32baaf`): **0 conflicts**.
- **Verified Cleanup Lists (Zero Source/Test/Required Docs Excluded):**
  - `M` (`59` tracked): `scratch/` (`52`), `logs/` (`2`), `astra_plans.zip` (`1`), `docs/user_discovery_architecture_plan.zip` (`1`), `.expo/` (`2`), `node_modules/.package-lock.json` (`1`). Retained: `astra_plans/*.md` and `docs/user_discovery_architecture_plan.md`.
  - `W` (`287` tracked): `coverage/` (`287`).
- **`MONGODB_URI` Consumers Requiring Updated Credentials After External Atlas Rotation:** `W/.env`, `W/render.yaml` (Render env), `W/docker-compose.yml`, staging `.env`/secret store (`W/index.js`, `W/src/config/database.js`, `W/src/config/platform.js`).


## 8. Follow-Up Inventory & Ancestry Check (2026-12-08)
- **Cleanup Targets Verified Unchanged:** `59` Mobile artifact files & `287` Backend `coverage/` files remain index-only (`git rm --cached`) targets; zero source or architecture markdown files excluded.
- **Note:** `npx playwright test` updated `M/test-results/.last-run.json` and created `test-results/alive-map-.../` (preserved per no-destructive-cleanup rule).


## 9. Final Pre-Integration Working-Tree Delta (2026-12-08)
- Additional modified working-tree files from semantic/E2E fixes (preserved uncommitted):
  - `M`: `playwright.config.js`, `tests/e2e/alive-map.spec.js`, `app/(tabs)/location/index.tsx`, `src/hooks/map/useMapData.ts`, `src/components/map/LeafletMapView.tsx`, `tests/test_mobile_alive_map_parity.ts`, and 3 ledger docs.
  - `W`: `src/services/realTimeService.js`, `src/tests/services/aliveMapPhase1.test.js`, `src/websocket/eventHandlers.js`, plus 6 scrubbed root scripts (`fix-friends.js`, `test-curl2.js`, `test-curl3.js`, `test-fr01-direct.js`, `test-fr01.js`, `test-server.js`).


## 10. Reconciled Current Working-Tree Inventory (2026-12-08)

*(Reconciles Sections 7 and 9 using live `git status --short` and `git ls-files` outputs; all prior historical counts are preserved above.)*

### A. Mobile (`/home/shahid/projects/WebSocket-Mobile`, `HEAD` = `926b471d Fixes`)
- **Staged (`git diff --cached`):** **0** files.
- **Unstaged Modified (`12` files):** `.gitignore`, `app.config.js`, `app.json`, `app/(tabs)/location/index.tsx`, `astra_audit/ASTRA_AUTHORITATIVE_PROGRESS_AUDIT.md`, `astra_audit/ASTRA_GIT_INVENTORY.md`, `docs/engineering/ASTRA_FULL_EXECUTION_PROGRESS.md`, `playwright.config.js`, `src/components/map/LeafletMapView.tsx`, `src/hooks/map/useMapData.ts`, `tests/e2e/alive-map.spec.js`, `tests/test_mobile_alive_map_parity.ts`.
- **Untracked (`2` files):** `docs/engineering/ASTRA_EXTERNAL_VALIDATION_RUNBOOK.md`, `docs/engineering/ASTRA_GIT_CLEANUP_PLAN.md`.
- **Cleanup Targets (`59` tracked files — index-only `git rm --cached`, preserved on disk):** `scratch/` (`52`), `logs/` (`2`), `astra_plans.zip` (`1`), `docs/user_discovery_architecture_plan.zip` (`1`), `.expo/` (`2`), `node_modules/.package-lock.json` (`1`). Zero `.ts`/`.tsx` source, test, orchestration, or `astra_plans/*.md` / `docs/user_discovery_architecture_plan.md` docs affected.

### B. Backend (`/home/shahid/projects/WebSocket`, `HEAD` = `54ebe76 Backend Fix` on `astra/p2-motion-geometry`)
- **Staged (`git diff --cached`):** **0** files.
- **Unstaged Modified Non-Coverage (`9` files):** `fix-friends.js`, `src/services/realTimeService.js`, `src/tests/services/aliveMapPhase1.test.js`, `src/websocket/eventHandlers.js`, `test-curl2.js`, `test-curl3.js`, `test-fr01-direct.js`, `test-fr01.js`, `test-server.js`.
- **Untracked Non-Coverage (`0` files):** *(all prior phase-1 files were committed in `54ebe76`; `check-password.js`/`check-user.js` are gitignored)*.
- **Cleanup Targets (`287` tracked files — index-only `git rm -r --cached coverage/`, preserved on disk):** `coverage/` (`287`).
- **6-Script Credential Check:** `CLEAN_0_MATCHES` for `mongodb+srv://` in working tree; historical Git exposure (`d2ba6c4`..`b40e9de`) requires external Atlas password rotation (**PENDING OWNER ACTION**).


## 11. Handover Status Alignment (2026-12-08)
- **Authoritative Status:** **`Integration Preparation: COMPLETE — OWNER-AUTHORIZED INTEGRATION PREREQUISITES OUTSTANDING`**.
- **Verified HEADs:** `M` `master` = `926b471d Fixes` (`astra/mobile-sec-remediation` = `00b0b522`); `W` `astra/p2-motion-geometry` = `54ebe76 Backend Fix` (`astra/sec-remediation` = `7e68e5f`, `main` = `d32baaf`).
- **Runbook & Rollback:** [ASTRA_GIT_CLEANUP_PLAN.md](file:///home/shahid/projects/WebSocket-Mobile/docs/engineering/ASTRA_GIT_CLEANUP_PLAN.md).
