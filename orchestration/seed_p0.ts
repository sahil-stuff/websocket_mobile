import { TaskEngine } from './taskEngine';

const engine = new TaskEngine();

engine.registerPhase('PHASE-P0', 'Application Hardening & P0 Foundation Fixes');
engine.registerBatch('BATCH-P0-MEDIA', 'PHASE-P0', 'Core Media & File Storage Type Integrity', 'APPROVED_EXECUTION');

engine.registerTask({
  id: 'TASK-P0-MEDIA-01',
  batchId: 'BATCH-P0-MEDIA',
  title: 'Export processAndRouteMedia in mediaManager',
  description: 'Export processAndRouteMedia in src/utils/mediaManager.ts to resolve import in src/core/api/uploadMedia.ts',
  agentRole: 'orchestrator-react-native'
});

engine.registerTask({
  id: 'TASK-P0-MEDIA-02',
  batchId: 'BATCH-P0-MEDIA',
  title: 'Fix FileSystem.makeDirectoryAsync options in fileManager',
  description: 'Update makeDirectoryAsync calls in src/core/storage/fileManager.ts to match Expo FileSystem types without recursive option or using correct signature',
  agentRole: 'orchestrator-react-native'
});

console.log('Batch P0-MEDIA registered in SQLite DAG.');

