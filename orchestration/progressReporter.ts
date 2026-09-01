/**
 * Progress Reporter - Generates progress reports and dashboards
 */

import { ProgressReport, BlockerReport, Task, TaskStatus, Priority, Assignment, Agent } from './types';

export class ProgressReporter {
  private tasks: Task[] = [];
  private assignments: Assignment[] = [];
  private agents: Agent[] = [];

  updateData(tasks: Task[], assignments: Assignment[], agents: Agent[]): void {
    this.tasks = tasks;
    this.assignments = assignments;
    this.agents = agents;
  }

  generateReport(): ProgressReport {
    const now = new Date();
    return {
      timestamp: now,
      overallProgress: this.calculateOverallProgress(),
      byPriority: this.calculateByPriority(),
      byCategory: this.calculateByCategory(),
      byAgent: this.calculateByAgent(),
      criticalPath: this.identifyCriticalPath(),
      blockers: this.identifyBlockers(),
      estimates: this.calculateEstimates()
    };
  }

  private calculateOverallProgress(): number {
    if (this.tasks.length === 0) return 0;
    const completed = this.tasks.filter(t => t.status === 'completed').length;
    return Math.round((completed / this.tasks.length) * 100);
  }

  private calculateByPriority(): Record<Priority, { total: number; completed: number; inProgress: number; failed: number }> {
    const priorities: Priority[] = ['P0', 'P1', 'P2', 'P3'];
    const result: Record<Priority, { total: number; completed: number; inProgress: number; failed: number }> = {
      P0: { total: 0, completed: 0, inProgress: 0, failed: 0 },
      P1: { total: 0, completed: 0, inProgress: 0, failed: 0 },
      P2: { total: 0, completed: 0, inProgress: 0, failed: 0 },
      P3: { total: 0, completed: 0, inProgress: 0, failed: 0 }
    };
    for (const task of this.tasks) {
      const p = task.priority;
      result[p].total++;
      if (task.status === 'completed') result[p].completed++;
      else if (task.status === 'in_progress') result[p].inProgress++;
      else if (task.status === 'failed') result[p].failed++;
    }
    return result;
  }

  private calculateByCategory(): Record<string, { total: number; completed: number; parity: number }> {
    const categories: Record<string, { total: number; completed: number; parity: number }> = {};
    for (const task of this.tasks) {
      const category = task.metadata?.category || task.priorityTaskId;
      if (!categories[category]) categories[category] = { total: 0, completed: 0, parity: 0 };
      categories[category].total++;
      if (task.status === 'completed') categories[category].completed++;
    }
    for (const cat of Object.keys(categories)) {
      const c = categories[cat];
      c.parity = c.total > 0 ? Math.round((c.completed / c.total) * 100) : 0;
    }
    return categories;
  }

  private calculateByAgent(): Record<string, { assigned: number; completed: number; failed: number; utilization: number }> {
    const result: Record<string, { assigned: number; completed: number; failed: number; utilization: number }> = {};
    for (const agent of this.agents) {
      const agentAssignments = this.assignments.filter(a => a.agentId === agent.id);
      result[agent.id] = {
        assigned: agentAssignments.length,
        completed: agentAssignments.filter(a => a.status === 'completed').length,
        failed: agentAssignments.filter(a => a.status === 'failed').length,
        utilization: agent.maxConcurrentTasks > 0 ? Math.round((agent.currentTasks.length / agent.maxConcurrentTasks) * 100) : 0
      };
    }
    return result;
  }

  private identifyCriticalPath(): string[] {
    const taskMap = new Map(this.tasks.map(t => [t.id, t]));
    const visited = new Set<string>();
    const criticalPath: string[] = [];
    const findLongestPath = (taskId: string, path: string[]): string[] => {
      if (visited.has(taskId)) return path;
      visited.add(taskId);
      const task = taskMap.get(taskId);
      if (!task) return path;
      const newPath = [...path, taskId];
      let longest = newPath;
      for (const depId of task.dependencies) {
        const depPath = findLongestPath(depId, newPath);
        if (depPath.length > longest.length) longest = depPath;
      }
      return longest;
    };
    for (const task of this.tasks) {
      if (task.status !== 'completed') {
        const path = findLongestPath(task.id, []);
        if (path.length > criticalPath.length) { criticalPath.length = 0; criticalPath.push(...path); }
      }
    }
    return criticalPath;
  }

  private identifyBlockers(): BlockerReport[] {
    const blockers: BlockerReport[] = [];
    for (const task of this.tasks) {
      if (task.status === 'blocked' && task.blockers.length > 0) {
        for (const blocker of task.blockers) {
          blockers.push({
            taskId: task.id, taskTitle: task.title,
            blockerType: this.classifyBlocker(blocker),
            description: blocker,
            severity: this.calculateBlockerSeverity(task),
            since: task.updatedAt
          });
        }
      }
    }
    return blockers.sort((a, b) => this.severityWeight(b.severity) - this.severityWeight(a.severity));
  }

  private classifyBlocker(blocker: string): BlockerReport['blockerType'] {
    const lower = blocker.toLowerCase();
    if (lower.includes('depend') || lower.includes('wait') || lower.includes('block')) return 'dependency';
    if (lower.includes('resource') || lower.includes('agent') || lower.includes('capacity')) return 'resource';
    if (lower.includes('technical') || lower.includes('error') || lower.includes('bug') || lower.includes('fail')) return 'technical';
    return 'external';
  }

  private calculateBlockerSeverity(task: Task): BlockerReport['severity'] {
    if (task.priority === 'P0') return 'critical';
    if (task.priority === 'P1') return 'high';
    if (task.priority === 'P2') return 'medium';
    return 'low';
  }

  private severityWeight(severity: BlockerReport['severity']): number {
    return { critical: 4, high: 3, medium: 2, low: 1 }[severity];
  }

  private calculateEstimates(): ProgressReport['estimates'] {
    const incompleteTasks = this.tasks.filter(t => t.status !== 'completed');
    const remainingMinutes = incompleteTasks.reduce((sum, t) => sum + (t.metadata?.subtaskEstimatedMinutes || 60), 0);
    const remainingHours = remainingMinutes / 60;
    const estimatedCompletion = new Date(Date.now() + remainingHours * 60 * 60 * 1000);
    const completedCount = this.tasks.filter(t => t.status === 'completed').length;
    const totalCount = this.tasks.length;
    const completionRate = totalCount > 0 ? completedCount / totalCount : 0;
    const blockerCount = this.identifyBlockers().length;
    const confidence = Math.max(0.1, Math.min(0.95, completionRate * 0.8 + (1 - blockerCount * 0.1) * 0.2));
    return { remainingHours: Math.round(remainingHours * 10) / 10, estimatedCompletion, confidence: Math.round(confidence * 100) / 100 };
  }

  generateMarkdownReport(report: ProgressReport): string {
    const lines = [
      '# Orchestration Progress Report',
      `Generated: ${report.timestamp.toISOString()}`, '',
      `## Overall Progress: ${report.overallProgress}%`, '',
      '## By Priority',
      '| Priority | Total | Completed | In Progress | Failed |',
      '|----------|-------|-----------|-------------|--------|'
    ];
    for (const [priority, data] of Object.entries(report.byPriority)) {
      lines.push(`| ${priority} | ${data.total} | ${data.completed} | ${data.inProgress} | ${data.failed} |`);
    }
    lines.push('', '## By Category');
    for (const [category, data] of Object.entries(report.byCategory)) {
      lines.push(`- **${category}**: ${data.completed}/${data.total} (${data.parity}%)`);
    }
    lines.push('', '## By Agent');
    for (const [agentId, data] of Object.entries(report.byAgent)) {
      lines.push(`- **${agentId}**: ${data.assigned} assigned, ${data.completed} completed, ${data.failed} failed (${data.utilization}% utilized)`);
    }
    if (report.criticalPath.length > 0) {
      lines.push('', '## Critical Path');
      for (const taskId of report.criticalPath) {
        const task = this.tasks.find(t => t.id === taskId);
        if (task) lines.push(`- ${task.title} (${task.id})`);
      }
    }
    if (report.blockers.length > 0) {
      lines.push('', '## Blockers');
      for (const blocker of report.blockers) {
        lines.push(`- **[${blocker.severity.toUpperCase()}]** ${blocker.taskTitle}: ${blocker.description}`);
      }
    }
    lines.push('', '## Estimates');
    lines.push(`- Remaining Hours: ${report.estimates.remainingHours}`);
    lines.push(`- Estimated Completion: ${report.estimates.estimatedCompletion.toISOString()}`);
    lines.push(`- Confidence: ${Math.round(report.estimates.confidence * 100)}%`);
    return lines.join('\n');
  }
}
