import { TaskEngine } from './taskEngine';

const engine = new TaskEngine();

// Register Phase and Batch
engine.registerPhase('PHASE-DEMO-FIXES', 'Live Demo Readiness & UI/Auth Polish');
engine.registerBatch('BATCH-DEMO-01', 'PHASE-DEMO-FIXES', 'Mobile UI, Chat Media & Backend Resilience', 'APPROVED_EXECUTION');

// Register tasks for Batch DEMO-01
engine.registerTask({
  id: 'TASK-DEMO-01',
  batchId: 'BATCH-DEMO-01',
  title: 'Active Users Avatar Image Rendering',
  description: 'Replace raw Text URL rendering with Image component in Active Users Modal in app/(tabs)/index.tsx',
  agentRole: 'orchestrator-react-native'
});

engine.registerTask({
  id: 'TASK-DEMO-02',
  batchId: 'BATCH-DEMO-01',
  title: 'Broken Image Fallback & Error State in Chat',
  description: 'Add error handling and broken-image placeholder card in app/(tabs)/chats/[chatId].tsx',
  agentRole: 'orchestrator-react-native'
});

engine.registerTask({
  id: 'TASK-DEMO-03',
  batchId: 'BATCH-DEMO-01',
  title: 'Inverted Date Badge Header Order',
  description: 'Re-order date badge component in inverted FlatList so date renders above messages in app/(tabs)/chats/[chatId].tsx',
  agentRole: 'orchestrator-react-native',
  dependencies: ['TASK-DEMO-02']
});

engine.registerTask({
  id: 'TASK-DEMO-04',
  batchId: 'BATCH-DEMO-01',
  title: 'Contact Info Media Extraction Filter',
  description: 'Expand media messages filter to include fileUrl and attachments in src/components/chat/ChatProfilePanel.tsx',
  agentRole: 'orchestrator-react-native'
});

engine.registerTask({
  id: 'TASK-DEMO-05',
  batchId: 'BATCH-DEMO-01',
  title: 'Login Keyboard Avoiding & Eye Toggle Spacing',
  description: 'Add scroll padding and align password toggle eye icon in app/(auth)/login.tsx',
  agentRole: 'orchestrator-react-native'
});

engine.registerTask({
  id: 'TASK-DEMO-06',
  batchId: 'BATCH-DEMO-01',
  title: 'Display Name Login Match & Sandbox OTP Hint',
  description: 'Support login by display name in authController.js and add sandbox OTP toast hint in app/(auth)/login.tsx',
  agentRole: 'orchestrator-backend'
});

engine.registerTask({
  id: 'TASK-DEMO-07',
  batchId: 'BATCH-DEMO-01',
  title: 'Two-Pass QA Verification & Build Pre-flight',
  description: 'Run TypeScript compiler and verify build environment readiness',
  agentRole: 'orchestrator-qa',
  dependencies: ['TASK-DEMO-01', 'TASK-DEMO-03', 'TASK-DEMO-04', 'TASK-DEMO-05', 'TASK-DEMO-06']
});

console.log('Batch DEMO-01 tasks successfully registered in SQLite DAG.');

