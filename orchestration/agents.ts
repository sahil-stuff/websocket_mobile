/**
 * Base Agent Class - Abstract base for all agent types
 */

import { Agent, AgentRole, AgentPerformance, Task, TaskStatus, Assignment } from './types';
import { v4 as uuidv4 } from 'uuid';

export abstract class BaseAgent {
  public readonly id: string;
  public readonly name: string;
  public readonly role: AgentRole;
  public readonly capabilities: string[];
  public readonly maxConcurrentTasks: number;
  public currentTasks: string[] = [];
  public status: 'idle' | 'busy' | 'offline' | 'error' = 'idle';
  public performance: AgentPerformance = {
    tasksCompleted: 0,
    tasksFailed: 0,
    averageCompletionTime: 0,
    successRate: 1.0,
    lastActive: new Date()
  };

  protected constructor(
    name: string,
    role: AgentRole,
    capabilities: string[],
    maxConcurrentTasks: number = 2
  ) {
    this.id = uuidv4();
    this.name = name;
    this.role = role;
    this.capabilities = capabilities;
    this.maxConcurrentTasks = maxConcurrentTasks;
  }

  canAcceptTask(task: Task): boolean {
    if (this.currentTasks.length >= this.maxConcurrentTasks) return false;
    if (this.status !== 'idle' && this.status !== 'busy') return false;
    return this.hasRequiredCapabilities(task);
  }

  protected hasRequiredCapabilities(task: Task): boolean { return true; }

  async acceptTask(task: Task): Promise<Assignment> {
    this.currentTasks.push(task.id);
    this.status = 'busy';
    this.performance.lastActive = new Date();
    return { id: uuidv4(), taskId: task.id, agentId: this.id, assignedAt: new Date(), startedAt: new Date(), status: 'accepted' };
  }

  async executeTask(task: Task): Promise<{ success: boolean; artifacts: any[]; error?: string }> {
    this.performance.lastActive = new Date();
    try {
      const result = await this.doExecute(task);
      this.onTaskSuccess(task);
      return { success: true, artifacts: result.artifacts || [] };
    } catch (error) {
      this.onTaskFailure(task, error as Error);
      return { success: false, artifacts: [], error: (error as Error).message };
    }
  }

  protected abstract doExecute(task: Task): Promise<{ artifacts?: any[] }>;

  protected onTaskSuccess(task: Task): void {
    this.currentTasks = this.currentTasks.filter(id => id !== task.id);
    this.performance.tasksCompleted++;
    this.updateSuccessRate();
    this.status = this.currentTasks.length === 0 ? 'idle' : 'busy';
  }

  protected onTaskFailure(task: Task, error: Error): void {
    this.currentTasks = this.currentTasks.filter(id => id !== task.id);
    this.performance.tasksFailed++;
    this.updateSuccessRate();
    this.status = this.currentTasks.length === 0 ? 'idle' : 'busy';
  }

  private updateSuccessRate(): void {
    const total = this.performance.tasksCompleted + this.performance.tasksFailed;
    this.performance.successRate = total > 0 ? this.performance.tasksCompleted / total : 1.0;
  }

  async rejectTask(taskId: string, reason: string): Promise<void> {
    this.currentTasks = this.currentTasks.filter(id => id !== taskId);
    if (this.currentTasks.length === 0) this.status = 'idle';
  }

  getStatus() {
    return { id: this.id, name: this.name, role: this.role, status: this.status, currentTasks: this.currentTasks.length, performance: this.performance };
  }
}

// Specialized Agent Implementations

export class PlannerAgent extends BaseAgent {
  constructor() {
    super('Planner Agent', 'planner', ['task-decomposition', 'dependency-analysis', 'estimation', 'scheduling'], 3);
  }
  protected hasRequiredCapabilities(task: Task): boolean { return task.type === 'config' || task.type === 'docs'; }
  protected async doExecute(task: Task) {
    await new Promise(resolve => setTimeout(resolve, 1000));
    return { artifacts: [{ type: 'doc', path: `docs/plans/${task.subtaskId}.md`, description: `Plan for ${task.title}` }] };
  }
}

export class ImplementerAgent extends BaseAgent {
  constructor(specialization: string = 'fullstack') {
    super(`Implementer Agent (${specialization})`, 'implementer', ['typescript', 'react-native', 'expo', 'redux', 'socket.io', 'webrtc', 'native-modules'], 2);
  }
  protected hasRequiredCapabilities(task: Task): boolean { return task.type === 'code' || task.type === 'integration'; }
  protected async doExecute(task: Task) {
    await new Promise(resolve => setTimeout(resolve, 2000));
    return { artifacts: [{ type: 'file', path: `src/${task.subtaskId}.tsx`, description: `Implementation of ${task.title}` }] };
  }
}

export class ReviewerAgent extends BaseAgent {
  constructor() {
    super('Reviewer Agent', 'reviewer', ['code-review', 'architecture-review', 'security-audit', 'performance-analysis', 'best-practices'], 3);
  }
  protected hasRequiredCapabilities(task: Task): boolean { return task.type === 'code' || task.type === 'integration'; }
  protected async doExecute(task: Task) {
    await new Promise(resolve => setTimeout(resolve, 500));
    return { artifacts: [{ type: 'doc', path: `reviews/${task.subtaskId}-review.md`, description: `Review for ${task.title}` }] };
  }
}

export class TesterAgent extends BaseAgent {
  constructor() {
    super('Tester Agent', 'tester', ['unit-testing', 'integration-testing', 'e2e-testing', 'manual-testing', 'automation', 'jest', 'detox'], 2);
  }
  protected hasRequiredCapabilities(task: Task): boolean { return task.type === 'test'; }
  protected async doExecute(task: Task) {
    await new Promise(resolve => setTimeout(resolve, 1500));
    return { artifacts: [{ type: 'test', path: `tests/${task.subtaskId}.test.ts`, description: `Tests for ${task.title}` }] };
  }
}

export class IntegratorAgent extends BaseAgent {
  constructor() {
    super('Integrator Agent', 'integrator', ['ci-cd', 'build-systems', 'deployment', 'environment-setup', 'dependency-management', 'release-management'], 1);
  }
  protected hasRequiredCapabilities(task: Task): boolean { return task.type === 'integration' || task.type === 'config'; }
  protected async doExecute(task: Task) {
    await new Promise(resolve => setTimeout(resolve, 1000));
    return { artifacts: [{ type: 'config', path: `config/${task.subtaskId}.config.js`, description: `Integration config for ${task.title}` }] };
  }
}
