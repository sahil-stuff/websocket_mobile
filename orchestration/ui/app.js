const state = {
  nav: 'command-center',
  overview: null,
  health: null,
  queue: [],
  pendingDispatches: [],
  activeDispatches: [],
  quarantinedDispatches: [],
  supervisorHealth: null,
  recommendations: null,
  activity: [],
  milestones: [],
  graph: { nodes: [], edges: [] },
  executions: [],
  team: [],
  skills: [],
  workflow: null,
  approvals: { humanApprovals: { blockers: [], unreviewedSkills: [] }, operationalRetries: { failedTasks: [] } },
  decisions: [],
  selectedTaskId: null,
  theme: localStorage.getItem('astra_theme') || 'auto',
};

const NAV_META = {
  'command-center': ['Command Center', 'Live autonomous engineering operations, queue eligibility, and health'],
  'roadmap': ['Roadmap & DAG', 'Interactive milestone dependency graph, progress, and workspace evidence'],
  'executions': ['Agent Workspace & Executions', 'Pending host dispatches, execution history, and structured inspector'],
  'team-skills': ['Team & Skills Studio', 'Specialist roles, permissions, and security-reviewed skills'],
  'workflow-gov': ['Workflow & Governance', 'Execution policy, human approval inbox, retries, and orchestrator decisions'],
};

function escapeHtml(v) {
  return String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function fmtTime(ms) { return ms ? new Date(ms).toLocaleString() : '—'; }
function fmtDur(ms) { return ms == null ? '—' : `${(ms / 1000).toFixed(1)}s`; }

function statusBadgeClass(status) {
  if (['COMPLETED', 'SUCCEEDED', 'APPROVED', 'APPLIED', 'RUNNING', 'REAL_SUBAGENT', 'ELIGIBLE'].includes(status)) return 'badge-ok';
  if (['FAILED', 'CHANGES_REQUESTED', 'BLOCKED', 'REJECTED', 'DISABLED', 'BLOCKED_BY_DECISION', 'FAILED_MAX_RETRIES'].includes(status)) return 'badge-err';
  if (['TESTING', 'REVIEWING', 'IN_PROGRESS', 'STOP_AFTER_CURRENT', 'PAUSED', 'WORKING', 'UNREVIEWED', 'CLI_OR_INTERRUPTED', 'PENDING_HOST_DISPATCH', 'IN_FLIGHT'].includes(status)) return 'badge-warn';
  return 'badge-info';
}

function showToast(msg, isError = false) {
  const el = document.getElementById('toast-banner');
  el.textContent = msg;
  el.className = isError ? 'toast toast-err' : 'toast';
  el.hidden = false;
  setTimeout(() => { el.hidden = true; }, 4500);
}

async function confirmAction(title, message) {
  const dlg = document.getElementById('confirm-dialog');
  document.getElementById('confirm-dialog-title').textContent = title;
  document.getElementById('confirm-dialog-message').textContent = message;
  dlg.returnValue = '';
  dlg.showModal();
  return new Promise((resolve) => {
    dlg.addEventListener('close', () => {
      const ok = dlg.returnValue === 'confirm';
      dlg.returnValue = '';
      resolve(ok);
    }, { once: true });
  });
}

function applyTheme(theme) {
  state.theme = theme;
  localStorage.setItem('astra_theme', theme);
  if (theme === 'auto') document.documentElement.removeAttribute('data-theme');
  else document.documentElement.setAttribute('data-theme', theme);
  document.getElementById('btn-theme').textContent = `Theme: ${theme}`;
}

async function apiJson(url, options) {
  const res = await fetch(url, options);
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
}

function switchNav(navId) {
  state.nav = navId;
  document.querySelectorAll('.nav-item').forEach((b) => {
    b.setAttribute('aria-current', b.dataset.nav === navId ? 'page' : 'false');
  });
  document.querySelectorAll('.view-section').forEach((s) => {
    s.hidden = s.id !== `view-${navId}`;
  });
  const [title, sub] = NAV_META[navId] || ['ASTRA', ''];
  document.getElementById('page-title').textContent = title;
  document.getElementById('page-subtitle').textContent = sub;
}

function renderRecommendationCard() {
  const r = state.recommendations;
  const sub = document.getElementById('recommendation-subtitle');
  const body = document.getElementById('recommendation-body');
  const startBtn = document.getElementById('btn-start-recommended');
  if (!r || !body || !sub) return;

  const rec = r.recommendedNext;
  sub.textContent = `Evaluated ${fmtTime(r.evaluatedAt)} · Eligible: ${r.rankedEligible.length} · In-Flight: ${r.inFlightCount} · Slots: ${r.availableSlots}/${r.maxConcurrentTasks}`;
  if (startBtn) startBtn.disabled = !rec || r.controlMode === 'PAUSED' || r.controlMode === 'STOP_AFTER_CURRENT' || r.availableSlots <= 0;

  const blk = r.blockedAndDeferred || {};
  const blockedSections = [
    ['Human Decisions', blk.humanDecisions || [], 'badge-err'],
    ['Dependencies', blk.dependencies || [], 'badge-warn'],
    ['Role Disabled', blk.roleDisabled || [], 'badge-warn'],
    ['File / Dirty Conflicts', blk.fileAndDirtyConflicts || [], 'badge-warn'],
    ['Quarantined / Cancelling', blk.quarantinedOrCancelling || [], 'badge-err'],
  ];

  const safeParallel = (r.parallelOpportunities?.safeNow || []);
  const theoParallel = (r.parallelOpportunities?.theoretical || []);

  body.innerHTML = `
    <div class="split-grid">
      <div class="compact-item">
        <div class="activity-top">
          <strong>Best Next Milestone (New Work)</strong>
          ${rec ? `<span class="badge badge-ok">Score: ${escapeHtml(rec.score?.totalScore ?? 0)}</span>` : '<span class="badge badge-warn">NONE ELIGIBLE</span>'}
        </div>
        ${rec ? `
          <div style="margin:6px 0;">
            <button type="button" class="link-btn" data-open-task="${escapeHtml(rec.taskId)}"><strong>${escapeHtml(rec.taskId)}</strong> — ${escapeHtml(rec.title)}</button>
          </div>
          <div class="chip-list" style="margin-bottom:6px;">
            <span class="badge badge-info">Role: ${escapeHtml(rec.resolvedRole)}</span>
            <span class="badge ${rec.riskLevel ? 'badge-warn' : ''}">Severity: ${escapeHtml(rec.riskLevel || 'UNKNOWN')}</span>
            <span class="badge">Unblocks: ${escapeHtml(rec.transitiveDependentsCount)} task(s)</span>
            ${rec.requiresPhysicalDevice ? '<span class="badge badge-warn">Physical Device Required</span>' : ''}
          </div>
          <div class="muted" style="margin-bottom:6px;">Deps: ${rec.dependencies.length ? escapeHtml(rec.dependencies.join(', ')) : 'None (unblocked)'}</div>
          <ul class="activity-feed" style="max-height:140px;overflow:auto;">
            ${rec.explanation.map((line) => `<li class="muted">• ${escapeHtml(line)}</li>`).join('')}
          </ul>
          ${rec.unknownInputs.length ? `<div class="muted" style="margin-top:6px;">Unknown inputs (not invented): <code>${escapeHtml(rec.unknownInputs.join(', '))}</code></div>` : ''}
        ` : '<p class="muted" style="margin-top:6px;">No READY milestone passes all dependency, approval, role, lock, and dirty-worktree checks.</p>'}
      </div>

      <div class="compact-item">
        <div class="activity-top">
          <strong>Parallel, In-Flight &amp; Ranked Queue</strong>
          <span class="badge">${escapeHtml(r.rankedEligible.length)} eligible</span>
        </div>
        <div class="muted" style="margin:6px 0;">
          <strong>Already Running (${r.inFlight.length}):</strong>
          ${r.inFlight.length ? r.inFlight.map((i) => `<button type="button" class="link-btn" data-open-task="${escapeHtml(i.taskId)}">${escapeHtml(i.taskId)}</button> (${escapeHtml(i.lifecycleStage)})`).join(', ') : 'None'}
        </div>
        <div class="muted" style="margin-bottom:6px;">
          <strong>Parallel Safe Now:</strong>
          ${safeParallel.length ? safeParallel.map((p) => `<code>${escapeHtml(p.taskIds.join(' + '))}</code> — ${escapeHtml(p.reason)}`).join('; ') : 'None'}
        </div>
        <div class="muted" style="margin-bottom:6px;">
          <strong>Theoretical Parallel:</strong>
          ${theoParallel.length ? theoParallel.map((p) => `<code>${escapeHtml(p.taskIds.join(' + '))}</code> — ${escapeHtml(p.reason)}`).join('; ') : 'None'}
        </div>
        <div class="muted" style="margin-bottom:6px;">
          <strong>Other Ranked Eligible:</strong>
          ${r.rankedEligible.slice(1, 5).map((c) => `<button type="button" class="link-btn" data-open-task="${escapeHtml(c.taskId)}">${escapeHtml(c.taskId)}</button> (${escapeHtml(c.score?.totalScore ?? 0)})`).join(', ') || 'None'}
        </div>
        <div class="muted">
          <strong>Changes Since Last Eval:</strong> ${escapeHtml((r.changesSincePrevious || []).join(' · '))}
        </div>
      </div>
    </div>

    <div class="chip-list" style="margin-top:10px;">
      ${blockedSections.map(([lbl, list, cls]) => `<span class="badge ${list.length ? cls : ''}">${escapeHtml(lbl)}: ${escapeHtml(list.length)}${list.length ? ` (${escapeHtml(list.slice(0, 3).map((x) => `${x.taskId}: ${x.reason}`).join('; '))})` : ''}</span>`).join('')}
    </div>
  `;
}

function renderCommandCenter() {
  const o = state.overview;
  const h = state.health;
  if (!o || !h) return;

  const ctrlBadge = document.getElementById('control-mode-badge');
  ctrlBadge.textContent = `MODE: ${o.control?.mode || 'RUNNING'}`;
  ctrlBadge.className = `badge ${statusBadgeClass(o.control?.mode)}`;

  const sup = state.supervisorHealth;
  const supBadge = document.getElementById('supervisor-badge');
  if (sup && supBadge) {
    supBadge.textContent = `SUPERVISOR: ${sup.status}`;
    supBadge.className = `badge ${sup.status === 'ACTIVE' ? 'badge-ok' : sup.status === 'STALLED' ? 'badge-err' : 'badge-warn'}`;
  }

  // Attention & Pending Host Dispatch Bar
  const att = [];
  for (const b of (state.approvals.humanApprovals?.blockers || [])) {
    att.push(`
      <div class="attention-bar att-err">
        <div><span class="badge badge-err">HUMAN BLOCKER</span> <strong>${escapeHtml(b.task_id)}</strong> (${escapeHtml(b.decision_id)}): ${escapeHtml(b.question)}</div>
        <button type="button" class="btn btn-sm" data-open-task="${escapeHtml(b.task_id)}">Inspect Milestone</button>
      </div>
    `);
  }
  for (const q of state.quarantinedDispatches) {
    att.push(`
      <div class="attention-bar att-err">
        <div><span class="badge badge-err">${escapeHtml(q.cancellationState || 'QUARANTINED')}</span> <strong>${escapeHtml(q.taskId)}</strong> Exec #${escapeHtml(q.executionId)} · ${escapeHtml(q.recoveryReason || 'Uncertain host state')} (locks: ${escapeHtml(q.heldLocksCount || 0)})</div>
        <div class="controls-bar">
          <button type="button" class="btn btn-sm" data-confirm-cancel-exec="${escapeHtml(q.executionId)}">Confirm Terminated</button>
          <button type="button" class="btn btn-sm" data-open-exec="${escapeHtml(q.executionId)}">Inspect</button>
        </div>
      </div>
    `);
  }
  for (const p of state.pendingDispatches) {
    att.push(`
      <div class="attention-bar att-warn">
        <div><span class="badge badge-warn">PENDING HOST DISPATCH</span> <strong>${escapeHtml(p.taskId)}</strong> · ${escapeHtml(p.roleId)} (${escapeHtml(p.stage)}) · Remaining ${escapeHtml(fmtDur(p.remainingMs))}</div>
        <button type="button" class="btn btn-sm" data-open-exec="${escapeHtml(p.executionId)}">Inspect Dispatch</button>
      </div>
    `);
  }
  document.getElementById('attention-bar').innerHTML = att.join('');

  // Health Strip
  const supInfo = sup ? ` · Supervisor: ${sup.status}${sup.lastHeartbeatAt ? ` (${fmtTime(sup.lastHeartbeatAt)})` : ''}` : '';
  document.getElementById('health-origin-summary').textContent =
    `Origins (ASTRA): Real ${h.executionOrigin.realSubagent} · Simulated ${h.executionOrigin.simulated} · CLI/Int ${h.executionOrigin.cliOrInterrupted} (Total ${h.executionOrigin.total})${supInfo}`;
  renderRecommendationCard();
  const cells = [
    ['ASTRA Completed', `${o.completedMilestones} / ${o.astraTotalTasks}`],
    ['VERIFIED (Pre-Gate)', o.verifiedMilestones],
    ['1st-Attempt Pass', `${h.firstAttemptSuccessRate}% (${h.firstAttemptCompleted}/${h.completedAstraCount})`],
    ['Correction Cycles', h.correctionCycles],
    ['QA / Reg Failures', `${h.qaFailures} / ${h.regressionFailures}`],
    ['Avg Exec Duration', fmtDur(h.avgExecutionDurationMs)],
    ['Agent Utilization', `${h.agentUtilization.utilizationPct}% (${h.agentUtilization.activeRolesCount}/${h.agentUtilization.enabledRolesCount})`],
    ['Blocked Tasks', h.blockedCount],
    ['Supervisor', sup ? `${sup.status} (Act:${sup.activeCount}/Pend:${sup.pendingCount}/Quar:${sup.quarantinedCount})` : 'NONE'],
  ];
  document.getElementById('health-grid').innerHTML = cells.map(([lbl, val]) => `
    <div class="health-cell"><div class="muted">${escapeHtml(lbl)}</div><div class="health-val">${escapeHtml(val)}</div></div>
  `).join('');

  // 3 Lanes
  const active = state.queue.filter((q) => q.eligibilityStatus === 'IN_FLIGHT');
  const queued = state.queue.filter((q) => q.eligibilityStatus !== 'IN_FLIGHT' && q.eligibilityStatus !== 'VERIFIED_AWAITING_GATES');
  const doneAndVerified = state.milestones.filter((m) => m.scope_type === 'ASTRA' && (m.state === 'COMPLETED' || m.state === 'VERIFIED'));

  document.getElementById('lane-active-count').textContent = String(active.length);
  document.getElementById('lane-active').innerHTML = active.length ? active.map((q) => `
    <div class="compact-item">
      <div class="activity-top">
        <button type="button" class="link-btn" data-open-task="${escapeHtml(q.taskId)}">${escapeHtml(q.taskId)}</button>
        <span class="badge badge-warn">${escapeHtml(q.lifecycleStage)}</span>
      </div>
      <div>${escapeHtml(q.title)}</div>
      <div class="muted">${escapeHtml(q.waitReason)}</div>
    </div>
  `).join('') : '<p class="muted">No tasks currently in-flight.</p>';

  document.getElementById('lane-queue-count').textContent = String(queued.length);
  document.getElementById('lane-queue').innerHTML = queued.slice(0, 8).map((q) => `
    <div class="compact-item">
      <div class="activity-top">
        <button type="button" class="link-btn" data-open-task="${escapeHtml(q.taskId)}">${escapeHtml(q.taskId)}</button>
        <span class="badge ${statusBadgeClass(q.eligibilityStatus)}">${escapeHtml(q.eligibilityStatus)}</span>
      </div>
      <div>${escapeHtml(q.title)}</div>
      <div class="muted">${escapeHtml(q.waitReason)}</div>
    </div>
  `).join('') || '<p class="muted">Queue empty.</p>';

  document.getElementById('lane-done-count').textContent = String(doneAndVerified.length);
  document.getElementById('lane-done').innerHTML = doneAndVerified.slice(0, 8).map((m) => `
    <div class="compact-item">
      <div class="activity-top">
        <button type="button" class="link-btn" data-open-task="${escapeHtml(m.id)}">${escapeHtml(m.id)}</button>
        <span class="badge ${statusBadgeClass(m.state)}">${escapeHtml(m.state)}</span>
      </div>
      <div>${escapeHtml(m.title)}</div>
      <div class="muted">${m.state === 'COMPLETED' ? 'All gates passed' : 'Verified; awaiting formal gate pipeline'}</div>
    </div>
  `).join('');

  // Live Activity
  document.getElementById('activity-count').textContent = `${state.activity.length} persisted events`;
  document.getElementById('cc-activity-feed').innerHTML = state.activity.slice(0, 25).map((ev) => `
    <li class="activity-item">
      <div class="activity-top">
        <div>
          <span class="badge ${statusBadgeClass(ev.status)}">${escapeHtml(ev.kind)}</span>
          ${ev.origin ? `<span class="badge ${statusBadgeClass(ev.origin)}">${escapeHtml(ev.origin)}</span>` : ''}
          ${ev.taskId ? `<button type="button" class="link-btn" data-open-task="${escapeHtml(ev.taskId)}">${escapeHtml(ev.taskId)}</button>` : ''}
          ${ev.executionId ? `<button type="button" class="link-btn" data-open-exec="${escapeHtml(ev.executionId)}">Exec #${escapeHtml(ev.executionId)}</button>` : ''}
        </div>
        <span class="muted">${escapeHtml(fmtTime(ev.timestamp))}</span>
      </div>
      <div>${escapeHtml(ev.summary)}</div>
    </li>
  `).join('');
}

function renderRoadmapAndDag() {
  const o = state.overview;
  if (o) {
    document.getElementById('roadmap-reconcile').textContent =
      `ASTRA: ${o.discoveredMilestones} discovered + ${o.astraReleaseGates} P5 gate = ${o.astraTotalTasks} tasks (${state.graph.edges.length} dependencies) · Legacy Batches: ${o.legacyTotalTasks} completed`;
  }

  const batches = ['ASTRA-B1', 'ASTRA-B2', 'ASTRA-B3', 'ASTRA-B4', 'ASTRA-B5'];
  const edgeMap = new Map();
  for (const e of state.graph.edges) {
    if (!edgeMap.has(e.target)) edgeMap.set(e.target, []);
    edgeMap.get(e.target).push(e.source);
  }

  document.getElementById('dag-container').innerHTML = `<div class="dag-board">${batches.map((b) => {
    const nodes = state.graph.nodes.filter((n) => n.batch_id === b);
    return `
      <div class="dag-col">
        <div class="activity-top dag-col-title">
          <span>${escapeHtml(b)} (${nodes.length})</span>
          <button type="button" class="btn btn-sm" data-run-phase="${escapeHtml(b)}">Run</button>
        </div>
        ${nodes.map((n) => {
          const cls = n.state === 'COMPLETED' ? 'node-completed' : n.state === 'VERIFIED' ? 'node-verified' : n.state === 'BLOCKED' ? 'node-blocked' : ['IN_PROGRESS', 'TESTING', 'REVIEWING', 'READY'].includes(n.state) ? 'node-active' : '';
          const deps = edgeMap.get(n.id) || [];
          return `
            <button type="button" class="dag-node ${cls}" data-open-task="${escapeHtml(n.id)}">
              <div class="activity-top"><strong>${escapeHtml(n.id)}</strong><span class="badge ${statusBadgeClass(n.state)}">${escapeHtml(n.state)}</span></div>
              <div class="muted">${escapeHtml(n.title)}</div>
              ${deps.length ? `<div class="muted">Depends on: <code>${escapeHtml(deps.join(', '))}</code></div>` : ''}
            </button>
          `;
        }).join('')}
      </div>
    `;
  }).join('')}</div>`;

  const scope = document.getElementById('milestone-scope').value;
  const query = (document.getElementById('milestone-search').value || '').toLowerCase();
  const filter = document.getElementById('milestone-filter').value;
  const rows = state.milestones.filter((m) => {
    if (scope === 'astra' && m.scope_type !== 'ASTRA') return false;
    if (scope === 'legacy' && m.scope_type !== 'LEGACY') return false;
    if (!`${m.id} ${m.title} ${m.batch_id}`.toLowerCase().includes(query)) return false;
    if (filter === 'ALL') return true;
    if (filter === 'IN_PROGRESS') return ['ASSIGNED', 'IN_PROGRESS', 'TESTING', 'INTEGRATED'].includes(m.state);
    return m.state === filter;
  });

  document.getElementById('milestones-tbody').innerHTML = rows.map((m) => `
    <tr>
      <th><button type="button" class="link-btn" data-open-task="${escapeHtml(m.id)}">${escapeHtml(m.id)}</button></th>
      <td>${escapeHtml(m.title)}</td>
      <td><code>${escapeHtml(m.batch_id)}</code></td>
      <td><span class="badge ${statusBadgeClass(m.state)}">${escapeHtml(m.state)}</span></td>
      <td><code>${escapeHtml(m.lifecycle_stage || '—')}</code></td>
      <td>${m.gates?.readyForCompletion ? '<span class="badge badge-ok">ALL PASSED</span>' : `<span class="muted">${escapeHtml((m.gates?.missingGates || []).join(', ') || 'Pending')}</span>`}</td>
      <td>${escapeHtml(m.retry_count)}/${escapeHtml(m.max_retries)}</td>
      <td><button type="button" class="btn btn-sm" data-open-task="${escapeHtml(m.id)}">Workspace</button></td>
    </tr>
  `).join('');
}

function renderExecutionsSurface() {
  document.getElementById('pending-dispatch-count').textContent = String(state.pendingDispatches.length);
  document.getElementById('pending-dispatches-list').innerHTML = state.pendingDispatches.length
    ? state.pendingDispatches.map((p) => `
        <div class="compact-item">
          <div class="activity-top">
            <strong>${escapeHtml(p.taskId)} — ${escapeHtml(p.roleId)} (${escapeHtml(p.stage)})</strong>
            <span class="badge badge-warn">Remaining: ${escapeHtml(fmtDur(p.remainingMs))}</span>
            <button type="button" class="btn btn-sm" data-open-exec="${escapeHtml(p.executionId)}">Inspect Packet</button>
          </div>
          <div class="muted">Nonce: <code>${escapeHtml(p.dispatchNonce)}</code> · Worktree: <code>${escapeHtml(p.workspacePath || '—')}</code></div>
        </div>
      `).join('')
    : '<p class="muted">No pending host dispatches.</p>';

  document.getElementById('active-dispatch-count').textContent = String(state.activeDispatches.length);
  document.getElementById('active-dispatches-list').innerHTML = state.activeDispatches.length
    ? state.activeDispatches.map((a) => `
        <div class="compact-item">
          <div class="activity-top">
            <strong>${escapeHtml(a.taskId)} — ${escapeHtml(a.roleId)} (${escapeHtml(a.stage)})</strong>
            <span class="badge ${a.timedOut ? 'badge-err' : 'badge-info'}">${a.timedOut ? 'TIMED OUT' : `Rem: ${escapeHtml(fmtDur(a.remainingMs))}`}</span>
            <button type="button" class="btn btn-sm" data-open-exec="${escapeHtml(a.executionId)}">Inspect</button>
          </div>
          <div class="muted">Conv: <code>${escapeHtml(a.hostConversationId || '—')}</code> · Deadline: ${escapeHtml(fmtTime(a.deadlineAt))}</div>
        </div>
      `).join('')
    : '<p class="muted">No active confirmed host subagents.</p>';

  document.getElementById('quarantined-dispatch-count').textContent = String(state.quarantinedDispatches.length);
  document.getElementById('quarantined-dispatches-list').innerHTML = state.quarantinedDispatches.length
    ? state.quarantinedDispatches.map((q) => `
        <div class="compact-item">
          <div class="activity-top">
            <strong>${escapeHtml(q.taskId)} · Exec #${escapeHtml(q.executionId)} (${escapeHtml(q.stage)})</strong>
            <span class="badge badge-err">${escapeHtml(q.cancellationState || q.dispatchState)}</span>
            <div class="controls-bar">
              <button type="button" class="btn btn-sm" data-confirm-cancel-exec="${escapeHtml(q.executionId)}">Confirm Terminated</button>
              <button type="button" class="btn btn-sm" data-open-exec="${escapeHtml(q.executionId)}">Inspect</button>
            </div>
          </div>
          <div class="muted">Reason: ${escapeHtml(q.recoveryReason || 'Uncertain host state')} · Locks: ${escapeHtml(q.heldLocksCount || 0)} · Worktree: <code>${escapeHtml(q.workspacePath || '—')}</code></div>
        </div>
      `).join('')
    : '<p class="muted">No quarantined or unconfirmed executions.</p>';

  const orig = document.getElementById('exec-origin-filter').value;
  const st = document.getElementById('exec-status-filter').value;
  const list = state.executions.filter((e) => (orig === 'ALL' || e.origin === orig) && (st === 'ALL' || e.status === st));

  document.getElementById('executions-tbody').innerHTML = list.map((e) => `
    <tr>
      <th><button type="button" class="link-btn" data-open-exec="${escapeHtml(e.id)}">#${escapeHtml(e.id)}</button></th>
      <td><button type="button" class="link-btn" data-open-task="${escapeHtml(e.taskId)}">${escapeHtml(e.taskId)}</button></td>
      <td><code>${escapeHtml(e.roleId)}</code> · ${escapeHtml(e.stage)} (A${escapeHtml(e.attemptNo)})</td>
      <td><span class="badge ${statusBadgeClass(e.origin)}">${escapeHtml(e.origin)}</span></td>
      <td><code>${escapeHtml(e.conversationId || '—')}</code></td>
      <td><span class="badge ${statusBadgeClass(e.status)}">${escapeHtml(e.status)}</span></td>
      <td>${escapeHtml(fmtDur(e.durationMs))}</td>
      <td><button type="button" class="btn btn-sm" data-open-exec="${escapeHtml(e.id)}">Inspect</button></td>
    </tr>
  `).join('');
}

function renderTeamAndSkills() {
  const approvedSkills = state.skills.filter((s) => s.security_status === 'APPROVED' && s.enabled);
  document.getElementById('team-grid').innerHTML = state.team.map((r) => `
    <article class="card team-card">
      <div class="section-head">
        <div><h3>${escapeHtml(r.title)}</h3><code>${escapeHtml(r.id)}</code></div>
        <span class="badge ${statusBadgeClass(r.currentStatus)}">${escapeHtml(r.currentStatus)}</span>
      </div>
      <p class="muted">${escapeHtml((r.responsibilities || []).join(' · '))}</p>
      <div class="chip-list">
        <span class="chip">Real: ${escapeHtml(r.stats.realSubagent)}</span>
        <span class="chip">Sim: ${escapeHtml(r.stats.simulated)}</span>
        <span class="chip">CLI/Int: ${escapeHtml(r.stats.cliOrInterrupted)}</span>
      </div>
      <input type="text" data-role-instr="${escapeHtml(r.id)}" value="${escapeHtml(r.customInstructions)}" placeholder="Custom role instructions...">
      <select data-role-skill="${escapeHtml(r.id)}" aria-label="Assign skill for ${escapeHtml(r.id)}">
        <option value="">— No extra skill —</option>
        ${approvedSkills.map((s) => `<option value="${escapeHtml(s.skill_id)}" ${r.assignedSkills.includes(s.skill_id) ? 'selected' : ''}>${escapeHtml(s.name)}</option>`).join('')}
      </select>
      <div class="controls-bar">
        <button type="button" class="btn btn-sm btn-primary" data-save-role="${escapeHtml(r.id)}" data-role-enabled="${r.enabled ? '1' : '0'}">Save</button>
        <button type="button" class="btn btn-sm" data-toggle-role="${escapeHtml(r.id)}" data-next-enabled="${r.enabled ? '0' : '1'}">${r.enabled ? 'Disable' : 'Enable'}</button>
      </div>
    </article>
  `).join('');

  const q = (document.getElementById('skills-search').value || '').toLowerCase();
  const skills = state.skills.filter((s) => `${s.name} ${s.skill_id} ${s.source_type}`.toLowerCase().includes(q));
  document.getElementById('skills-tbody').innerHTML = skills.map((s) => `
    <tr>
      <th>${escapeHtml(s.name)}<div class="muted">${escapeHtml(s.source_type)}</div></th>
      <td><span class="badge ${statusBadgeClass(s.security_status)}">${escapeHtml(s.security_status)}</span></td>
      <td><span class="badge ${s.enabled ? 'badge-ok' : 'badge-warn'}">${s.enabled ? 'ENABLED' : 'DISABLED'}</span></td>
      <td class="controls-bar">
        ${s.security_status !== 'APPROVED' ? `<button type="button" class="btn btn-sm btn-primary" data-review-skill="${escapeHtml(s.skill_id)}" data-verdict="APPROVED">Approve</button>` : ''}
        ${s.security_status !== 'REJECTED' ? `<button type="button" class="btn btn-sm" data-review-skill="${escapeHtml(s.skill_id)}" data-verdict="REJECTED">Reject</button>` : ''}
        <button type="button" class="btn btn-sm" data-toggle-skill="${escapeHtml(s.skill_id)}" data-next="${s.enabled ? '0' : '1'}" ${s.security_status !== 'APPROVED' ? 'disabled' : ''}>${s.enabled ? 'Disable' : 'Enable'}</button>
      </td>
    </tr>
  `).join('');
}

function renderWorkflowAndGov() {
  const stages = ['AUDIT', 'IMPLEMENT', 'TEST', 'INDEPENDENT_REVIEW', 'INTEGRATE', 'REGRESSION_TEST', 'COMPLETED'];
  document.getElementById('pipeline-strip').innerHTML = stages.map((s) => `<span class="pipeline-node">${escapeHtml(s)}</span>`).join(' → ');
  if (state.workflow) {
    document.getElementById('wf-autonomy').value = state.workflow.autonomy_mode;
    document.getElementById('wf-retries').value = state.workflow.max_retries;
    document.getElementById('wf-timeout').value = state.workflow.default_timeout_ms;
    document.getElementById('wf-concurrent').value = state.workflow.max_concurrent_tasks;
  }

  const ha = state.approvals.humanApprovals || { blockers: [], unreviewedSkills: [] };
  const items = [];
  for (const b of ha.blockers) {
    items.push(`
      <div class="compact-item">
        <div class="activity-top">
          <button type="button" class="link-btn" data-open-task="${escapeHtml(b.task_id)}">${escapeHtml(b.task_id)} (${escapeHtml(b.decision_id)})</button>
          <span class="badge badge-err">OPEN BLOCKER</span>
        </div>
        <div>${escapeHtml(b.question)}</div>
      </div>
    `);
  }
  for (const s of ha.unreviewedSkills.slice(0, 6)) {
    items.push(`
      <div class="compact-item">
        <div class="activity-top"><strong>Skill: ${escapeHtml(s.name)}</strong><span class="badge badge-warn">UNREVIEWED</span></div>
        <div class="controls-bar">
          <button type="button" class="btn btn-sm btn-primary" data-review-skill="${escapeHtml(s.skill_id)}" data-verdict="APPROVED">Approve</button>
          <button type="button" class="btn btn-sm" data-review-skill="${escapeHtml(s.skill_id)}" data-verdict="REJECTED">Reject</button>
        </div>
      </div>
    `);
  }
  document.getElementById('approval-inbox-list').innerHTML = items.join('') || '<p class="muted">No pending human approvals.</p>';

  const retries = state.approvals.operationalRetries?.failedTasks || [];
  document.getElementById('operational-retries-list').innerHTML = retries.length
    ? retries.map((t) => `
        <div class="compact-item">
          <div class="activity-top">
            <button type="button" class="link-btn" data-open-task="${escapeHtml(t.id)}">${escapeHtml(t.id)} — ${escapeHtml(t.title)}</button>
            <button type="button" class="btn btn-sm btn-primary" data-retry-task="${escapeHtml(t.id)}">Retry Task</button>
          </div>
          <div class="muted">Retries: ${escapeHtml(t.retry_count)} / ${escapeHtml(t.max_retries)}</div>
        </div>
      `).join('')
    : '<p class="muted">No failed tasks awaiting operational retry.</p>';

  document.getElementById('decisions-feed').innerHTML = state.decisions.map((d) => `
    <li class="activity-item">
      <div class="activity-top">
        <div>
          <span class="badge badge-info">${escapeHtml(d.decision_type)}</span>
          ${d.task_id ? `<button type="button" class="link-btn" data-open-task="${escapeHtml(d.task_id)}">${escapeHtml(d.task_id)}</button>` : ''}
        </div>
        <span class="muted">${escapeHtml(fmtTime(d.created_at))}</span>
      </div>
      <div>${escapeHtml(d.summary)}</div>
      <div class="muted">${escapeHtml(d.reason)}</div>
    </li>
  `).join('') || '<li class="muted">No orchestrator decisions recorded yet.</li>';
}

async function openMilestoneWorkspace(taskId) {
  state.selectedTaskId = taskId;
  switchNav('roadmap');
  const ws = await apiJson(`/api/milestones/${encodeURIComponent(taskId)}`);
  const t = ws.task;
  const g = ws.gates;
  document.getElementById('workspace-root').innerHTML = `
    <div class="card">
      <div class="section-head wrap-head">
        <div>
          <h3>Milestone Workspace: ${escapeHtml(t.id)} — ${escapeHtml(t.title)}</h3>
          <p class="muted">Source: <code>${escapeHtml(t.source_doc || '—')}</code> (${escapeHtml(t.source_section || '—')})</p>
        </div>
        <div class="controls-bar">
          <span class="badge ${statusBadgeClass(t.state)}">${escapeHtml(t.state)}</span>
          <span class="badge">Stage: ${escapeHtml(t.lifecycle_stage || '—')}</span>
          <label class="muted">Prio:</label>
          <input type="number" id="ws-prio-input" min="1" max="100" value="${escapeHtml(t.priority ?? 50)}" style="width:68px;">
          <button type="button" class="btn btn-sm" data-save-prio="${escapeHtml(t.id)}">Set Priority</button>
          <select id="ws-role-select" aria-label="Assign specialist role">
            ${['frontend_developer', 'backend_developer', 'mobile_developer', 'ui_ux_designer'].map((rid) => `<option value="${rid}" ${t.agent_role === rid ? 'selected' : ''}>${rid}</option>`).join('')}
          </select>
          <button type="button" class="btn btn-sm" data-save-assign="${escapeHtml(t.id)}">Reassign</button>
          ${t.state === 'FAILED' ? `<button type="button" class="btn btn-primary btn-sm" data-retry-task="${escapeHtml(t.id)}">Retry Task</button>` : ''}
          ${g.qaPassed && !['COMPLETED', 'BLOCKED'].includes(t.state) ? `<button type="button" class="btn btn-sm" data-request-review="${escapeHtml(t.id)}">Request Review</button>` : ''}
          ${!['COMPLETED', 'BLOCKED'].includes(t.state) ? `<button type="button" class="btn btn-sm" data-cancel-task="${escapeHtml(t.id)}">Cancel Task</button>` : ''}
        </div>
      </div>
      <div class="chip-list" style="margin-bottom:10px;">
        ${(t.acceptanceCriteria || []).map((c) => `<span class="chip">AC: ${escapeHtml(c)}</span>`).join('')}
      </div>
      ${(ws.blockers || []).length ? `
        <div class="attention-stack" style="margin-bottom:10px;">
          ${ws.blockers.map((b) => `
            <div class="attention-bar ${b.status === 'OPEN' ? 'att-err' : ''}">
              <div><span class="badge ${b.status === 'OPEN' ? 'badge-err' : 'badge-ok'}">${escapeHtml(b.status)}</span> <strong>${escapeHtml(b.decision_id)}</strong>: ${escapeHtml(b.question)}</div>
            </div>
          `).join('')}
        </div>
      ` : ''}
      ${(ws.dependencies || []).length ? `
        <div class="chip-list" style="margin-bottom:10px;">
          ${ws.dependencies.map((d) => `<button type="button" class="chip link-btn" data-open-task="${escapeHtml(d.id)}">Dep: ${escapeHtml(d.id)} (${escapeHtml(d.state)})</button>`).join('')}
        </div>
      ` : ''}
      <div class="ws-grid">
        <div>
          <strong>Completion Gates</strong>
          <div class="chip-list" style="margin:6px 0 12px;">
            <span class="badge ${g.qaPassed ? 'badge-ok' : 'badge-err'}">QA: ${g.qaPassed ? 'PASS' : (g.qaFresh === false ? 'STALE' : 'PENDING')}</span>
            <span class="badge ${g.qaFresh !== false ? 'badge-ok' : 'badge-err'}">QA Freshness: ${g.qaFresh !== false ? 'FRESH' : 'STALE_QA_EVIDENCE'}</span>
            <span class="badge ${g.codeReviewApproved ? 'badge-ok' : 'badge-err'}">Code: ${g.codeReviewApproved ? 'APPROVED' : 'PENDING'}</span>
            <span class="badge ${g.designReviewApproved ? 'badge-ok' : 'badge-err'}">Design: ${g.designReviewApproved ? 'APPROVED' : 'PENDING'}</span>
            <span class="badge ${g.securityReviewApproved ? 'badge-ok' : 'badge-err'}">Security: ${g.securityReviewApproved ? 'APPROVED' : 'PENDING'}</span>
            <span class="badge ${g.integrated ? 'badge-ok' : 'badge-err'}">Integration: ${g.integrated ? 'APPLIED' : 'PENDING'}</span>
            <span class="badge ${g.regressionPassed ? 'badge-ok' : 'badge-err'}">Regression: ${g.regressionPassed ? 'PASS' : 'PENDING'}</span>
            <span class="badge ${!g.physicalDeviceRequired ? 'badge-info' : (g.physicalDevicePassed ? 'badge-ok' : 'badge-err')}">Device Gate: ${!g.physicalDeviceRequired ? 'NOT REQUIRED' : (g.physicalDevicePassed ? 'PASSED' : 'REQUIRED')}</span>
          </div>
          <strong>Executions (${ws.executions.length})</strong>
          <div class="compact-list" style="margin-top:6px;">
            ${ws.executions.map((e) => `
              <div class="compact-item">
                <button type="button" class="link-btn" data-open-exec="${escapeHtml(e.id)}">Exec #${escapeHtml(e.id)} · ${escapeHtml(e.roleId)} (${escapeHtml(e.stage)})</button>
                <span class="badge ${statusBadgeClass(e.origin)}">${escapeHtml(e.origin)}</span>
                <span class="badge ${statusBadgeClass(e.status)}">${escapeHtml(e.status)}</span>
                <div class="muted">${escapeHtml(e.workPerformed || '—')}</div>
              </div>
            `).join('') || '<p class="muted">No executions recorded.</p>'}
          </div>
        </div>
        <div>
          <strong>Patch / Diff</strong>
          ${ws.patchContent ? `<pre class="code-block" style="margin-top:6px;">${escapeHtml(ws.patchContent)}</pre>` : '<p class="muted" style="margin-top:6px;">No patch file on disk.</p>'}
        </div>
      </div>
    </div>
  `;
}

async function openExecutionInspector(execId) {
  const [ex, ws] = await Promise.all([
    apiJson(`/api/executions/${encodeURIComponent(execId)}`),
    apiJson(`/api/executions/${encodeURIComponent(execId)}`).then((d) => apiJson(`/api/milestones/${encodeURIComponent(d.taskId)}`)),
  ]);
  const dlg = document.getElementById('exec-inspector');
  document.getElementById('exec-inspector-title').textContent = `Execution #${ex.id} — ${ex.roleTitle} (${ex.taskId})`;

  const chainHtml = (ws.executions || []).map((e) => `
    <button type="button" class="btn btn-sm ${e.id === ex.id ? 'btn-primary' : ''}" data-open-exec="${escapeHtml(e.id)}">
      #${escapeHtml(e.id)} ${escapeHtml(e.stage)} (A${escapeHtml(e.attemptNo)}) · ${escapeHtml(e.status)}
    </button>
  `).join('');

  document.getElementById('exec-inspector-body').innerHTML = `
    <div class="controls-bar">
      <span class="badge ${statusBadgeClass(ex.status)}">${escapeHtml(ex.status)}</span>
      <span class="badge ${statusBadgeClass(ex.origin)}">${escapeHtml(ex.origin)}</span>
      <span class="badge">Stage: ${escapeHtml(ex.stage)}</span>
      <span class="badge">Attempt ${escapeHtml(ex.attemptNo)}</span>
      ${ex.status === 'RUNNING' ? `<button type="button" class="btn btn-sm" data-cancel-exec="${escapeHtml(ex.id)}">Request Cancel</button>` : ''}
      ${ex.status === 'RUNNING' ? `<button type="button" class="btn btn-sm" data-quarantine-exec="${escapeHtml(ex.id)}">Quarantine Override</button>` : ''}
    </div>
    <div><strong>Real Conversation ID:</strong> <code>${escapeHtml(ex.conversationId || 'None')}</code></div>
    <div><strong>Attempt Chain:</strong> <div class="controls-bar" style="margin-top:4px;">${chainHtml}</div></div>
    <div class="ws-grid">
      <div class="compact-list">
        <div class="compact-item"><strong>Instructions</strong><div>${escapeHtml(ex.instructions)}</div></div>
        <div class="compact-item"><strong>Assigned Skills</strong><div>${(ex.assignedSkills || []).join(', ') || 'Default role tools only'}</div></div>
        <div class="compact-item"><strong>Timestamps</strong><div>Started: ${escapeHtml(fmtTime(ex.startedAt))}<br>Finished: ${escapeHtml(fmtTime(ex.finishedAt))}</div></div>
        <div class="compact-item"><strong>Files Changed</strong><div><code>${escapeHtml((ex.filesChanged || []).join(', ') || 'None')}</code></div></div>
      </div>
      <div>
        <div class="tablist" role="tablist" aria-label="Execution evidence tabs">
          <button type="button" role="tab" aria-selected="true" class="tab-btn" data-insp-tab="resp">Response</button>
          <button type="button" role="tab" aria-selected="false" class="tab-btn" data-insp-tab="qa">QA (${ws.testReports.length})</button>
          <button type="button" role="tab" aria-selected="false" class="tab-btn" data-insp-tab="rev">Reviews (${ws.reviewFindings.length})</button>
          <button type="button" role="tab" aria-selected="false" class="tab-btn" data-insp-tab="diff">Diff</button>
        </div>
        <div data-insp-panel="resp"><pre class="code-block">${escapeHtml(JSON.stringify(ex.output, null, 2))}</pre></div>
        <div data-insp-panel="qa" hidden>${ws.testReports.map((r) => `<div class="compact-item" style="margin-bottom:6px;"><span class="badge ${r.passed ? 'badge-ok' : 'badge-err'}">${r.passed ? 'PASS' : 'FAIL'} (${r.total_cases - r.failed_cases}/${r.total_cases})</span><div>${escapeHtml(r.output_summary)}</div></div>`).join('') || '<p class="muted">No QA reports.</p>'}</div>
        <div data-insp-panel="rev" hidden>${ws.reviewFindings.map((f) => `<div class="compact-item" style="margin-bottom:6px;"><span class="badge ${statusBadgeClass(f.verdict)}">${escapeHtml(f.gate_type)} ${escapeHtml(f.verdict)}</span><div>${escapeHtml(Array.isArray(f.findings) ? f.findings.join('; ') : f.findings)}</div></div>`).join('') || '<p class="muted">No reviews.</p>'}</div>
        <div data-insp-panel="diff" hidden>${ws.patchContent ? `<pre class="code-block">${escapeHtml(ws.patchContent)}</pre>` : '<p class="muted">No patch file.</p>'}</div>
      </div>
    </div>
  `;
  dlg.returnValue = '';
  if (!dlg.open) dlg.showModal();
}

async function refreshAll() {
  const [overview, health, queue, pending, activeRes, supervisorHealth, recommendations, activity, milestones, graph, executions, team, skills, workflow, approvals, decisions] = await Promise.all([
    apiJson('/api/overview'),
    apiJson('/api/health-metrics'),
    apiJson('/api/queue'),
    apiJson('/api/dispatches/pending'),
    apiJson('/api/dispatches/active'),
    apiJson('/api/supervisor/health'),
    apiJson('/api/recommendations'),
    apiJson('/api/activity?limit=60'),
    apiJson('/api/milestones?scope=all'),
    apiJson('/api/roadmap/graph'),
    apiJson('/api/executions?limit=100'),
    apiJson('/api/team'),
    apiJson('/api/skills'),
    apiJson('/api/workflow'),
    apiJson('/api/approvals'),
    apiJson('/api/decisions?limit=40'),
  ]);
  state.overview = overview;
  state.health = health;
  state.queue = queue.queue || [];
  state.pendingDispatches = pending.pending || [];
  state.activeDispatches = activeRes.active || [];
  state.quarantinedDispatches = activeRes.quarantined || [];
  state.supervisorHealth = supervisorHealth;
  state.recommendations = recommendations;
  state.activity = activity.events || [];
  state.milestones = milestones.milestones || [];
  state.graph = graph;
  state.executions = executions.executions || [];
  state.team = team.roles || [];
  state.skills = skills.skills || [];
  state.workflow = workflow.workflow;
  state.approvals = approvals;
  state.decisions = decisions.decisions || [];

  renderCommandCenter();
  renderRoadmapAndDag();
  renderExecutionsSurface();
  renderTeamAndSkills();
  renderWorkflowAndGov();
}

function connectSSE() {
  const badge = document.getElementById('sse-badge');
  const es = new EventSource('/api/events');
  es.addEventListener('connected', () => { badge.textContent = 'LIVE SSE'; badge.className = 'badge badge-ok'; });
  const onUpdate = () => { void refreshAll(); };
  ['state_update', 'control_update', 'execution_update', 'config_update', 'supervisor_update'].forEach((ev) => es.addEventListener(ev, onUpdate));
  es.onerror = () => { badge.textContent = 'RECONNECTING...'; badge.className = 'badge badge-warn'; };
}

let searchTimer = null;
document.getElementById('global-search').addEventListener('input', (e) => {
  clearTimeout(searchTimer);
  const q = e.target.value.trim();
  const box = document.getElementById('search-results');
  if (!q) { box.hidden = true; return; }
  searchTimer = setTimeout(async () => {
    const res = await apiJson(`/api/search?q=${encodeURIComponent(q)}`);
    const html = [];
    for (const m of res.milestones) html.push(`<button type="button" class="link-btn" data-open-task="${escapeHtml(m.id)}">Milestone ${escapeHtml(m.id)}: ${escapeHtml(m.title)}</button>`);
    for (const ex of res.executions) html.push(`<button type="button" class="link-btn" data-open-exec="${escapeHtml(ex.id)}">Exec #${escapeHtml(ex.id)} (${escapeHtml(ex.task_id)} / ${escapeHtml(ex.role_id)})</button>`);
    for (const b of res.blockers) html.push(`<button type="button" class="link-btn" data-open-task="${escapeHtml(b.task_id)}">Blocker ${escapeHtml(b.decision_id)}: ${escapeHtml(b.task_id)}</button>`);
    for (const r of res.roles) html.push(`<button type="button" class="link-btn" data-nav="team-skills">Role: ${escapeHtml(r.title)}</button>`);
    box.innerHTML = html.join('') || '<span class="muted">No matching records.</span>';
    box.hidden = false;
  }, 180);
});

document.addEventListener('click', async (e) => {
  if (!e.target.closest('.search-wrap')) document.getElementById('search-results').hidden = true;
  try {
    const inspTab = e.target.closest('[data-insp-tab]');
    if (inspTab) {
      const target = inspTab.dataset.inspTab;
      document.querySelectorAll('[data-insp-tab]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.inspTab === target)));
      document.querySelectorAll('[data-insp-panel]').forEach((p) => { p.hidden = p.dataset.inspPanel !== target; });
      return;
    }
    const navBtn = e.target.closest('[data-nav]');
    if (navBtn) { document.getElementById('search-results').hidden = true; return switchNav(navBtn.dataset.nav); }
    const openTask = e.target.closest('[data-open-task]');
    if (openTask) { document.getElementById('search-results').hidden = true; return await openMilestoneWorkspace(openTask.dataset.openTask); }
    const openExec = e.target.closest('[data-open-exec]');
    if (openExec) { document.getElementById('search-results').hidden = true; return await openExecutionInspector(openExec.dataset.openExec); }

    const retryBtn = e.target.closest('[data-retry-task]');
    if (retryBtn) {
      if (!await confirmAction('Retry Failed Task', `Queue ${retryBtn.dataset.retryTask} for retry?`)) return;
      await apiJson(`/api/control/retry/${encodeURIComponent(retryBtn.dataset.retryTask)}`, { method: 'POST' });
      showToast(`Task ${retryBtn.dataset.retryTask} queued for retry.`);
      return await refreshAll();
    }
    const revReqBtn = e.target.closest('[data-request-review]');
    if (revReqBtn) {
      await apiJson(`/api/control/request-review/${encodeURIComponent(revReqBtn.dataset.requestReview)}`, { method: 'POST' });
      showToast(`Independent review requested for ${revReqBtn.dataset.requestReview}.`);
      return await refreshAll();
    }
    const prioBtn = e.target.closest('[data-save-prio]');
    if (prioBtn) {
      const val = Number(document.getElementById('ws-prio-input').value);
      await apiJson(`/api/milestones/${encodeURIComponent(prioBtn.dataset.savePrio)}/priority`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ priority: val }),
      });
      showToast(`Updated priority for ${prioBtn.dataset.savePrio} to ${val}.`);
      return await refreshAll();
    }
    const assignBtn = e.target.closest('[data-save-assign]');
    if (assignBtn) {
      const roleId = document.getElementById('ws-role-select').value;
      await apiJson(`/api/milestones/${encodeURIComponent(assignBtn.dataset.saveAssign)}/assign`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ roleId }),
      });
      showToast(`Reassigned ${assignBtn.dataset.saveAssign} to ${roleId}.`);
      return await refreshAll();
    }
    const cancelTaskBtn = e.target.closest('[data-cancel-task]');
    if (cancelTaskBtn) {
      if (!await confirmAction('Safe Task Cancellation', `Request cancellation for ${cancelTaskBtn.dataset.cancelTask}? Active host subagents preserve worktree & file locks until termination is confirmed.`)) return;
      const res = await apiJson(`/api/control/cancel/${encodeURIComponent(cancelTaskBtn.dataset.cancelTask)}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
      showToast(`Cancellation status for ${cancelTaskBtn.dataset.cancelTask}: ${res.status}`);
      await refreshAll();
      return await openMilestoneWorkspace(cancelTaskBtn.dataset.cancelTask);
    }
    const cancelExecBtn = e.target.closest('[data-cancel-exec]');
    if (cancelExecBtn) {
      if (!await confirmAction('Cancel Execution', `Request cancellation for Exec #${cancelExecBtn.dataset.cancelExec}? Worktree & locks stay preserved until host confirms termination.`)) return;
      const res = await apiJson(`/api/executions/${encodeURIComponent(cancelExecBtn.dataset.cancelExec)}/cancel`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
      showToast(`Exec #${cancelExecBtn.dataset.cancelExec}: ${res.status}`);
      return await refreshAll();
    }
    const quarExecBtn = e.target.closest('[data-quarantine-exec]');
    if (quarExecBtn) {
      if (!await confirmAction('Quarantine Override', `Quarantine Exec #${quarExecBtn.dataset.quarantineExec}? This preserves the worktree and file locks without falsely marking the host subagent terminated.`)) return;
      await apiJson(`/api/executions/${encodeURIComponent(quarExecBtn.dataset.quarantineExec)}/quarantine`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason: 'Operator quarantine override from Execution Inspector' }),
      });
      showToast(`Exec #${quarExecBtn.dataset.quarantineExec} quarantined; worktree & locks preserved.`);
      return await refreshAll();
    }
    const confirmCancelExecBtn = e.target.closest('[data-confirm-cancel-exec]');
    if (confirmCancelExecBtn) {
      if (!await confirmAction('Confirm Host Termination', `Confirm Exec #${confirmCancelExecBtn.dataset.confirmCancelExec} is terminated in the Antigravity host? Only confirm if the subagent is verified stopped; this cleans up its worktree and releases file locks.`)) return;
      await apiJson(`/api/executions/${encodeURIComponent(confirmCancelExecBtn.dataset.confirmCancelExec)}/confirm-cancelled`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason: 'Operator confirmed host termination from Command Center' }),
      });
      showToast(`Exec #${confirmCancelExecBtn.dataset.confirmCancelExec} termination confirmed; workspace cleaned.`);
      return await refreshAll();
    }
    const runPhaseBtn = e.target.closest('[data-run-phase]');
    if (runPhaseBtn) {
      const res = await apiJson(`/api/phases/${encodeURIComponent(runPhaseBtn.dataset.runPhase)}/run`, { method: 'POST' });
      showToast(`Phase ${runPhaseBtn.dataset.runPhase}: ${res.directive?.action || 'Triggered'} ${res.directive?.taskId || ''}`);
      return await refreshAll();
    }
    const saveRole = e.target.closest('[data-save-role]');
    if (saveRole) {
      const roleId = saveRole.dataset.saveRole;
      const instr = document.querySelector(`[data-role-instr="${roleId}"]`).value;
      const skillVal = document.querySelector(`[data-role-skill="${roleId}"]`).value;
      await apiJson(`/api/team/${encodeURIComponent(roleId)}/config`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled: saveRole.dataset.roleEnabled === '1', customInstructions: instr, assignedSkills: skillVal ? [skillVal] : [] }),
      });
      showToast(`Saved ${roleId} config.`);
      return await refreshAll();
    }
    const toggleRole = e.target.closest('[data-toggle-role]');
    if (toggleRole) {
      const roleId = toggleRole.dataset.toggleRole;
      const nextEnabled = toggleRole.dataset.nextEnabled === '1';
      if (!await confirmAction('Toggle Specialist Role', `${nextEnabled ? 'Enable' : 'Disable'} ${roleId}?`)) return;
      const instr = document.querySelector(`[data-role-instr="${roleId}"]`).value;
      const skillVal = document.querySelector(`[data-role-skill="${roleId}"]`).value;
      await apiJson(`/api/team/${encodeURIComponent(roleId)}/config`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled: nextEnabled, customInstructions: instr, assignedSkills: skillVal ? [skillVal] : [] }),
      });
      showToast(`${roleId} ${nextEnabled ? 'enabled' : 'disabled'}.`);
      return await refreshAll();
    }
    const revSkill = e.target.closest('[data-review-skill]');
    if (revSkill) {
      const { reviewSkill, verdict } = revSkill.dataset;
      if (!await confirmAction('Security Review', `Mark skill ${reviewSkill} as ${verdict}?`)) return;
      await apiJson(`/api/skills/${encodeURIComponent(reviewSkill)}/review`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ securityStatus: verdict }),
      });
      showToast(`Skill ${reviewSkill} marked ${verdict}.`);
      return await refreshAll();
    }
    const togSkill = e.target.closest('[data-toggle-skill]');
    if (togSkill) {
      const { toggleSkill, next } = togSkill.dataset;
      await apiJson(`/api/skills/${encodeURIComponent(toggleSkill)}/toggle`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled: next === '1' }),
      });
      showToast(`Skill ${toggleSkill} ${next === '1' ? 'enabled' : 'disabled'}.`);
      return await refreshAll();
    }
  } catch (err) {
    showToast(err.message, true);
  }
});

async function handleControl(endpoint, label, confirmMsg) {
  try {
    if (confirmMsg && !(await confirmAction(label, confirmMsg))) return;
    await apiJson(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    showToast(`${label} applied.`);
    await refreshAll();
  } catch (err) {
    showToast(err.message, true);
  }
}

document.getElementById('btn-start').addEventListener('click', () => handleControl('/api/control/start', 'Start / Step'));
document.getElementById('btn-reeval-priority').addEventListener('click', () => handleControl('/api/recommendations/evaluate', 'Re-evaluate Priority'));
document.getElementById('btn-start-recommended').addEventListener('click', async () => {
  const recId = state.recommendations?.recommendedNext?.taskId;
  if (!recId) return showToast('No eligible recommended milestone to start.', true);
  if (!(await confirmAction('Start Recommended Work', `Revalidate eligibility and dispatch ${recId}?`))) return;
  try {
    const res = await apiJson('/api/control/start-recommended', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ expectedTaskId: recId }),
    });
    showToast(res.started ? `Started recommended milestone ${res.taskId}.` : `${res.action}: ${res.reason}`, !res.started);
    await refreshAll();
  } catch (err) {
    showToast(err.message, true);
  }
});
document.getElementById('btn-step-batch').addEventListener('click', () => handleControl('/api/control/step-batch', 'Step Batch'));
document.getElementById('btn-pause').addEventListener('click', () => handleControl('/api/control/pause', 'Pause Dispatches', 'Pause new specialist dispatches?'));
document.getElementById('btn-resume').addEventListener('click', () => handleControl('/api/control/resume', 'Resume Dispatches'));
document.getElementById('btn-stop-after').addEventListener('click', () => handleControl('/api/control/stop-after-current', 'Stop After Current', 'Stop after the current in-flight task completes?'));
document.getElementById('btn-recover').addEventListener('click', () => handleControl('/api/control/recover', 'Run Recovery', 'Run timeout-aware stale execution recovery? Uncertain host executions will be quarantined with locks and worktrees preserved.'));

document.getElementById('btn-discover-skills').addEventListener('click', async () => {
  const res = await apiJson('/api/skills/discover', { method: 'POST' });
  showToast(`Discovered ${res.discovered} skills/rules.`);
  await refreshAll();
});

document.getElementById('workflow-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  try {
    await apiJson('/api/workflow', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        autonomy_mode: document.getElementById('wf-autonomy').value,
        max_retries: Number(document.getElementById('wf-retries').value),
        default_timeout_ms: Number(document.getElementById('wf-timeout').value),
        max_concurrent_tasks: Number(document.getElementById('wf-concurrent').value),
      }),
    });
    showToast('Workflow policy persisted.');
    await refreshAll();
  } catch (err) {
    showToast(err.message, true);
  }
});

document.getElementById('btn-theme').addEventListener('click', () => {
  const order = ['auto', 'dark', 'light'];
  applyTheme(order[(order.indexOf(state.theme) + 1) % order.length]);
});

['milestone-scope', 'milestone-filter'].forEach((id) => document.getElementById(id).addEventListener('change', renderRoadmapAndDag));
document.getElementById('milestone-search').addEventListener('input', renderRoadmapAndDag);
document.getElementById('skills-search').addEventListener('input', renderTeamAndSkills);
['exec-origin-filter', 'exec-status-filter'].forEach((id) => document.getElementById(id).addEventListener('change', renderExecutionsSurface));

const execDialog = document.getElementById('exec-inspector');
execDialog.addEventListener('close', () => { execDialog.returnValue = ''; });

applyTheme(state.theme);
void refreshAll();
connectSSE();
