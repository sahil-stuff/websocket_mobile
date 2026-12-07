/**
 * End-to-End Integration Test for the Upgraded Autonomous Orchestrator
 *
 * Exercises:
 * 1. Plans discovery -> task + dependency + metadata generation
 * 2. Specialist role assignment & file lock enforcement
 * 3. Isolated Git worktree creation
 * 4. Failed QA test -> automatic correction cycle (retry_count = 1)
 * 5. Self-approval rejection + independent code & security review
 * 6. Controlled patch export & integration into target repo
 * 7. Gated completion & full SQLite audit verification
 */

import fs from 'fs';
import path from 'path';
import os from 'os';
import assert from 'assert';
import { execSync } from 'child_process';
import { getDatabase } from './db';
import { discoverPlans } from './plansDiscovery';
import { WorkspaceManager } from './workspaceManager';
import { TeamRunner } from './teamRunner';
import { assertIndependentReviewer } from './roleRegistry';

function runE2E(): void {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'astra-orch-e2e-'));
  const targetRepo = path.join(tmpRoot, 'repo');
  const plansDir = path.join(tmpRoot, 'plans');
  const dbPath = path.join(tmpRoot, 'orch.db');

  try {
    // Setup isolated git repo
    fs.mkdirSync(targetRepo, { recursive: true });
    execSync('git init', { cwd: targetRepo, stdio: 'pipe' });
    execSync('git config user.email "orch@astra.local"', { cwd: targetRepo, stdio: 'pipe' });
    execSync('git config user.name "ASTRA Orchestrator"', { cwd: targetRepo, stdio: 'pipe' });
    fs.mkdirSync(path.join(targetRepo, 'src'), { recursive: true });
    fs.writeFileSync(path.join(targetRepo, 'src/math.js'), 'exports.add = (a, b) => a + b;\n');
    execSync('git add . && git commit -m "init"', { cwd: targetRepo, stdio: 'pipe' });

    // Setup synthetic Plans document
    fs.mkdirSync(plansDir, { recursive: true });
    fs.writeFileSync(
      path.join(plansDir, '05_roadmap.md'),
      `# Test Plan\n\n## 2. Phase 1\n\n| ID | Files and operation | Required work | Exit check |\n|---|---|---|---|\n| P1.01 | NEW W/src/clamp.js | Implement clamp(val, min, max) | clamp(15, 0, 10) === 10 |\n`
    );

    const db = getDatabase(dbPath);
    const wsMgr = new WorkspaceManager(targetRepo);
    const runner = new TeamRunner(db, wsMgr);

    // 1. Discover from Plans
    const discovery = discoverPlans({ plansDir, backendRoot: targetRepo, mobileRoot: targetRepo, db });
    assert.strictEqual(discovery.milestonesDiscovered.length, 1);
    assert.strictEqual(discovery.milestonesDiscovered[0].id, 'P1.01');

    // 2. Verify gate blocks premature completion
    const premature = runner.completeTaskWithGates('P1.01');
    assert.strictEqual(premature.completed, false);
    assert.ok(premature.gates.missingGates.includes('QA_TEST_REPORT'));

    // 3. Assign developer & create isolated worktree + file lock
    const lockRes = runner.acquireFileLocks('P1.01', 'backend_developer', ['src/clamp.js']);
    assert.strictEqual(lockRes.acquired, true);
    const conflictLock = runner.acquireFileLocks('OTHER_TASK', 'backend_developer', ['src/clamp.js']);
    assert.strictEqual(conflictLock.acquired, false);

    const worktreePath = wsMgr.createWorktree('P1.01', targetRepo);
    runner.setLifecycleStage('P1.01', 'IMPLEMENT');

    // 4. Attempt 1: Developer introduces intentional bug
    fs.writeFileSync(
      path.join(worktreePath, 'src/clamp.js'),
      'exports.clamp = (v, min, max) => v;\n'
    );
    runner.recordExecution({
      taskId: 'P1.01',
      attemptNo: 1,
      roleId: 'backend_developer',
      stage: 'IMPLEMENT',
      input: { milestone: 'P1.01' },
      output: { file: 'src/clamp.js' },
      status: 'SUCCEEDED',
    });

    // 5. Independent QA tests Attempt 1 -> FAILS -> automatic correction cycle
    let attempt1Passed = true;
    try {
      execSync(`node -e "const { clamp } = require('./src/clamp.js'); if (clamp(15, 0, 10) !== 10) process.exit(1);"`, {
        cwd: worktreePath,
        stdio: 'pipe',
      });
    } catch {
      attempt1Passed = false;
    }
    assert.strictEqual(attempt1Passed, false);
    runner.recordTestReport({
      taskId: 'P1.01',
      attemptNo: 1,
      command: 'node clamp check',
      passed: false,
      totalCases: 1,
      failedCases: 1,
      outputSummary: 'clamp(15, 0, 10) returned 15 instead of 10',
    });

    const afterFail = db.prepare('SELECT state, retry_count FROM tasks WHERE id = ?').get('P1.01') as any;
    assert.strictEqual(afterFail.state, 'IN_PROGRESS');
    assert.strictEqual(afterFail.retry_count, 1);

    // 6. Attempt 2: Developer fixes bug
    fs.writeFileSync(
      path.join(worktreePath, 'src/clamp.js'),
      'exports.clamp = (v, min, max) => Math.max(min, Math.min(max, v));\n'
    );
    runner.recordExecution({
      taskId: 'P1.01',
      attemptNo: 2,
      roleId: 'backend_developer',
      stage: 'IMPLEMENT',
      input: { correctionRetry: 1 },
      output: { fixed: true },
      status: 'SUCCEEDED',
    });

    // 7. Independent QA tests Attempt 2 -> PASSES
    execSync(`node -e "const { clamp } = require('./src/clamp.js'); if (clamp(15, 0, 10) !== 10 || clamp(-5, 0, 10) !== 0) process.exit(1);"`, {
      cwd: worktreePath,
      stdio: 'pipe',
    });
    runner.recordTestReport({
      taskId: 'P1.01',
      attemptNo: 2,
      command: 'node clamp check',
      passed: true,
      totalCases: 2,
      failedCases: 0,
      outputSummary: '2/2 assertions passed',
    });

    // 8. Self-approval prohibition check + independent code & security review
    assert.throws(() => assertIndependentReviewer('backend_developer', 'backend_developer'), /SELF_APPROVAL_FORBIDDEN/);
    runner.recordReviewFinding({
      taskId: 'P1.01',
      attemptNo: 2,
      reviewerRole: 'code_reviewer',
      gateType: 'CODE',
      verdict: 'APPROVED',
      findings: ['Clean scoped implementation'],
    });
    runner.recordReviewFinding({
      taskId: 'P1.01',
      attemptNo: 2,
      reviewerRole: 'security_auditor',
      gateType: 'SECURITY',
      verdict: 'APPROVED',
      findings: ['Pure math, no security surface'],
    });

    // 9. Export & integrate patch into targetRepo
    const exported = wsMgr.exportPatch('P1.01', worktreePath);
    const integrated = runner.integratePatch('P1.01', exported.patchPath, exported.filesChanged, targetRepo);
    assert.strictEqual(integrated.integrated, true);

    // Verify targetRepo now has working clamp.js
    execSync(`node -e "const { clamp } = require('./src/clamp.js'); if (clamp(15, 0, 10) !== 10) process.exit(1);"`, {
      cwd: targetRepo,
      stdio: 'pipe',
    });

    // 10. Gated completion & SQLite state verification
    const done = runner.completeTaskWithGates('P1.01');
    assert.strictEqual(done.completed, true);

    const finalTask = db.prepare('SELECT state, retry_count FROM tasks WHERE id = ?').get('P1.01') as any;
    const execCount = (db.prepare('SELECT COUNT(*) as c FROM agent_executions WHERE task_id = ?').get('P1.01') as any).c;
    const testCount = (db.prepare('SELECT COUNT(*) as c FROM test_reports WHERE task_id = ?').get('P1.01') as any).c;
    const reviewCount = (db.prepare('SELECT COUNT(*) as c FROM review_findings WHERE task_id = ?').get('P1.01') as any).c;
    const intCount = (db.prepare('SELECT COUNT(*) as c FROM integration_history WHERE task_id = ?').get('P1.01') as any).c;

    assert.strictEqual(finalTask.state, 'COMPLETED');
    assert.strictEqual(finalTask.retry_count, 1);
    assert.strictEqual(execCount, 2);
    assert.strictEqual(testCount, 2);
    assert.strictEqual(reviewCount, 2);
    assert.strictEqual(intCount, 1);

    wsMgr.removeWorktree(worktreePath, targetRepo);
    db.close();

    console.log(JSON.stringify({
      status: 'E2E_PASSED',
      finalState: finalTask.state,
      correctionCycles: finalTask.retry_count,
      agentExecutions: execCount,
      testReports: testCount,
      reviewFindings: reviewCount,
      integrations: intCount,
    }));
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
}

runE2E();

