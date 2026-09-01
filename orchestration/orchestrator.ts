/**
 * Main Orchestrator - Coordinates all agents, tasks, and reporting
 * Source of Truth: backend_to_mobile_roadmap.md
 */

import { SourceOfTruthParser } from './sourceOfTruth';
import { TaskManager } from './taskManager';
import { AssignmentManager } from './assignmentManager';
import { ProgressReporter } from './progressReporter';
import { PlannerAgent, ImplementerAgent, ReviewerAgent, TesterAgent, IntegratorAgent, BaseAgent } from './agents';
import { SourceOfTruth, Task, TaskStatus, Priority, Agent, AgentRole, Assignment, ProgressReport, SystemConfig, DEFAULT_CONFIG } from './types';
import * as fs from 'fs';
import * as path from 'path';

export class Orchestrator {
  private config: SystemConfig;
  private sourceOfTruth: SourceOfTruth | null = null;
  private taskManager: TaskManager;
  private assignmentManager: AssignmentManager;
  private progressReporter: ProgressReporter;
  private agents: BaseAgent[] = [];
  private isRunning: boolean = false;
  private reportInterval: NodeJS.Timeout | null = null;
  private checkpointInterval: NodeJS.Timeout | null = null;

  constructor(config: Partial<SystemConfig> = {}) {
    this.config = { ...DEFAULT_CONFIG, ...config };
    this.taskManager = new TaskManager();
    this.assignmentManager = new AssignmentManager();
    this.progressReporter = new ProgressReporter();
    this.initializeAgents();
  }

  private initializeAgents(): void {
    this.agents = [
      new PlannerAgent(),
      new ImplementerAgent('webrtc'),
      new ImplementerAgent('react-native'),
      new ImplementerAgent('backend-integration'),
      new ReviewerAgent(),
      new TesterAgent(),
      new IntegratorAgent()
    ];
  }

  async initialize(): Promise<void> {
    console.log('[Orchestrator] Initializing...');
    const parser = new SourceOfTruthParser(this.config.sourceOfTruthPath);
    this.sourceOfTruth = await parser.parse();
    console.log(`[Orchestrator] Parsed roadmap v${this.sourceOfTruth.version}`);
    console.log(`[Orchestrator] Found ${this.sourceOfTruth.categories.length} categories`);
    console.log(`[Orchestrator] Found ${this.sourceOfTruth.priorityMatrix.length} priority tasks`);
    console.log(`[Orchestrator] Found ${this.sourceOfTruth.criticalGaps.length} critical gaps`);
    this.createTasksFromRoadmap();
    await fs.promises.mkdir(this.config.outputDir, { recursive: true });
    console.log('[Orchestrator] Initialization complete');
  }

  private createTasksFromRoadmap(): void {
    if (!this.sourceOfTruth) return;
    for (const priorityTask of this.sourceOfTruth.priorityMatrix) {
      const taskId = `${priorityTask.priority}-${priorityTask.category.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
      this.taskManager.createTasksFromSubtasks(taskId, priorityTask.subtasks);
    }
    const totalTasks = this.taskManager.getAllTasks().length;
    console.log(`[Orchestrator] Created ${totalTasks} tasks from roadmap`);
  }

  async start(): Promise<void> {
    if (this.isRunning) return;
    this.isRunning = true;
    console.log('[Orchestrator] Starting orchestration...');
    this.reportInterval = setInterval(() => this.generateAndSaveReport(), this.config.reportingInterval);
    this.checkpointInterval = setInterval(() => this.saveCheckpoint(), this.config.checkpointInterval);
    this.runOrchestrationLoop();
  }

  async stop(): Promise<void> {
    this.isRunning = false;
    if (this.reportInterval) clearInterval(this.reportInterval);
    if (this.checkpointInterval) clearInterval(this.checkpointInterval);
    await this.generateAndSaveReport();
    await this.saveCheckpoint();
    console.log('[Orchestrator] Stopped');
  }

  private async runOrchestrationLoop(): Promise<void> {
    while (this.isRunning) {
      try {
        if (this.config.autoAssign) this.assignReadyTasks();
        this.processAssignedTasks();
        this.handleRetries();
        this.updateProgressReporter();
        if (this.isComplete()) {
          console.log('[Orchestrator] All tasks completed!');
          await this.stop();
          break;
        }
        await new Promise(resolve => setTimeout(resolve, 5000));
      } catch (error) {
        console.error('[Orchestrator] Error in orchestration loop:', error);
        await new Promise(resolve => setTimeout(resolve, 10000));
      }
    }
  }

  private assignReadyTasks(): void {
    const readyTasks = this.taskManager.getReadyTasks();
    for (const task of readyTasks) {
      const agent = this.findBestAgent(task);
      if (!agent) { this.taskManager.addBlocker(task.id, 'No available agent'); continue; }
      if (!agent.canAcceptTask(task)) { this.taskManager.addBlocker(task.id, `Agent ${agent.name} at capacity`); continue; }
      const assignment = this.assignmentManager.createAssignment(task.id, agent.id);
      this.taskManager.assignTask(task.id, agent.id);
      agent.acceptTask(task).then(a => {
        this.assignmentManager.acceptAssignment(a.id);
        this.taskManager.updateTaskStatus(task.id, 'in_progress');
        console.log(`[Orchestrator] Assigned "${task.title}" to ${agent.name}`);
      });
    }
  }

  private findBestAgent(task: Task): BaseAgent | null {
    const capableAgents = this.agents.filter(a => a.canAcceptTask(task));
    if (capableAgents.length === 0) return null;
    capableAgents.sort((a, b) => a.currentTasks.length - b.currentTasks.length);
    if (task.priority === 'P0') capableAgents.sort((a, b) => b.performance.successRate - a.performance.successRate);
    return capableAgents[0];
  }

  private async processAssignedTasks(): Promise<void> {
    const inProgressTasks = this.taskManager.getTasksByStatus('in_progress');
    for (const task of inProgressTasks) {
      if (!task.assignedAgentId) continue;
      const agent = this.agents.find(a => a.id === task.assignedAgentId);
      if (!agent || !agent.currentTasks.includes(task.id)) continue;
      const elapsed = Date.now() - (task.startedAt?.getTime() || Date.now());
      const estimatedMs = (task.metadata?.subtaskEstimatedMinutes || 60) * 60 * 1000;
      if (elapsed > estimatedMs * 0.8 && Math.random() > 0.7) {
        await this.completeTask(task, agent);
      }
    }
  }

  private async completeTask(task: Task, agent: BaseAgent): Promise<void> {
    const result = await agent.executeTask(task);
    if (result.success) {
      this.taskManager.updateTaskStatus(task.id, 'completed');
      const reviewerId = this.config.requireReview ? this.findReviewer()?.id : undefined;
      this.assignmentManager.completeAssignment(this.assignmentManager.getAssignmentByTask(task.id)?.id || '', reviewerId);
      for (const artifact of result.artifacts) this.taskManager.addArtifact(task.id, artifact);
      console.log(`[Orchestrator] Completed: ${task.title}`);
    } else {
      this.taskManager.updateTaskStatus(task.id, 'failed');
      this.assignmentManager.failAssignment(this.assignmentManager.getAssignmentByTask(task.id)?.id || '', result.error || 'Unknown error');
      console.log(`[Orchestrator] Failed: ${task.title} - ${result.error}`);
    }
  }

  private findReviewer(): BaseAgent | null {
    return this.agents.find(a => a.role === 'reviewer' && a.status === 'idle') || null;
  }

  private handleRetries(): void {
    const failedTasks = this.taskManager.getTasksByStatus('failed');
    for (const task of failedTasks) {
      if (this.taskManager.canRetry(task.id)) {
        this.taskManager.resetForRetry(task.id);
        console.log(`[Orchestrator] Retrying task: ${task.title} (attempt ${task.retryCount + 1})`);
      }
    }
  }

  private updateProgressReporter(): void {
    this.progressReporter.updateData(this.taskManager.getAllTasks(), this.assignmentManager.getAllAssignments(), this.agents.map(a => ({ id: a.id, name: a.name, role: a.role, capabilities: a.capabilities, maxConcurrentTasks: a.maxConcurrentTasks, currentTasks: a.currentTasks, status: a.status, performance: a.performance })));
  }

  private isComplete(): boolean {
    const tasks = this.taskManager.getAllTasks();
    return tasks.length > 0 && tasks.every(t => t.status === 'completed');
  }

  async generateAndSaveReport(): Promise<ProgressReport> {
    const report = this.progressReporter.generateReport();
    const markdown = this.progressReporter.generateMarkdownReport(report);
    const reportPath = path.join(this.config.outputDir, `progress-report-${Date.now()}.md`);
    await fs.promises.writeFile(reportPath, markdown);
    console.log(`[Orchestrator] Report saved: ${reportPath}`);
    console.log(`[Orchestrator] Overall Progress: ${report.overallProgress}%`);
    return report;
  }

  async saveCheckpoint(): Promise<void> {
    const checkpoint = { timestamp: new Date().toISOString(), tasks: this.taskManager.getAllTasks(), assignments: this.assignmentManager.getAllAssignments(), agents: this.agents.map(a => a.getStatus()), sourceOfTruthVersion: this.sourceOfTruth?.version };
    const checkpointPath = path.join(this.config.outputDir, `checkpoint-${Date.now()}.json`);
    await fs.promises.writeFile(checkpointPath, JSON.stringify(checkpoint, null, 2));
  }

  getTaskManager(): TaskManager { return this.taskManager; }
  getAssignmentManager(): AssignmentManager { return this.assignmentManager; }
  getProgressReporter(): ProgressReporter { return this.progressReporter; }
  getAgents(): BaseAgent[] { return this.agents; }
  getSourceOfTruth(): SourceOfTruth | null { return this.sourceOfTruth; }

  async manuallyStartTask(taskId: string): Promise<boolean> {
    const task = this.taskManager.getTask(taskId);
    if (!task || task.status !== 'pending') return false;
    const agent = this.findBestAgent(task);
    if (!agent) return false;
    const assignment = this.assignmentManager.createAssignment(task.id, agent.id);
    await agent.acceptTask(task);
    this.assignmentManager.acceptAssignment(assignment.id);
    this.taskManager.assignTask(task.id, agent.id);
    this.taskManager.updateTaskStatus(task.id, 'in_progress');
    return true;
  }

  getSystemStatus(): any {
    const progress = this.taskManager.getOverallProgress();
    return { isRunning: this.isRunning, sourceOfTruthVersion: this.sourceOfTruth?.version, totalTasks: progress.total, completedTasks: progress.completed, overallProgress: progress.percentage, agents: this.agents.map(a => a.getStatus()), criticalGaps: this.sourceOfTruth?.criticalGaps.length || 0 };
  }
}

export async function runOrchestrator(config?: Partial<SystemConfig>): Promise<Orchestrator> {
  const orchestrator = new Orchestrator(config);
  await orchestrator.initialize();
  await orchestrator.start();
  return orchestrator;
}
