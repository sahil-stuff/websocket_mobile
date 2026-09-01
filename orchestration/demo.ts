#!/usr/bin/env ts-node
/**
 * Demo Script - Runs the Autonomous Orchestration System
 * 
 * This demonstrates the complete system:
 * 1. Parses the roadmap as Source of Truth
 * 2. Creates tasks from priority matrix
 * 3. Spawns specialized agents
 * 4. Assigns tasks based on capabilities
 * 5. Tracks progress with retry logic
 * 6. Generates reports
 */

import { Orchestrator } from './orchestrator';
import { TaskManager } from './taskManager';
import { Task } from './types';

async function main() {
  console.log('╔══════════════════════════════════════════════════════════════╗');
  console.log('║  Autonomous Agent Orchestration System                       ║');
  console.log('║  Source of Truth: backend_to_mobile_roadmap.md               ║');
  console.log('╚══════════════════════════════════════════════════════════════╝');
  console.log('');

  // Create orchestrator with demo config (faster intervals)
  const orchestrator = new Orchestrator({
    sourceOfTruthPath: '/home/shahid/projects/WebSocket-Mobile/backend_to_mobile_roadmap.md',
    outputDir: '/home/shahid/projects/WebSocket-Mobile/orchestration/output',
    reportingInterval: 10000,      // 10 seconds for demo
    checkpointInterval: 30000,     // 30 seconds for demo
    autoAssign: true,
    requireReview: false,          // Skip review for demo speed
    maxConcurrentAgents: 7
  });

  try {
    // Initialize - parses roadmap and creates tasks
    await orchestrator.initialize();
    
    console.log('');
    console.log('📊 System Status:');
    console.log(orchestrator.getSystemStatus());
    console.log('');

    // Show task breakdown
    const taskManager: TaskManager = orchestrator.getTaskManager();
    const allTasks: Task[] = taskManager.getAllTasks();
    
    console.log('📋 Tasks Created:');
    const byPriority: Record<string, number> = allTasks.reduce((acc: Record<string, number>, t: Task) => {
      acc[t.priority] = (acc[t.priority] || 0) + 1;
      return acc;
    }, {});
    console.log(byPriority);
    console.log('');

    // Run for demo period
    console.log('🚀 Starting orchestration (demo mode - 60 seconds)...');
    console.log('');
    
    const startPromise = orchestrator.start();
    
    // Run for 60 seconds then stop
    setTimeout(async () => {
      console.log('');
      console.log('⏱️  Demo time complete, generating final report...');
      await orchestrator.stop();
      
      // Show final status
      const finalStatus = orchestrator.getSystemStatus();
      console.log('');
      console.log('📊 Final Status:');
      console.log(finalStatus);
      
      // Generate final report
      const report = orchestrator.getProgressReporter().generateReport();
      console.log('');
      console.log('📄 Final Report Summary:');
      console.log(`   Overall Progress: ${report.overallProgress}%`);
      console.log(`   Remaining Hours: ${report.estimates.remainingHours}`);
      console.log(`   Confidence: ${Math.round(report.estimates.confidence * 100)}%`);
      console.log(`   Blockers: ${report.blockers.length}`);
      
      process.exit(0);
    }, 60000);

    await startPromise;
    
  } catch (error) {
    console.error('❌ Orchestration failed:', error);
    process.exit(1);
  }
}

main();