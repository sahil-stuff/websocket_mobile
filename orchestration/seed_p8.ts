import { TaskEngine } from './taskEngine';
import { getDatabase } from './db';

const engine = new TaskEngine();

// Register Phase 8
engine.registerPhase('PHASE-08', 'Location, Alive Map & Events Optimization');
engine.registerBatch('BATCH-04B', 'PHASE-08', 'Events Identity Navigation', 'APPROVED_EXECUTION');

// Register tasks for Batch 4B
engine.registerTask({
  id: 'TASK-P08-B04B-01',
  batchId: 'BATCH-04B',
  title: 'Canonical Organizer Identity & Attendees Modal',
  description: 'Make event organizer identity navigable with canonical priority (organizer || host || creator) and add attendees modal in app/events/[id].tsx',
  agentRole: 'orchestrator-react-native'
});

engine.registerTask({
  id: 'TASK-P08-B04B-02',
  batchId: 'BATCH-04B',
  title: 'Location Events Host Identity Navigation',
  description: 'Make selected event host/organizer navigable in app/(tabs)/location/events.tsx dismissing modal before route',
  agentRole: 'orchestrator-react-native'
});

engine.registerTask({
  id: 'TASK-P08-B04B-03',
  batchId: 'BATCH-04B',
  title: 'Phase 8 Identity Navigation Regression Tests',
  description: 'Verify 54/54 automated test assertions in tests/test_phase8_identity_navigation.js',
  agentRole: 'orchestrator-qa',
  dependencies: ['TASK-P08-B04B-01', 'TASK-P08-B04B-02']
});

console.log('Batch 4B tasks registered in SQLite DAG.');

