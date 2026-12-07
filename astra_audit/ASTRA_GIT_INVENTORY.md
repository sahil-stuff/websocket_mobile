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
