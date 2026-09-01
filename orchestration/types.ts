/**
 * Autonomous Agent Orchestration System - Types
 * Source of Truth: backend_to_mobile_roadmap.md
 */

export type Priority = 'P0' | 'P1' | 'P2' | 'P3';
export type TaskStatus = 'pending' | 'assigned' | 'in_progress' | 'blocked' | 'completed' | 'failed' | 'retrying';
export type AgentRole = 'planner' | 'implementer' | 'reviewer' | 'tester' | 'integrator';

export interface SourceOfTruth {
  version: string;
  generatedAt: string;
  categories: Category[];
  priorityMatrix: PriorityTask[];
  criticalGaps: CriticalGap[];
}

export interface Category {
  name: string;
  backendRoutes: string[];
  mobileStatus: string;
  actualParity: number;
  verified: boolean;
  gaps: string[];
  missingEndpoints: string[];
  missingSocketEvents: string[];
  missingScreens: string[];
}

export interface PriorityTask {
  priority: Priority;
  category: string;
  description: string;
  effort: 'Low' | 'Medium' | 'High';
  impact: 'Low' | 'Medium' | 'High' | 'Critical';
  blockers: string[];
  dependencies: string[];
  estimatedHours: number;
  subtasks: SubTask[];
}

export interface SubTask {
  id: string;
  title: string;
  description: string;
  type: 'code' | 'config' | 'test' | 'docs' | 'integration';
  estimatedMinutes: number;
  dependencies: string[];
  verification: string;
}

export interface CriticalGap {
  category: string;
  claimedParity: string;
  actualParity: string;
  issues: string[];
  requiredActions: string[];
}

export interface Agent {
  id: string;
  name: string;
  role: AgentRole;
  capabilities: string[];
  maxConcurrentTasks: number;
  currentTasks: string[];
  status: 'idle' | 'busy' | 'offline' | 'error';
  performance: AgentPerformance;
}

export interface AgentPerformance {
  tasksCompleted: number;
  tasksFailed: number;
  averageCompletionTime: number;
  successRate: number;
  lastActive: Date;
}

export interface Task {
  id: string;
  priorityTaskId: string;
  subtaskId: string;
  title: string;
  description: string;
  type: SubTask['type'];
  status: TaskStatus;
  priority: Priority;
  assignedAgentId?: string;
  createdAt: Date;
  updatedAt: Date;
  startedAt?: Date;
  completedAt?: Date;
  retryCount: number;
  maxRetries: number;
  dependencies: string[];
  blockers: string[];
  verification: string;
  artifacts: Artifact[];
  logs: TaskLog[];
  metadata: Record<string, any>;
}

export interface Artifact {
  id: string;
  type: 'file' | 'test' | 'doc' | 'config' | 'build';
  path: string;
  description: string;
  createdAt: Date;
  verified: boolean;
}

export interface TaskLog {
  timestamp: Date;
  level: 'info' | 'warn' | 'error' | 'debug';
  message: string;
  agentId?: string;
  metadata?: Record<string, any>;
}

export interface RetryPolicy {
  maxRetries: number;
  baseDelay: number;
  maxDelay: number;
  backoffMultiplier: number;
  retryableErrors: string[];
  nonRetryableErrors: string[];
}

export interface Assignment {
  id: string;
  taskId: string;
  agentId: string;
  assignedAt: Date;
  startedAt?: Date;
  completedAt?: Date;
  status: 'assigned' | 'accepted' | 'rejected' | 'completed' | 'failed' | 'reassigned';
  agentFeedback?: string;
  reviewerId?: string;
  reviewedAt?: Date;
  reviewStatus?: 'pending' | 'approved' | 'rejected' | 'changes_requested';
}

export interface ProgressReport {
  timestamp: Date;
  overallProgress: number;
  byPriority: Record<Priority, { total: number; completed: number; inProgress: number; failed: number }>;
  byCategory: Record<string, { total: number; completed: number; parity: number }>;
  byAgent: Record<string, { assigned: number; completed: number; failed: number; utilization: number }>;
  criticalPath: string[];
  blockers: BlockerReport[];
  estimates: {
    remainingHours: number;
    estimatedCompletion: Date;
    confidence: number;
  };
}

export interface BlockerReport {
  taskId: string;
  taskTitle: string;
  blockerType: 'dependency' | 'resource' | 'technical' | 'external';
  description: string;
  severity: 'low' | 'medium' | 'high' | 'critical';
  since: Date;
  resolvedAt?: Date;
}

export interface SystemConfig {
  sourceOfTruthPath: string;
  outputDir: string;
  maxConcurrentAgents: number;
  defaultRetryPolicy: RetryPolicy;
  reportingInterval: number;
  checkpointInterval: number;
  autoAssign: boolean;
  requireReview: boolean;
  notificationWebhooks: string[];
}

export const DEFAULT_RETRY_POLICY: RetryPolicy = {
  maxRetries: 3,
  baseDelay: 5000,
  maxDelay: 300000,
  backoffMultiplier: 2,
  retryableErrors: ['TIMEOUT', 'NETWORK_ERROR', 'TRANSIENT_FAILURE', 'BUILD_ERROR'],
  nonRetryableErrors: ['COMPILATION_ERROR', 'TYPE_ERROR', 'MISSING_DEPENDENCY', 'CONFIG_ERROR']
};

export const DEFAULT_CONFIG: SystemConfig = {
  sourceOfTruthPath: '/home/shahid/projects/WebSocket-Mobile/backend_to_mobile_roadmap.md',
  outputDir: '/home/shahid/projects/WebSocket-Mobile/orchestration/output',
  maxConcurrentAgents: 5,
  defaultRetryPolicy: DEFAULT_RETRY_POLICY,
  reportingInterval: 30000,
  checkpointInterval: 60000,
  autoAssign: true,
  requireReview: true,
  notificationWebhooks: []
};