import { TaskEngine } from './taskEngine';

const engine = new TaskEngine();

// Register Phase and Batch
engine.registerPhase('PHASE-MODERNIZATION', 'Auth, Posts & Profile Modernization');
engine.registerBatch('BATCH-MODERN-01', 'PHASE-MODERNIZATION', 'Full Stack Auth, Media Lightbox, Video Auto-Play & Profile Overhaul', 'APPROVED_EXECUTION');

// Register tasks for Batch MODERN-01
engine.registerTask({
  id: 'TASK-MOD-01',
  batchId: 'BATCH-MODERN-01',
  title: 'Backend Google Auth Endpoint',
  description: 'Implement POST /api/auth/google in authController.js and auth.routes.js with token verification and user linking',
  agentRole: 'orchestrator-backend'
});

engine.registerTask({
  id: 'TASK-MOD-02',
  batchId: 'BATCH-MODERN-01',
  title: 'Mobile Google Auth Button & Forgot Password Dual Flow',
  description: 'Add Google Sign-In button on Login and Register screens, and verify Email OTP + Security Questions in login.tsx',
  agentRole: 'orchestrator-react-native',
  dependencies: ['TASK-MOD-01']
});

engine.registerTask({
  id: 'TASK-MOD-03',
  batchId: 'BATCH-MODERN-01',
  title: 'Backend Post Archival & Unarchival Endpoints',
  description: 'Add PATCH /api/posts/:postId/unarchive and GET /api/posts/archived in postController.js and post.routes.js',
  agentRole: 'orchestrator-backend'
});

engine.registerTask({
  id: 'TASK-MOD-04',
  batchId: 'BATCH-MODERN-01',
  title: 'Mobile Media Lightbox Modal with Pinch-to-Zoom',
  description: 'Create MediaLightboxModal.tsx with pinch-to-zoom, pan, video controls, and hook up image/video taps in feed & profile',
  agentRole: 'orchestrator-react-native'
});

engine.registerTask({
  id: 'TASK-MOD-05',
  batchId: 'BATCH-MODERN-01',
  title: 'Mobile Feed Video Active-Frame Auto-Play',
  description: 'Refactor app/(tabs)/index.tsx to unified FlatList with ListHeaderComponent and viewabilityConfig for viewport auto-play',
  agentRole: 'orchestrator-react-native',
  dependencies: ['TASK-MOD-04']
});

engine.registerTask({
  id: 'TASK-MOD-06',
  batchId: 'BATCH-MODERN-01',
  title: 'Profile Post Upload Card & Post Options Menu',
  description: 'Add Create Post card and 3-dots post options menu to app/(tabs)/profile/[id].tsx',
  agentRole: 'orchestrator-react-native',
  dependencies: ['TASK-MOD-03']
});

engine.registerTask({
  id: 'TASK-MOD-07',
  batchId: 'BATCH-MODERN-01',
  title: 'Profile Screen UI/UX Overhaul & Archived Tab',
  description: 'Replace WebView with native video, add Archived posts tab, modern banner styling, and interactive stats in profile/[id].tsx',
  agentRole: 'orchestrator-react-native',
  dependencies: ['TASK-MOD-06']
});

engine.registerTask({
  id: 'TASK-MOD-08',
  batchId: 'BATCH-MODERN-01',
  title: 'Two-Pass QA Verification & Build Pre-flight',
  description: 'Run TypeScript compiler and verify build environment readiness',
  agentRole: 'orchestrator-qa',
  dependencies: ['TASK-MOD-02', 'TASK-MOD-05', 'TASK-MOD-07']
});

console.log('Batch MODERN-01 tasks successfully registered in SQLite DAG.');

