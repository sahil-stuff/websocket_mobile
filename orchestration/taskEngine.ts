// Deterministic Task & DAG Engine backed by SQLite
import Database from 'better-sqlite3';
import { getDatabase } from './db';

export interface TaskEntity {
  id: string;
  batch_id: string;
  title: string;
  description: string;
  agent_role: string;
  state: 'PENDING' | 'READY' | 'ASSIGNED' | 'IN_PROGRESS' | 'TESTING' | 'REVIEWING' | 'VERIFIED' | 'INTEGRATED' | 'COMPLETED' | 'FAILED' | 'BLOCKED' | 'SUSPENDED';
  dispatch_nonce: string | null;
  retry_count: number;
  max_retries: number;
  assigned_subagent_id: string | null;
  workspace_path: string | null;
  patch_path: string | null;
  created_at: number;
  updated_at: number;
}

export class TaskEngine {
  private db: Database.Database;

  constructor(db?: Database.Database) {
    this.db = db || getDatabase();
  }

  public registerPhase(id: string, name: string): void {
    const existing = this.db.prepare('SELECT id FROM phases WHERE id = ?').get(id);
    if (!existing) {
      this.db.prepare('INSERT INTO phases (id, name, status, created_at) VALUES (?, ?, ?, ?)').run(
        id, name, 'ACTIVE', Date.now()
      );
    }
  }

  public registerBatch(id: string, phaseId: string, title: string, mode: 'PLANNING_AUDIT' | 'APPROVED_EXECUTION'): void {
    const existing = this.db.prepare('SELECT id FROM batches WHERE id = ?').get(id);
    if (!existing) {
      this.db.prepare('INSERT INTO batches (id, phase_id, title, operating_mode, lifecycle_state, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
        .run(id, phaseId, title, mode, 'AUDIT', Date.now(), Date.now());
    }
  }

  public registerTask(task: {
    id: string;
    batchId: string;
    title: string;
    description: string;
    agentRole: string;
    dependencies?: string[];
  }): void {
    const existing = this.db.prepare('SELECT id FROM tasks WHERE id = ?').get(task.id);
    if (!existing) {
      const state = (!task.dependencies || task.dependencies.length === 0) ? 'READY' : 'PENDING';
      this.db.prepare(`
        INSERT INTO tasks (id, batch_id, title, description, agent_role, state, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `).run(task.id, task.batchId, task.title, task.description, task.agentRole, state, Date.now(), Date.now());

      if (task.dependencies) {
        const depStmt = this.db.prepare('INSERT INTO task_dependencies (task_id, depends_on_task_id) VALUES (?, ?)');
        for (const depId of task.dependencies) {
          depStmt.run(task.id, depId);
        }
      }
    }
  }

  public getNextReadyTask(batchId: string): TaskEntity | null {
    // Check pending tasks whose dependencies are completed
    this.refreshPendingTasks(batchId);

    return (this.db.prepare(`
      SELECT * FROM tasks 
      WHERE batch_id = ? AND state = 'READY' AND assigned_subagent_id IS NULL 
      ORDER BY created_at ASC LIMIT 1
    `).get(batchId) as TaskEntity) || null;
  }

  public refreshPendingTasks(batchId: string): void {
    const pendingTasks = this.db.prepare(`
      SELECT t.* FROM tasks t
      WHERE t.batch_id = ? AND t.state = 'PENDING'
    `).all(batchId) as TaskEntity[];

    for (const task of pendingTasks) {
      const unfulfilled = this.db.prepare(`
        SELECT COUNT(*) as count FROM task_dependencies d
        JOIN tasks antecedent ON d.depends_on_task_id = antecedent.id
        WHERE d.task_id = ? AND antecedent.state != 'COMPLETED'
      `).get(task.id) as { count: number };

      if (unfulfilled.count === 0) {
        this.db.prepare('UPDATE tasks SET state = ?, updated_at = ? WHERE id = ?')
          .run('READY', Date.now(), task.id);
      }
    }
  }

  public updateTaskState(taskId: string, newState: TaskEntity['state'], extra?: { subagentId?: string; workspacePath?: string; patchPath?: string }): void {
    let sql = 'UPDATE tasks SET state = ?, updated_at = ?';
    const params: any[] = [newState, Date.now()];

    if (extra?.subagentId !== undefined) {
      sql += ', assigned_subagent_id = ?';
      params.push(extra.subagentId);
    }
    if (extra?.workspacePath !== undefined) {
      sql += ', workspace_path = ?';
      params.push(extra.workspacePath);
    }
    if (extra?.patchPath !== undefined) {
      sql += ', patch_path = ?';
      params.push(extra.patchPath);
    }

    sql += ' WHERE id = ?';
    params.push(taskId);

    this.db.prepare(sql).run(...params);
  }

  public getBatchStatus(batchId: string): { total: number; completed: number; failed: number; inProgress: number; ready: number } {
    const rows = this.db.prepare('SELECT state, COUNT(*) as count FROM tasks WHERE batch_id = ? GROUP BY state').all(batchId) as { state: string; count: number }[];
    const result = { total: 0, completed: 0, failed: 0, inProgress: 0, ready: 0 };
    for (const r of rows) {
      result.total += r.count;
      if (r.state === 'COMPLETED') result.completed += r.count;
      else if (r.state === 'FAILED') result.failed += r.count;
      else if (['ASSIGNED', 'IN_PROGRESS', 'TESTING', 'REVIEWING', 'VERIFIED', 'INTEGRATED'].includes(r.state)) result.inProgress += r.count;
      else if (r.state === 'READY') result.ready += r.count;
    }
    return result;
  }
}

