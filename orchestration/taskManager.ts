/**
 * Task Manager - Handles task lifecycle, dependencies, and state
 */

import { Task, TaskStatus, Priority, SubTask, Artifact, TaskLog } from './types';
import { v4 as uuidv4 } from 'uuid';

export class TaskManager {
  private tasks: Map<string, Task> = new Map();
  private taskIndex: Map<string, string[]> = new Map();

  createTasksFromSubtasks(priorityTaskId: string, subtasks: SubTask[]): Task[] {
    const tasks: Task[] = [];
    for (const subtask of subtasks) {
      const task: Task = {
        id: uuidv4(),
        priorityTaskId,
        subtaskId: subtask.id,
        title: subtask.title,
        description: subtask.description,
        type: subtask.type,
        status: 'pending',
        priority: this.inferPriority(priorityTaskId),
        createdAt: new Date(),
        updatedAt: new Date(),
        retryCount: 0,
        maxRetries: 3,
        dependencies: subtask.dependencies,
        blockers: [],
        verification: subtask.verification,
        artifacts: [],
        logs: [],
        metadata: { subtaskEstimatedMinutes: subtask.estimatedMinutes }
      };
      this.tasks.set(task.id, task);
      tasks.push(task);
    }
    this.taskIndex.set(priorityTaskId, tasks.map(t => t.id));
    return tasks;
  }

  private inferPriority(priorityTaskId: string): Priority {
    if (priorityTaskId.includes('P0')) return 'P0';
    if (priorityTaskId.includes('P1')) return 'P1';
    if (priorityTaskId.includes('P2')) return 'P2';
    return 'P3';
  }

  getTask(id: string): Task | undefined { return this.tasks.get(id); }

  getTasksByPriorityTask(priorityTaskId: string): Task[] {
    const ids = this.taskIndex.get(priorityTaskId) || [];
    return ids.map(id => this.tasks.get(id)).filter(Boolean) as Task[];
  }

  getAllTasks(): Task[] { return Array.from(this.tasks.values()); }

  getTasksByStatus(status: TaskStatus): Task[] {
    return this.getAllTasks().filter(t => t.status === status);
  }

  getReadyTasks(): Task[] {
    return this.getAllTasks().filter(t => 
      t.status === 'pending' && this.areDependenciesMet(t.id)
    );
  }

  private areDependenciesMet(taskId: string): boolean {
    const task = this.tasks.get(taskId);
    if (!task) return false;
    return task.dependencies.every(depId => {
      const depTask = this.tasks.get(depId);
      return depTask?.status === 'completed';
    });
  }

  updateTaskStatus(id: string, status: TaskStatus): boolean {
    const task = this.tasks.get(id);
    if (!task) return false;
    task.status = status;
    task.updatedAt = new Date();
    if (status === 'in_progress' && !task.startedAt) task.startedAt = new Date();
    if (status === 'completed') task.completedAt = new Date();
    if (status === 'retrying') task.retryCount++;
    this.addLog(id, 'info', `Status changed to ${status}`);
    return true;
  }

  assignTask(taskId: string, agentId: string): boolean {
    const task = this.tasks.get(taskId);
    if (!task) return false;
    task.assignedAgentId = agentId;
    task.status = 'assigned';
    task.updatedAt = new Date();
    this.addLog(taskId, 'info', `Assigned to agent ${agentId}`);
    return true;
  }

  addArtifact(taskId: string, artifact: Omit<Artifact, 'id' | 'createdAt'>): Artifact | null {
    const task = this.tasks.get(taskId);
    if (!task) return null;
    const newArtifact: Artifact = { ...artifact, id: uuidv4(), createdAt: new Date() };
    task.artifacts.push(newArtifact);
    task.updatedAt = new Date();
    this.addLog(taskId, 'info', `Artifact added: ${artifact.path}`);
    return newArtifact;
  }

  addLog(taskId: string, level: TaskLog['level'], message: string, agentId?: string, metadata?: Record<string, any>): void {
    const task = this.tasks.get(taskId);
    if (!task) return;
    task.logs.push({ timestamp: new Date(), level, message, agentId, metadata });
  }

  getTaskProgress(priorityTaskId: string) {
    const tasks = this.getTasksByPriorityTask(priorityTaskId);
    const total = tasks.length;
    const completed = tasks.filter(t => t.status === 'completed').length;
    const inProgress = tasks.filter(t => t.status === 'in_progress').length;
    const failed = tasks.filter(t => t.status === 'failed').length;
    return { total, completed, inProgress, failed, percentage: total > 0 ? Math.round((completed / total) * 100) : 0 };
  }

  getOverallProgress() {
    const tasks = this.getAllTasks();
    const total = tasks.length;
    const completed = tasks.filter(t => t.status === 'completed').length;
    return { total, completed, percentage: total > 0 ? Math.round((completed / total) * 100) : 0 };
  }

  canRetry(taskId: string): boolean {
    const task = this.tasks.get(taskId);
    return task ? task.retryCount < task.maxRetries && task.status === 'failed' : false;
  }

  resetForRetry(taskId: string): boolean {
    const task = this.tasks.get(taskId);
    if (!task || !this.canRetry(taskId)) return false;
    task.status = 'retrying';
    task.updatedAt = new Date();
    this.addLog(taskId, 'info', `Retry attempt ${task.retryCount + 1}/${task.maxRetries}`);
    return true;
  }

  addBlocker(taskId: string, blocker: string): void {
    const task = this.tasks.get(taskId);
    if (!task) return;
    if (!task.blockers.includes(blocker)) {
      task.blockers.push(blocker);
      task.status = 'blocked';
      task.updatedAt = new Date();
      this.addLog(taskId, 'warn', `Blocked: ${blocker}`);
    }
  }

  removeBlocker(taskId: string, blocker: string): void {
    const task = this.tasks.get(taskId);
    if (!task) return;
    task.blockers = task.blockers.filter(b => b !== blocker);
    if (task.blockers.length === 0 && task.status === 'blocked') task.status = 'pending';
    task.updatedAt = new Date();
  }
}
