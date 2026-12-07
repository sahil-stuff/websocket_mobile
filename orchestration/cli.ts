// Conductor Engine & Autonomous AI Team CLI
import fs from 'fs';
import { TaskEngine } from './taskEngine';
import { WorkspaceManager } from './workspaceManager';
import { verifyMainTreeIntegrity } from './gitSafety';
import { getDatabase } from './db';
import { ROLE_REGISTRY } from './roleRegistry';
import { discoverPlans } from './plansDiscovery';
import { TeamRunner } from './teamRunner';
import { AgentExecutionAdapter } from './agentAdapter';
import { AutonomousConductor } from './autonomousConductor';
import { CommandCenterServer } from './commandCenterServer';

const args = process.argv.slice(2);
const command = args[0];

function getArgValue(flag: string, positionalIndex?: number): string | undefined {
  const idx = args.indexOf(flag);
  if (idx !== -1 && args[idx + 1] && !args[idx + 1].startsWith('--')) {
    return args[idx + 1];
  }
  if (positionalIndex !== undefined && args[positionalIndex] && !args[positionalIndex].startsWith('--')) {
    return args[positionalIndex];
  }
  return undefined;
}

const db = getDatabase();
const engine = new TaskEngine(db);
const workspaceMgr = new WorkspaceManager();
const runner = new TeamRunner(db, workspaceMgr);
const adapter = new AgentExecutionAdapter(db, runner);
const conductor = new AutonomousConductor(db, workspaceMgr);

try {
  switch (command) {
    case 'status': {
      const batchId = args[1] || 'BATCH-04B';
      const status = engine.getBatchStatus(batchId);
      console.log(JSON.stringify({ status: 'SUCCESS', batchId, data: status }));
      break;
    }

    case 'next-task': {
      const batchId = args[1] || 'BATCH-04B';
      const task = engine.getNextReadyTask(batchId);
      console.log(JSON.stringify({ status: 'SUCCESS', batchId, task }));
      break;
    }

    case 'verify-safety': {
      const result = verifyMainTreeIntegrity();
      console.log(JSON.stringify({ status: 'SUCCESS', data: result }));
      break;
    }

    case 'create-workspace': {
      const taskId = args[1];
      const repoRoot = args[2];
      if (!taskId) throw new Error('Missing taskId');
      const wsPath = workspaceMgr.createWorktree(taskId, repoRoot);
      engine.updateTaskState(taskId, 'IN_PROGRESS', { workspacePath: wsPath });
      runner.setLifecycleStage(taskId, 'IMPLEMENT');
      console.log(JSON.stringify({ status: 'SUCCESS', taskId, workspacePath: wsPath }));
      break;
    }

    case 'export-patch': {
      const taskId = args[1];
      const wsPath = args[2];
      if (!taskId || !wsPath) throw new Error('Missing taskId or wsPath');
      const patchResult = workspaceMgr.exportPatch(taskId, wsPath);
      engine.updateTaskState(taskId, 'TESTING', { patchPath: patchResult.patchPath });
      runner.setLifecycleStage(taskId, 'TEST');
      console.log(JSON.stringify({ status: 'SUCCESS', taskId, data: patchResult }));
      break;
    }

    case 'complete-task': {
      const taskId = args[1];
      if (!taskId) throw new Error('Missing taskId');
      const result = runner.completeTaskWithGates(taskId);
      if (!result.completed) {
        console.log(JSON.stringify({ status: 'GATE_BLOCKED', taskId, gates: result.gates }));
        process.exit(1);
      }
      console.log(JSON.stringify({ status: 'SUCCESS', taskId, state: 'COMPLETED', gates: result.gates }));
      break;
    }

    case 'discover': {
      const plansDir = args[1];
      const report = discoverPlans({ plansDir, db });
      console.log(JSON.stringify({
        status: 'SUCCESS',
        documentsScanned: report.documentsScanned,
        changedDocuments: report.changedDocuments.length,
        milestonesDiscovered: report.milestonesDiscovered.length,
        conflictsOrGaps: report.conflictsOrGaps,
      }));
      break;
    }

    case 'roadmap': {
      const rows = db.prepare(`
        SELECT b.id as batch_id, t.id as task_id, t.state, t.agent_role, t.retry_count,
               m.lifecycle_stage, m.source_doc, m.needs_reassessment
        FROM tasks t
        JOIN batches b ON t.batch_id = b.id
        LEFT JOIN task_metadata m ON t.id = m.task_id
        ORDER BY b.id, t.created_at
      `).all();
      console.log(JSON.stringify({ status: 'SUCCESS', total: rows.length, tasks: rows }));
      break;
    }

    case 'assignments': {
      const rows = db.prepare(`
        SELECT id, batch_id, title, agent_role, state, workspace_path
        FROM tasks WHERE state IN ('ASSIGNED', 'IN_PROGRESS', 'TESTING', 'REVIEWING')
      `).all();
      console.log(JSON.stringify({ status: 'SUCCESS', assignments: rows }));
      break;
    }

    case 'agents': {
      console.log(JSON.stringify({ status: 'SUCCESS', roles: Object.values(ROLE_REGISTRY).map((r) => ({ id: r.id, title: r.title, permissions: r.permissions })) }));
      break;
    }

    case 'queues': {
      const batchId = args[1];
      const rows = batchId
        ? db.prepare("SELECT id, batch_id, title, agent_role, state FROM tasks WHERE batch_id = ? AND state IN ('READY', 'PENDING')").all(batchId)
        : db.prepare("SELECT id, batch_id, title, agent_role, state FROM tasks WHERE state IN ('READY', 'PENDING')").all();
      console.log(JSON.stringify({ status: 'SUCCESS', queue: rows }));
      break;
    }

    case 'blocked': {
      const rows = db.prepare(`
        SELECT t.id, t.title, t.state, b.decision_id, b.question, b.status
        FROM tasks t
        LEFT JOIN blockers_decisions b ON t.id = b.task_id AND b.status = 'OPEN'
        WHERE t.state = 'BLOCKED' OR b.status = 'OPEN'
      `).all();
      console.log(JSON.stringify({ status: 'SUCCESS', blocked: rows }));
      break;
    }

    case 'failed-tests': {
      const rows = db.prepare('SELECT * FROM test_reports WHERE passed = 0 ORDER BY id DESC').all();
      console.log(JSON.stringify({ status: 'SUCCESS', failedTests: rows }));
      break;
    }

    case 'pending-reviews': {
      const rows = db.prepare(`
        SELECT t.id, t.title, t.state, m.lifecycle_stage, m.requires_design_review, m.requires_security_review
        FROM tasks t
        LEFT JOIN task_metadata m ON t.id = m.task_id
        WHERE t.state IN ('TESTING', 'REVIEWING') OR m.lifecycle_stage = 'INDEPENDENT_REVIEW'
      `).all();
      console.log(JSON.stringify({ status: 'SUCCESS', pendingReviews: rows }));
      break;
    }

    case 'integrations': {
      const rows = db.prepare('SELECT * FROM integration_history ORDER BY id DESC').all();
      console.log(JSON.stringify({ status: 'SUCCESS', integrations: rows }));
      break;
    }

    case 'history': {
      const taskId = args[1];
      const executions = taskId
        ? db.prepare('SELECT * FROM agent_executions WHERE task_id = ? ORDER BY id ASC').all(taskId)
        : db.prepare('SELECT * FROM agent_executions ORDER BY id DESC LIMIT 50').all();
      console.log(JSON.stringify({ status: 'SUCCESS', executions }));
      break;
    }

    case 'gate-status': {
      const taskId = args[1];
      if (!taskId) throw new Error('Missing taskId');
      console.log(JSON.stringify({ status: 'SUCCESS', taskId, gates: runner.evaluateGates(taskId) }));
      break;
    }

    case 'dispatch': {
      const taskId = getArgValue('--task', 1);
      const roleId = getArgValue('--role', 2) as any;
      const stage = (getArgValue('--stage', 3) || 'IMPLEMENT') as any;
      if (!taskId || !roleId) throw new Error('Usage: dispatch <taskId> <roleId> [stage] (or --task --role --stage)');
      const packet = adapter.prepareDispatch({ taskId, roleId, stage });
      console.log(JSON.stringify({ status: 'SUCCESS', packet }));
      break;
    }

    case 'complete-dispatch': {
      const jsonArg = getArgValue('--json', 1);
      const fileArg = getArgValue('--file');
      const raw = fileArg ? fs.readFileSync(fileArg, 'utf8') : jsonArg;
      if (!raw) throw new Error('Usage: complete-dispatch <json> | --file <path>');
      const res = adapter.completeDispatch(JSON.parse(raw));
      console.log(JSON.stringify({ status: 'SUCCESS', ...res }));
      break;
    }

    case 'next-eligible': {
      const task = conductor.selectNextEligibleTask();
      console.log(JSON.stringify({ status: 'SUCCESS', task }));
      break;
    }

    case 'step': {
      const taskId = getArgValue('--task', 1);
      const directive = conductor.stepTask(taskId);
      console.log(JSON.stringify({ status: 'SUCCESS', directive }));
      break;
    }

    case 'submit-result': {
      const jsonArg = getArgValue('--json', 1);
      const fileArg = getArgValue('--file');
      const raw = fileArg ? fs.readFileSync(fileArg, 'utf8') : jsonArg;
      if (!raw) throw new Error('Usage: submit-result <json> | --file <path>');
      const directive = conductor.submitResult(JSON.parse(raw));
      console.log(JSON.stringify({ status: 'SUCCESS', directive }));
      break;
    }

    case 'cleanup-workspace': {
      const taskId = getArgValue('--task', 1);
      if (!taskId) throw new Error('Missing taskId');
      const task = db.prepare('SELECT workspace_path FROM tasks WHERE id = ?').get(taskId) as { workspace_path: string | null } | undefined;
      const meta = db.prepare('SELECT repo_root FROM task_metadata WHERE task_id = ?').get(taskId) as { repo_root: string } | undefined;
      if (task?.workspace_path) {
        workspaceMgr.removeWorktree(task.workspace_path, meta?.repo_root);
        db.prepare('UPDATE tasks SET workspace_path = NULL, updated_at = ? WHERE id = ?').run(Date.now(), taskId);
      }
      console.log(JSON.stringify({ status: 'SUCCESS', taskId, cleaned: Boolean(task?.workspace_path) }));
      break;
    }

    case 'recover-stale': {
      const recovered = adapter.recoverInterruptedExecutions();
      console.log(JSON.stringify({ status: 'SUCCESS', recovered }));
      break;
    }

    case 'command-center': {
      const port = Number(getArgValue('--port', 1) || process.env.ASTRA_COMMAND_PORT || 4545);
      const srv = new CommandCenterServer(db);
      srv.start(port).then(({ port: boundPort, host }) => {
        console.log(JSON.stringify({ status: 'COMMAND_CENTER_RUNNING', url: `http://${host}:${boundPort}` }));
      });
      break;
    }

    default:
      console.log(JSON.stringify({ status: 'ERROR', message: `Unknown command ${command}` }));
      break;
  }
} catch (err: any) {
  console.log(JSON.stringify({ status: 'ERROR', error: err.message, stack: err.stack }));
  process.exit(1);
}
