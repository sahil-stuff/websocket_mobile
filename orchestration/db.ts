// Database schema definitions and migrations for the WebSocket-Mobile Multi-Agent Orchestrator
import Database from 'better-sqlite3';
import path from 'path';
import fs from 'fs';

export const DB_PATH = path.resolve(process.cwd(), '.orchestrator/orchestrator.db');

export function getDatabase(customPath?: string): Database.Database {
  const targetPath = customPath || DB_PATH;
  const dbDir = path.dirname(targetPath);
  if (!fs.existsSync(dbDir)) {
    fs.mkdirSync(dbDir, { recursive: true });
  }

  const db = new Database(targetPath);
  db.pragma('journal_mode = WAL');
  db.pragma('synchronous = NORMAL');
  db.pragma('foreign_keys = ON');
  db.pragma('busy_timeout = 5000');

  runMigrations(db);
  return db;
}

export function runMigrations(db: Database.Database): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      applied_at INTEGER NOT NULL,
      description TEXT NOT NULL
    );
  `);

  const currentVersionRow = db.prepare('SELECT MAX(version) as max_version FROM schema_migrations').get() as { max_version: number | null };
  const currentVersion = currentVersionRow?.max_version || 0;

  if (currentVersion < 1) {
    const migration1 = db.transaction(() => {
      db.exec(`
        -- Phases table
        CREATE TABLE IF NOT EXISTS phases (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          status TEXT NOT NULL CHECK(status IN ('PENDING', 'ACTIVE', 'COMPLETED', 'BLOCKED')),
          created_at INTEGER NOT NULL,
          completed_at INTEGER
        );

        -- Batches table
        CREATE TABLE IF NOT EXISTS batches (
          id TEXT PRIMARY KEY,
          phase_id TEXT NOT NULL REFERENCES phases(id),
          title TEXT NOT NULL,
          operating_mode TEXT NOT NULL CHECK(operating_mode IN ('PLANNING_AUDIT', 'APPROVED_EXECUTION')),
          lifecycle_state TEXT NOT NULL CHECK(lifecycle_state IN (
            'AUDIT', 'PLAN', 'IMPLEMENT', 'TEST', 'REVIEW', 'INTEGRATE', 'VERIFY', 'COMMIT', 'COMPLETED', 'HALTED'
          )),
          created_at INTEGER NOT NULL,
          updated_at INTEGER NOT NULL
        );

        -- Tasks table (DAG Nodes)
        CREATE TABLE IF NOT EXISTS tasks (
          id TEXT PRIMARY KEY,
          batch_id TEXT NOT NULL REFERENCES batches(id),
          title TEXT NOT NULL,
          description TEXT NOT NULL,
          agent_role TEXT NOT NULL,
          state TEXT NOT NULL CHECK(state IN (
            'PENDING', 'READY', 'ASSIGNED', 'IN_PROGRESS', 
            'TESTING', 'REVIEWING', 'VERIFIED', 'INTEGRATED', 
            'COMPLETED', 'FAILED', 'BLOCKED', 'SUSPENDED'
          )),
          dispatch_nonce TEXT,
          retry_count INTEGER NOT NULL DEFAULT 0,
          max_retries INTEGER NOT NULL DEFAULT 2,
          assigned_subagent_id TEXT,
          workspace_path TEXT,
          patch_path TEXT,
          created_at INTEGER NOT NULL,
          updated_at INTEGER NOT NULL
        );

        -- Task Dependencies table (DAG Edges)
        CREATE TABLE IF NOT EXISTS task_dependencies (
          task_id TEXT NOT NULL REFERENCES tasks(id),
          depends_on_task_id TEXT NOT NULL REFERENCES tasks(id),
          PRIMARY KEY (task_id, depends_on_task_id)
        );

        -- File Locks (Mutex Registry)
        CREATE TABLE IF NOT EXISTS file_locks (
          file_path TEXT PRIMARY KEY,
          task_id TEXT NOT NULL REFERENCES tasks(id),
          agent_role TEXT NOT NULL,
          acquired_at INTEGER NOT NULL,
          heartbeat_at INTEGER NOT NULL
        );

        -- Token Challenges
        CREATE TABLE IF NOT EXISTS token_challenges (
          token TEXT PRIMARY KEY,
          batch_id TEXT NOT NULL REFERENCES batches(id),
          task_id TEXT,
          gate_type TEXT NOT NULL,
          digest TEXT NOT NULL,
          created_at INTEGER NOT NULL,
          expires_at INTEGER NOT NULL,
          consumed_at INTEGER
        );

        -- Governance Event Log
        CREATE TABLE IF NOT EXISTS governance_events (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          batch_id TEXT NOT NULL,
          task_id TEXT,
          event_type TEXT NOT NULL,
          actor TEXT NOT NULL,
          payload_json TEXT NOT NULL,
          timestamp INTEGER NOT NULL
        );
      `);

      db.prepare('INSERT INTO schema_migrations (version, applied_at, description) VALUES (?, ?, ?)')
        .run(1, Date.now(), 'Initial orchestrator core schema');
    });
    migration1();
  }

  if (currentVersion < 2) {
    const migration2 = db.transaction(() => {
      db.exec(`
        -- Plan documents registry for change detection
        CREATE TABLE IF NOT EXISTS plan_documents (
          file_path TEXT PRIMARY KEY,
          sha256 TEXT NOT NULL,
          milestone_ids_json TEXT NOT NULL,
          last_scanned_at INTEGER NOT NULL
        );

        -- Extended milestone, source, and lifecycle metadata per task
        CREATE TABLE IF NOT EXISTS task_metadata (
          task_id TEXT PRIMARY KEY REFERENCES tasks(id),
          milestone_id TEXT NOT NULL,
          source_doc TEXT NOT NULL,
          source_section TEXT NOT NULL,
          repo_root TEXT NOT NULL,
          lifecycle_stage TEXT NOT NULL DEFAULT 'DISCOVER',
          priority INTEGER NOT NULL DEFAULT 50,
          risk_level TEXT NOT NULL DEFAULT 'MEDIUM',
          acceptance_criteria_json TEXT NOT NULL DEFAULT '[]',
          target_files_json TEXT NOT NULL DEFAULT '[]',
          requires_design_review INTEGER NOT NULL DEFAULT 0,
          requires_security_review INTEGER NOT NULL DEFAULT 0,
          needs_reassessment INTEGER NOT NULL DEFAULT 0
        );

        -- Persistent agent execution attempts (inputs/outputs)
        CREATE TABLE IF NOT EXISTS agent_executions (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          task_id TEXT NOT NULL REFERENCES tasks(id),
          attempt_no INTEGER NOT NULL,
          role_id TEXT NOT NULL,
          executor_type TEXT NOT NULL CHECK(executor_type IN ('role-isolated', 'subagent')),
          stage TEXT NOT NULL,
          input_json TEXT NOT NULL,
          output_json TEXT NOT NULL,
          status TEXT NOT NULL CHECK(status IN ('RUNNING', 'SUCCEEDED', 'FAILED')),
          started_at INTEGER NOT NULL,
          finished_at INTEGER
        );

        -- Design artifacts
        CREATE TABLE IF NOT EXISTS design_artifacts (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          task_id TEXT NOT NULL REFERENCES tasks(id),
          role_id TEXT NOT NULL,
          artifact_type TEXT NOT NULL,
          summary TEXT NOT NULL,
          artifact_path TEXT,
          created_at INTEGER NOT NULL
        );

        -- Independent QA test reports
        CREATE TABLE IF NOT EXISTS test_reports (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          task_id TEXT NOT NULL REFERENCES tasks(id),
          attempt_no INTEGER NOT NULL,
          qa_role TEXT NOT NULL,
          command TEXT NOT NULL,
          passed INTEGER NOT NULL,
          total_cases INTEGER NOT NULL DEFAULT 0,
          failed_cases INTEGER NOT NULL DEFAULT 0,
          output_summary TEXT NOT NULL,
          created_at INTEGER NOT NULL
        );

        -- Independent review findings (PLAN, DESIGN, CODE, SECURITY)
        CREATE TABLE IF NOT EXISTS review_findings (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          task_id TEXT NOT NULL REFERENCES tasks(id),
          attempt_no INTEGER NOT NULL,
          reviewer_role TEXT NOT NULL,
          gate_type TEXT NOT NULL CHECK(gate_type IN ('PLAN', 'DESIGN', 'CODE', 'SECURITY')),
          verdict TEXT NOT NULL CHECK(verdict IN ('APPROVED', 'CHANGES_REQUESTED')),
          findings_json TEXT NOT NULL,
          created_at INTEGER NOT NULL
        );

        -- Controlled patch integration history
        CREATE TABLE IF NOT EXISTS integration_history (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          task_id TEXT NOT NULL REFERENCES tasks(id),
          repo_root TEXT NOT NULL,
          patch_path TEXT NOT NULL,
          files_changed_json TEXT NOT NULL,
          integrated_by TEXT NOT NULL,
          status TEXT NOT NULL CHECK(status IN ('APPLIED', 'FAILED', 'ROLLED_BACK')),
          created_at INTEGER NOT NULL
        );

        -- Explicit blockers and product/architecture decisions
        CREATE TABLE IF NOT EXISTS blockers_decisions (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          task_id TEXT NOT NULL REFERENCES tasks(id),
          decision_id TEXT NOT NULL,
          question TEXT NOT NULL,
          status TEXT NOT NULL CHECK(status IN ('OPEN', 'RESOLVED')),
          resolution TEXT,
          created_at INTEGER NOT NULL,
          resolved_at INTEGER
        );
      `);

      db.prepare('INSERT INTO schema_migrations (version, applied_at, description) VALUES (?, ?, ?)')
        .run(2, Date.now(), 'Autonomous engineering team memory, gates, and plans discovery tables');
    });
    migration2();
  }

  if (currentVersion < 3) {
    const migration3 = db.transaction(() => {
      db.exec(`
        -- Persistent orchestrator control state (survives restarts)
        CREATE TABLE IF NOT EXISTS orchestrator_control (
          id INTEGER PRIMARY KEY CHECK(id = 1),
          mode TEXT NOT NULL CHECK(mode IN ('RUNNING', 'PAUSED', 'STOP_AFTER_CURRENT')) DEFAULT 'RUNNING',
          active_task_id TEXT,
          updated_at INTEGER NOT NULL,
          updated_by TEXT NOT NULL DEFAULT 'system'
        );

        INSERT OR IGNORE INTO orchestrator_control (id, mode, active_task_id, updated_at, updated_by)
        VALUES (1, 'RUNNING', NULL, ${Date.now()}, 'system');
      `);

      db.prepare('INSERT INTO schema_migrations (version, applied_at, description) VALUES (?, ?, ?)')
        .run(3, Date.now(), 'Persistent orchestrator control state for Command Center');
    });
    migration3();
  }

  if (currentVersion < 4) {
    const migration4 = db.transaction(() => {
      const now = Date.now();
      db.exec(`
        -- Persistent specialist role configuration (enable/disable, instructions, skill assignments)
        CREATE TABLE IF NOT EXISTS role_configs (
          role_id TEXT PRIMARY KEY,
          enabled INTEGER NOT NULL DEFAULT 1,
          custom_instructions TEXT,
          assigned_skills_json TEXT NOT NULL DEFAULT '[]',
          updated_at INTEGER NOT NULL,
          updated_by TEXT NOT NULL DEFAULT 'system'
        );

        -- Discovered skills registry (must be APPROVED before assignment/execution)
        CREATE TABLE IF NOT EXISTS skills_registry (
          skill_id TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          source_type TEXT NOT NULL,
          source_path TEXT NOT NULL,
          version TEXT NOT NULL DEFAULT 'local',
          description TEXT NOT NULL DEFAULT '',
          enabled INTEGER NOT NULL DEFAULT 0,
          security_status TEXT NOT NULL CHECK(security_status IN ('UNREVIEWED', 'APPROVED', 'REJECTED')) DEFAULT 'UNREVIEWED',
          reviewed_by TEXT,
          reviewed_at INTEGER,
          project_scope TEXT NOT NULL DEFAULT 'ALL',
          discovered_at INTEGER NOT NULL
        );

        -- Persistent workflow & governance policy consumed by AutonomousConductor
        CREATE TABLE IF NOT EXISTS workflow_settings (
          id INTEGER PRIMARY KEY CHECK(id = 1),
          autonomy_mode TEXT NOT NULL CHECK(autonomy_mode IN ('SUPERVISED', 'AUTONOMOUS', 'STRICT_GATED')) DEFAULT 'AUTONOMOUS',
          max_retries INTEGER NOT NULL DEFAULT 2,
          default_timeout_ms INTEGER NOT NULL DEFAULT 120000,
          max_concurrent_tasks INTEGER NOT NULL DEFAULT 1,
          require_code_review INTEGER NOT NULL DEFAULT 1,
          require_qa INTEGER NOT NULL DEFAULT 1,
          require_regression INTEGER NOT NULL DEFAULT 1,
          enforce_worktree_isolation INTEGER NOT NULL DEFAULT 1,
          git_safety_no_commit_push INTEGER NOT NULL DEFAULT 1,
          updated_at INTEGER NOT NULL,
          updated_by TEXT NOT NULL DEFAULT 'system'
        );

        INSERT OR IGNORE INTO workflow_settings (
          id, autonomy_mode, max_retries, default_timeout_ms, max_concurrent_tasks,
          require_code_review, require_qa, require_regression, enforce_worktree_isolation,
          git_safety_no_commit_push, updated_at, updated_by
        ) VALUES (1, 'AUTONOMOUS', 2, 120000, 1, 1, 1, 1, 1, 1, ${now}, 'system');

        -- Saved Command Center overview views
        CREATE TABLE IF NOT EXISTS dashboard_views (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          config_json TEXT NOT NULL,
          created_at INTEGER NOT NULL
        );
      `);

      db.prepare('INSERT INTO schema_migrations (version, applied_at, description) VALUES (?, ?, ?)')
        .run(4, now, 'Role configs, skills registry with security review, workflow settings, and saved views');
    });
    migration4();
  }

  if (currentVersion < 5) {
    const migration5 = db.transaction(() => {
      const now = Date.now();
      db.exec(`
        -- Persisted Orchestrator Engineering Manager decisions (separate from specialist agent logs)
        CREATE TABLE IF NOT EXISTS orchestrator_decisions (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          task_id TEXT,
          decision_type TEXT NOT NULL CHECK(decision_type IN (
            'TASK_SELECTED', 'ELIGIBILITY_EVALUATED', 'SPECIALIST_ASSIGNED',
            'RETRY_TRIGGERED', 'PAUSED_OR_BLOCKED', 'DIRTY_OVERLAP_DETECTED',
            'DIFF_POLICY_REJECTED', 'ROLE_DISABLED_BLOCKED', 'EXECUTION_COMPLETED'
          )),
          summary TEXT NOT NULL,
          reason TEXT NOT NULL,
          details_json TEXT NOT NULL DEFAULT '{}',
          actor TEXT NOT NULL DEFAULT 'autonomous_conductor',
          created_at INTEGER NOT NULL
        );

        CREATE INDEX IF NOT EXISTS idx_orch_decisions_task ON orchestrator_decisions(task_id, created_at DESC);
      `);

      // Seed P5 task_metadata from authoritative 05_roadmap_verification.md Section 6 if P5 exists
      const p5Exists = db.prepare("SELECT id FROM tasks WHERE id = 'P5'").get();
      if (p5Exists) {
        db.prepare(`
          INSERT OR IGNORE INTO task_metadata (
            task_id, milestone_id, source_doc, source_section, repo_root,
            lifecycle_stage, priority, risk_level, acceptance_criteria_json,
            target_files_json, requires_design_review, requires_security_review, needs_reassessment
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
          'P5',
          'P5',
          '/home/shahid/projects/WebSocket-Mobile/astra_plans/delivery/05_roadmap_verification.md',
          '6. Phase 5: Testing, Performance and Release',
          '/home/shahid/projects/WebSocket-Mobile',
          'DISCOVER',
          10,
          'HIGH',
          JSON.stringify(['Focused backend, web, 3D, mobile tsc, and Playwright checks pass; functional/adversarial matrix and physical-device/browser performance budgets verified']),
          JSON.stringify(['/home/shahid/projects/WebSocket-Mobile/tests/e2e/alive-map.spec.js']),
          0,
          1,
          0
        );
      }

      db.prepare('INSERT INTO schema_migrations (version, applied_at, description) VALUES (?, ?, ?)')
        .run(5, now, 'Persisted orchestrator decision history and P5 plan metadata');
    });
    migration5();
  }

  if (currentVersion < 6) {
    const migration6 = db.transaction(() => {
      const now = Date.now();
      db.exec(`
        -- Explicit, task-scoped authorization for protected lockfile updates (default deny)
        CREATE TABLE IF NOT EXISTS protected_path_authorizations (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          task_id TEXT NOT NULL REFERENCES tasks(id),
          allowed_path TEXT NOT NULL,
          authorized_by TEXT NOT NULL,
          reason TEXT NOT NULL,
          created_at INTEGER NOT NULL,
          UNIQUE(task_id, allowed_path)
        );
      `);

      db.prepare('INSERT INTO schema_migrations (version, applied_at, description) VALUES (?, ?, ?)')
        .run(6, now, 'Task-scoped protected path authorizations');
    });
    migration6();
  }

  if (currentVersion < 7) {
    const migration7 = db.transaction(() => {
      const now = Date.now();

      // 1. Additive columns on agent_executions & test_reports (no misleading default for historical rows)
      const execCols = (db.prepare('PRAGMA table_info(agent_executions)').all() as { name: string }[]).map((c) => c.name);
      if (!execCols.includes('dispatch_state')) {
        db.exec('ALTER TABLE agent_executions ADD COLUMN dispatch_state TEXT');
      }
      if (!execCols.includes('host_conversation_id')) {
        db.exec('ALTER TABLE agent_executions ADD COLUMN host_conversation_id TEXT');
      }
      if (!execCols.includes('cancellation_state')) {
        db.exec("ALTER TABLE agent_executions ADD COLUMN cancellation_state TEXT NOT NULL DEFAULT 'NONE'");
      }

      const testCols = (db.prepare('PRAGMA table_info(test_reports)').all() as { name: string }[]).map((c) => c.name);
      if (!testCols.includes('git_commit_sha')) {
        db.exec('ALTER TABLE test_reports ADD COLUMN git_commit_sha TEXT');
      }
      if (!testCols.includes('target_files_sha256')) {
        db.exec('ALTER TABLE test_reports ADD COLUMN target_files_sha256 TEXT');
      }

      // 2. Accurate historical backfill without rewriting execution outcomes
      db.exec(`
        UPDATE agent_executions
        SET
          host_conversation_id = COALESCE(host_conversation_id, json_extract(output_json, '$.agentConversationId')),
          dispatch_state = CASE
            WHEN status = 'SUCCEEDED' THEN 'COMPLETED'
            WHEN status = 'FAILED' THEN 'FAILED'
            WHEN status = 'RUNNING' AND json_extract(output_json, '$.agentConversationId') IS NOT NULL THEN 'AWAITING_RESULT'
            WHEN status = 'RUNNING' THEN 'AWAITING_HOST_DISPATCH'
            ELSE 'HISTORICAL_UNTRACKED'
          END
        WHERE dispatch_state IS NULL;
      `);

      // 3. Safe orchestrator_decisions rebuild with expanded CHECK constraint
      const preCount = (db.prepare('SELECT COUNT(*) as cnt FROM orchestrator_decisions').get() as { cnt: number }).cnt;
      db.exec(`
        CREATE TABLE orchestrator_decisions_v7 (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          task_id TEXT,
          decision_type TEXT NOT NULL CHECK(decision_type IN (
            'TASK_SELECTED', 'ELIGIBILITY_EVALUATED', 'SPECIALIST_ASSIGNED',
            'RETRY_TRIGGERED', 'PAUSED_OR_BLOCKED', 'DIRTY_OVERLAP_DETECTED',
            'DIFF_POLICY_REJECTED', 'ROLE_DISABLED_BLOCKED', 'EXECUTION_COMPLETED',
            'TASK_CANCELLED', 'CANCELLATION_CONFIRMED', 'CANCELLATION_QUARANTINED',
            'PRIORITY_CHANGED', 'SPECIALIST_REASSIGNED', 'PHASE_EXECUTION_TRIGGERED'
          )),
          summary TEXT NOT NULL,
          reason TEXT NOT NULL,
          details_json TEXT NOT NULL DEFAULT '{}',
          actor TEXT NOT NULL DEFAULT 'autonomous_conductor',
          created_at INTEGER NOT NULL
        );

        INSERT INTO orchestrator_decisions_v7 (id, task_id, decision_type, summary, reason, details_json, actor, created_at)
        SELECT id, task_id, decision_type, summary, reason, details_json, actor, created_at
        FROM orchestrator_decisions;
      `);
      const postCount = (db.prepare('SELECT COUNT(*) as cnt FROM orchestrator_decisions_v7').get() as { cnt: number }).cnt;
      if (postCount !== preCount) {
        throw new Error(`MIGRATION_V7_ROW_MISMATCH: expected ${preCount}, got ${postCount}`);
      }
      db.exec(`
        DROP TABLE orchestrator_decisions;
        ALTER TABLE orchestrator_decisions_v7 RENAME TO orchestrator_decisions;
        CREATE INDEX IF NOT EXISTS idx_orch_decisions_task ON orchestrator_decisions(task_id, created_at DESC);
      `);

      db.prepare('INSERT INTO schema_migrations (version, applied_at, description) VALUES (?, ?, ?)')
        .run(7, now, 'Execution lifecycle states, cancellation/quarantine support, and expanded decision types');
    });
    migration7();
  }

  if (currentVersion < 8) {
    const migration8 = db.transaction(() => {
      const now = Date.now();

      // 1. Additive columns on task_metadata, agent_executions, and test_reports
      const metaCols = (db.prepare('PRAGMA table_info(task_metadata)').all() as { name: string }[]).map((c) => c.name);
      if (!metaCols.includes('requires_physical_device')) {
        db.exec('ALTER TABLE task_metadata ADD COLUMN requires_physical_device INTEGER NOT NULL DEFAULT 0');
      }

      const execCols = (db.prepare('PRAGMA table_info(agent_executions)').all() as { name: string }[]).map((c) => c.name);
      if (!execCols.includes('deadline_at')) {
        db.exec('ALTER TABLE agent_executions ADD COLUMN deadline_at INTEGER');
      }
      if (!execCols.includes('recovery_reason')) {
        db.exec('ALTER TABLE agent_executions ADD COLUMN recovery_reason TEXT');
      }

      const testCols = (db.prepare('PRAGMA table_info(test_reports)').all() as { name: string }[]).map((c) => c.name);
      if (!testCols.includes('report_kind')) {
        db.exec("ALTER TABLE test_reports ADD COLUMN report_kind TEXT NOT NULL DEFAULT 'QA'");
      }
      if (!testCols.includes('device_evidence_json')) {
        db.exec('ALTER TABLE test_reports ADD COLUMN device_evidence_json TEXT');
      }

      // 2. Host supervisor heartbeat & durable dispatch journal tables
      db.exec(`
        CREATE TABLE IF NOT EXISTS supervisor_heartbeats (
          supervisor_id TEXT PRIMARY KEY,
          status TEXT NOT NULL CHECK(status IN ('ACTIVE', 'STOPPED', 'STALLED')) DEFAULT 'ACTIVE',
          active_conversation_ids_json TEXT NOT NULL DEFAULT '[]',
          pid INTEGER,
          host_info_json TEXT NOT NULL DEFAULT '{}',
          last_heartbeat_at INTEGER NOT NULL,
          created_at INTEGER NOT NULL
        );

        CREATE TABLE IF NOT EXISTS host_dispatch_journal (
          dispatch_nonce TEXT PRIMARY KEY,
          execution_id INTEGER NOT NULL,
          task_id TEXT NOT NULL,
          stage TEXT NOT NULL,
          status TEXT NOT NULL CHECK(status IN ('PRE_LAUNCH', 'LAUNCHED', 'ACKNOWLEDGED', 'COMPLETED', 'RECONCILED_ABSENT', 'QUARANTINED')),
          host_conversation_id TEXT,
          launched_at INTEGER NOT NULL,
          updated_at INTEGER NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_host_journal_exec ON host_dispatch_journal(execution_id);
      `);

      // 3. Safe orchestrator_decisions rebuild with expanded Phase 3 CHECK constraint
      const preCount = (db.prepare('SELECT COUNT(*) as cnt FROM orchestrator_decisions').get() as { cnt: number }).cnt;
      db.exec(`
        CREATE TABLE orchestrator_decisions_v8 (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          task_id TEXT,
          decision_type TEXT NOT NULL CHECK(decision_type IN (
            'TASK_SELECTED', 'ELIGIBILITY_EVALUATED', 'SPECIALIST_ASSIGNED',
            'RETRY_TRIGGERED', 'PAUSED_OR_BLOCKED', 'DIRTY_OVERLAP_DETECTED',
            'DIFF_POLICY_REJECTED', 'ROLE_DISABLED_BLOCKED', 'EXECUTION_COMPLETED',
            'TASK_CANCELLED', 'CANCELLATION_CONFIRMED', 'CANCELLATION_QUARANTINED',
            'PRIORITY_CHANGED', 'SPECIALIST_REASSIGNED', 'PHASE_EXECUTION_TRIGGERED',
            'BATCH_DISPATCHED', 'UNCONFIRMED_HOST_LAUNCH', 'STALE_RECOVERY',
            'PHYSICAL_DEVICE_GATE_BLOCKED', 'EXECUTION_TIMED_OUT'
          )),
          summary TEXT NOT NULL,
          reason TEXT NOT NULL,
          details_json TEXT NOT NULL DEFAULT '{}',
          actor TEXT NOT NULL DEFAULT 'autonomous_conductor',
          created_at INTEGER NOT NULL
        );

        INSERT INTO orchestrator_decisions_v8 (id, task_id, decision_type, summary, reason, details_json, actor, created_at)
        SELECT id, task_id, decision_type, summary, reason, details_json, actor, created_at
        FROM orchestrator_decisions;
      `);
      const postCount = (db.prepare('SELECT COUNT(*) as cnt FROM orchestrator_decisions_v8').get() as { cnt: number }).cnt;
      if (postCount !== preCount) {
        throw new Error(`MIGRATION_V8_ROW_MISMATCH: expected ${preCount}, got ${postCount}`);
      }
      db.exec(`
        DROP TABLE orchestrator_decisions;
        ALTER TABLE orchestrator_decisions_v8 RENAME TO orchestrator_decisions;
        CREATE INDEX IF NOT EXISTS idx_orch_decisions_task ON orchestrator_decisions(task_id, created_at DESC);
      `);

      db.prepare('INSERT INTO schema_migrations (version, applied_at, description) VALUES (?, ?, ?)')
        .run(8, now, 'Phase 3 host supervisor heartbeats, dispatch journal, physical-device gate, and recovery decision types');
    });
    migration8();
  }

  // Additive append-only priority evaluation history (safe across all schema versions)
  db.exec(`
    CREATE TABLE IF NOT EXISTS priority_evaluations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      evaluated_at INTEGER NOT NULL,
      recommended_task_id TEXT,
      ranked_candidates_json TEXT NOT NULL DEFAULT '[]',
      in_flight_json TEXT NOT NULL DEFAULT '[]',
      blocked_and_deferred_json TEXT NOT NULL DEFAULT '[]',
      parallel_opportunities_json TEXT NOT NULL DEFAULT '{}',
      changes_since_previous_json TEXT NOT NULL DEFAULT '[]',
      actor TEXT NOT NULL DEFAULT 'priority_engine'
    );
    CREATE INDEX IF NOT EXISTS idx_priority_eval_time ON priority_evaluations(evaluated_at DESC);
  `);
}

