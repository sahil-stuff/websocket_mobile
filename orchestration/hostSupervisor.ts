import fs from 'fs';
import path from 'path';
import http from 'http';

export interface HostConversationInfo {
  id: string;
  runState: 'RUN_STATE_IDLE' | 'RUN_STATE_RUNNING' | 'RUN_STATE_CANCELLING' | string;
  summary?: string;
  updateTime?: string;
}

export interface HostTransport {
  isAvailable(): Promise<boolean>;
  createConversation(params: {
    title: string;
    prompt: string;
    tags?: string[];
    model?: string;
  }): Promise<HostConversationInfo>;
  getConversation(conversationId: string): Promise<HostConversationInfo | null>;
  extractResult(conversationId: string, dispatchNonce: string, workspacePath: string | null): Promise<any | null>;
}

export interface JournalEntry {
  dispatchNonce: string;
  executionId: number;
  taskId: string;
  stage: string;
  status: 'PRE_LAUNCH' | 'LAUNCHED' | 'ACKNOWLEDGED' | 'SUBMITTED' | 'QUARANTINED';
  conversationId?: string;
  launchedAt: number;
  updatedAt: number;
}

export interface SupervisorConfig {
  serverUrl: string;
  supervisorId: string;
  journalPath: string;
  pollIntervalMs?: number;
  heartbeatIntervalMs?: number;
  model?: string;
  transport?: HostTransport;
}

async function httpJson(urlStr: string, method: 'GET' | 'POST', body?: unknown, headers?: Record<string, string>): Promise<{ status: number; data: any }> {
  const u = new URL(urlStr);
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        hostname: u.hostname,
        port: u.port,
        path: `${u.pathname}${u.search}`,
        method,
        headers: {
          ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
          ...(headers || {}),
        },
        timeout: 15000,
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          const text = Buffer.concat(chunks).toString('utf8');
          try {
            resolve({ status: res.statusCode || 0, data: text ? JSON.parse(text) : null });
          } catch {
            resolve({ status: res.statusCode || 0, data: { raw: text } });
          }
        });
      }
    );
    req.on('error', reject);
    req.on('timeout', () => req.destroy(new Error('HTTP_TIMEOUT')));
    if (body !== undefined) req.write(JSON.stringify(body));
    req.end();
  });
}

/**
 * Real Antigravity ConversationService transport using ANTIGRAVITY_LS_ADDRESS & ANTIGRAVITY_CSRF_TOKEN.
 */
export class AntigravityConversationTransport implements HostTransport {
  private lsAddress: string;
  private csrfToken: string;
  private projectId: string;
  private appDataDir: string;

  constructor(opts?: {
    lsAddress?: string;
    csrfToken?: string;
    projectId?: string;
    appDataDir?: string;
  }) {
    this.lsAddress = opts?.lsAddress || process.env.ANTIGRAVITY_LS_ADDRESS || '';
    this.csrfToken = opts?.csrfToken || process.env.ANTIGRAVITY_CSRF_TOKEN || '';
    this.projectId = opts?.projectId || process.env.ANTIGRAVITY_PROJECT_ID || '';
    this.appDataDir = opts?.appDataDir || process.env.ANTIGRAVITY_APP_DATA_DIR || path.join(process.env.HOME || '', '.gemini', 'antigravity');
  }

  private headers(): Record<string, string> {
    return {
      'Content-Type': 'application/json',
      'Connect-Protocol-Version': '1',
      'x-antigravity-csrf-token': this.csrfToken,
    };
  }

  public async isAvailable(): Promise<boolean> {
    if (!this.lsAddress || !this.csrfToken) return false;
    try {
      const res = await httpJson(
        `http://${this.lsAddress}/product.v1.ConversationService/ListConversations`,
        'POST',
        { pageSize: 1 },
        this.headers()
      );
      return res.status === 200;
    } catch {
      return false;
    }
  }

  public async createConversation(params: {
    title: string;
    prompt: string;
    tags?: string[];
    model?: string;
  }): Promise<HostConversationInfo> {
    if (!this.lsAddress || !this.csrfToken) {
      throw new Error('ANTIGRAVITY_HOST_UNAVAILABLE: Missing ANTIGRAVITY_LS_ADDRESS or ANTIGRAVITY_CSRF_TOKEN');
    }
    const res = await httpJson(
      `http://${this.lsAddress}/product.v1.ConversationService/CreateConversation`,
      'POST',
      {
        ...(this.projectId ? { projectId: this.projectId } : {}),
        title: params.title,
        tags: params.tags || ['astra-orchestrator'],
        model: params.model || 'flash',
        prompt: [{ text: params.prompt }],
      },
      this.headers()
    );
    if (res.status !== 200 || !res.data?.conversation?.id) {
      throw new Error(`ANTIGRAVITY_CREATE_FAILED: HTTP ${res.status} ${JSON.stringify(res.data)}`);
    }
    const c = res.data.conversation;
    return {
      id: c.id,
      runState: c.state?.runState || 'RUN_STATE_RUNNING',
      summary: c.state?.summary,
      updateTime: c.state?.updateTime,
    };
  }

  public async getConversation(conversationId: string): Promise<HostConversationInfo | null> {
    if (!this.lsAddress || !this.csrfToken) return null;
    try {
      const res = await httpJson(
        `http://${this.lsAddress}/product.v1.ConversationService/GetConversation`,
        'POST',
        { conversationId },
        this.headers()
      );
      const c = res.data?.conversation || res.data;
      if (res.status !== 200 || !c?.id) return null;
      return {
        id: c.id,
        runState: c.state?.runState || 'RUN_STATE_IDLE',
        summary: c.state?.summary,
        updateTime: c.state?.updateTime,
      };
    } catch {
      return null;
    }
  }

  public async extractResult(conversationId: string, dispatchNonce: string, workspacePath: string | null): Promise<any | null> {
    // 1. Prefer explicit structured result file written by the specialist conversation
    if (workspacePath) {
      const resultFile = path.join(workspacePath, `.astra-result-${dispatchNonce}.json`);
      if (fs.existsSync(resultFile)) {
        try {
          const parsed = JSON.parse(fs.readFileSync(resultFile, 'utf8'));
          return { ...parsed, dispatchNonce, agentConversationId: conversationId };
        } catch {
          // fall through to transcript scan
        }
      }
    }

    // 2. Fallback: scan the conversation's transcript.jsonl for the final JSON block containing dispatchNonce
    const transcriptPath = path.join(this.appDataDir, 'brain', conversationId, '.system_generated', 'logs', 'transcript.jsonl');
    if (fs.existsSync(transcriptPath)) {
      const lines = fs.readFileSync(transcriptPath, 'utf8').trim().split('\n').reverse();
      for (const line of lines) {
        if (!line.includes(dispatchNonce)) continue;
        const jsonMatch = line.match(/\{[\s\S]*"workPerformed"[\s\S]*\}/);
        if (jsonMatch) {
          try {
            const parsed = JSON.parse(jsonMatch[0]);
            return { ...parsed, dispatchNonce, agentConversationId: conversationId };
          } catch {
            // keep scanning
          }
        }
      }
    }
    return null;
  }
}

export class AntigravityHostSupervisor {
  private cfg: Required<Pick<SupervisorConfig, 'serverUrl' | 'supervisorId' | 'journalPath' | 'pollIntervalMs' | 'heartbeatIntervalMs' | 'model'>>;
  private transport: HostTransport;
  private journal = new Map<string, JournalEntry>();
  private running = false;
  private pollTimer: NodeJS.Timeout | null = null;
  private hbTimer: NodeJS.Timeout | null = null;
  private tickInProgress = false;

  constructor(config: SupervisorConfig) {
    this.cfg = {
      serverUrl: config.serverUrl.replace(/\/$/, ''),
      supervisorId: config.supervisorId,
      journalPath: config.journalPath,
      pollIntervalMs: config.pollIntervalMs ?? 3000,
      heartbeatIntervalMs: config.heartbeatIntervalMs ?? 15000,
      model: config.model ?? 'flash',
    };
    this.transport = config.transport || new AntigravityConversationTransport();
    this.loadJournal();
  }

  private loadJournal(): void {
    if (!fs.existsSync(this.cfg.journalPath)) return;
    try {
      const arr = JSON.parse(fs.readFileSync(this.cfg.journalPath, 'utf8')) as JournalEntry[];
      for (const item of arr) {
        this.journal.set(item.dispatchNonce, item);
      }
    } catch {
      // preserve file if corrupted; start in-memory empty
    }
  }

  private saveJournal(): void {
    fs.mkdirSync(path.dirname(this.cfg.journalPath), { recursive: true });
    const tmp = `${this.cfg.journalPath}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(Array.from(this.journal.values()), null, 2));
    fs.renameSync(tmp, this.cfg.journalPath);
  }

  private buildSpecialistPrompt(p: any): string {
    const resultPath = p.workspacePath ? path.join(p.workspacePath, `.astra-result-${p.dispatchNonce}.json`) : null;
    return [
      `ASTRA Specialist Dispatch (${p.roleId} · ${p.stage})`,
      `Task: ${p.taskId} — ${p.taskTitle || ''}`,
      `Execution ID: ${p.executionId}`,
      `Dispatch Nonce: ${p.dispatchNonce}`,
      `Workspace: ${p.workspacePath || 'N/A'}`,
      `Instructions: Work strictly inside the assigned workspace/target files. Run real verification commands.`,
      resultPath
        ? `When finished, write a valid JSON file at "${resultPath}" with fields: { "dispatchNonce": "${p.dispatchNonce}", "roleId": "${p.roleId}", "succeeded": true|false, "workPerformed": "...", "filesChanged": [...], "testResults": { "command": "...", "passed": true|false, "summary": "..." }, "decisionsAndAssumptions": [...], "outstandingIssues": [...], "evidenceRefs": [...] }.`
        : `When finished, output a single JSON block containing dispatchNonce, roleId, succeeded, workPerformed, filesChanged, decisionsAndAssumptions, outstandingIssues, evidenceRefs.`,
    ].join('\n');
  }

  public async reconcileOnStartup(): Promise<{ activeConversations: string[]; recovered: number }> {
    const activeRes = await httpJson(`${this.cfg.serverUrl}/api/dispatches/active`, 'GET');
    const active = activeRes.data?.active || [];
    const liveIds: string[] = [];

    for (const a of active) {
      if (!a.hostConversationId) continue;
      const info = await this.transport.getConversation(a.hostConversationId);
      if (info && (info.runState === 'RUN_STATE_RUNNING' || info.runState === 'RUN_STATE_IDLE')) {
        liveIds.push(a.hostConversationId);
      }
    }

    // Also check unacknowledged journal entries that had LAUNCHED status before crash
    const pendingRes = await httpJson(`${this.cfg.serverUrl}/api/dispatches/pending`, 'GET');
    for (const p of pendingRes.data?.pending || []) {
      const j = this.journal.get(p.dispatchNonce);
      if (j?.conversationId && (j.status === 'LAUNCHED' || j.status === 'ACKNOWLEDGED')) {
        await httpJson(`${this.cfg.serverUrl}/api/executions/${p.executionId}/ack`, 'POST', {
          agentConversationId: j.conversationId,
          dispatchNonce: p.dispatchNonce,
        });
        j.status = 'ACKNOWLEDGED';
        j.updatedAt = Date.now();
        this.saveJournal();
        liveIds.push(j.conversationId);
      }
    }

    const recRes = await httpJson(`${this.cfg.serverUrl}/api/control/recover`, 'POST', {
      activeConversationIds: Array.from(new Set(liveIds)),
    });
    return { activeConversations: Array.from(new Set(liveIds)), recovered: recRes.data?.recoveredCount || 0 };
  }

  public async sendHeartbeat(status: 'ACTIVE' | 'STOPPED' = 'ACTIVE'): Promise<void> {
    const activeRes = await httpJson(`${this.cfg.serverUrl}/api/dispatches/active`, 'GET');
    const activeIds = (activeRes.data?.active || []).map((a: any) => a.hostConversationId).filter(Boolean);
    await httpJson(`${this.cfg.serverUrl}/api/supervisor/heartbeat`, 'POST', {
      supervisorId: this.cfg.supervisorId,
      activeConversationIds: activeIds,
      pid: process.pid,
      status,
      hostInfo: { lsAddress: process.env.ANTIGRAVITY_LS_ADDRESS || 'injected' },
    });
  }

  public async runOnce(): Promise<{
    hostAvailable: boolean;
    launched: number;
    acknowledged: number;
    submitted: number;
    skipped: string[];
  }> {
    if (this.tickInProgress) {
      return { hostAvailable: true, launched: 0, acknowledged: 0, submitted: 0, skipped: ['TICK_IN_PROGRESS'] };
    }
    this.tickInProgress = true;
    let launched = 0;
    let acknowledged = 0;
    let submitted = 0;
    const skipped: string[] = [];

    try {
      const hostOk = await this.transport.isAvailable();
      if (!hostOk) {
        await this.sendHeartbeat('ACTIVE');
        return { hostAvailable: false, launched: 0, acknowledged: 0, submitted: 0, skipped: ['HOST_UNAVAILABLE'] };
      }

      // 1. Trigger multi-slot scheduling & new pending launches only if orchestrator is RUNNING
      const ov = await httpJson(`${this.cfg.serverUrl}/api/overview`, 'GET');
      const isPaused = ov.data?.control?.mode === 'PAUSED';
      if (!isPaused) {
        if (ov.data?.control?.mode === 'RUNNING') {
          await httpJson(`${this.cfg.serverUrl}/api/control/step-batch`, 'POST', {});
        }

        // 2. Dispatch pending AWAITING_HOST_DISPATCH packets via real Antigravity host
        const pendRes = await httpJson(`${this.cfg.serverUrl}/api/dispatches/pending`, 'GET');
        for (const p of pendRes.data?.pending || []) {
          if (!p.dispatchNonce) continue;
          const existing = this.journal.get(p.dispatchNonce);
          if (existing?.status === 'SUBMITTED') {
            skipped.push(`${p.taskId}:ALREADY_SUBMITTED`);
            continue;
          }
          if (existing?.conversationId && (existing.status === 'LAUNCHED' || existing.status === 'ACKNOWLEDGED')) {
            // Duplicate prevention: re-ack idempotently instead of launching a second conversation
            await httpJson(`${this.cfg.serverUrl}/api/executions/${p.executionId}/ack`, 'POST', {
              agentConversationId: existing.conversationId,
              dispatchNonce: p.dispatchNonce,
            });
            existing.status = 'ACKNOWLEDGED';
            existing.updatedAt = Date.now();
            this.saveJournal();
            acknowledged += 1;
            continue;
          }

          const now = Date.now();
          this.journal.set(p.dispatchNonce, {
            dispatchNonce: p.dispatchNonce,
            executionId: p.executionId,
            taskId: p.taskId,
            stage: p.stage,
            status: 'PRE_LAUNCH',
            launchedAt: now,
            updatedAt: now,
          });
          this.saveJournal();

          const conv = await this.transport.createConversation({
            title: `ASTRA ${p.taskId} [${p.roleId}:${p.stage}]`,
            prompt: this.buildSpecialistPrompt(p),
            tags: ['astra-orchestrator', p.taskId, p.roleId],
            model: this.cfg.model,
          });
          launched += 1;

          const entry = this.journal.get(p.dispatchNonce)!;
          entry.status = 'LAUNCHED';
          entry.conversationId = conv.id;
          entry.updatedAt = Date.now();
          this.saveJournal();

          await httpJson(`${this.cfg.serverUrl}/api/executions/${p.executionId}/ack`, 'POST', {
            agentConversationId: conv.id,
            dispatchNonce: p.dispatchNonce,
          });
          entry.status = 'ACKNOWLEDGED';
          entry.updatedAt = Date.now();
          this.saveJournal();
          acknowledged += 1;
        }
      } else {
        skipped.push('ORCHESTRATOR_PAUSED');
      }

      // 3. Monitor active confirmed conversations for completion
      const actRes = await httpJson(`${this.cfg.serverUrl}/api/dispatches/active`, 'GET');
      for (const a of actRes.data?.active || []) {
        if (!a.hostConversationId || !a.dispatchNonce) continue;
        const j = this.journal.get(a.dispatchNonce);
        if (j?.status === 'SUBMITTED') continue;

        const info = await this.transport.getConversation(a.hostConversationId);
        if (!info) continue;
        if (info.runState === 'RUN_STATE_IDLE') {
          const result = await this.transport.extractResult(a.hostConversationId, a.dispatchNonce, a.workspacePath);
          if (result) {
            const subRes = await httpJson(`${this.cfg.serverUrl}/api/control/submit-result`, 'POST', result);
            if (subRes.status === 200) {
              if (j) {
                j.status = 'SUBMITTED';
                j.updatedAt = Date.now();
                this.saveJournal();
              }
              submitted += 1;
            }
          }
        }
      }

      // 4. Run timeout-aware recovery sweep & heartbeat
      await httpJson(`${this.cfg.serverUrl}/api/control/recover`, 'POST', {});
      await this.sendHeartbeat('ACTIVE');

      return { hostAvailable: true, launched, acknowledged, submitted, skipped };
    } finally {
      this.tickInProgress = false;
    }
  }

  public async start(): Promise<void> {
    if (this.running) return;
    this.running = true;
    await this.reconcileOnStartup();
    await this.sendHeartbeat('ACTIVE');
    this.pollTimer = setInterval(() => {
      if (this.running) void this.runOnce().catch(() => {});
    }, this.cfg.pollIntervalMs);
    this.hbTimer = setInterval(() => {
      if (this.running) void this.sendHeartbeat('ACTIVE').catch(() => {});
    }, this.cfg.heartbeatIntervalMs);
  }

  public async stop(): Promise<void> {
    this.running = false;
    if (this.pollTimer) clearInterval(this.pollTimer);
    if (this.hbTimer) clearInterval(this.hbTimer);
    this.pollTimer = null;
    this.hbTimer = null;
    try {
      await this.sendHeartbeat('STOPPED');
    } catch {
      // ignore on shutdown
    }
  }
}

if (require.main === module) {
  const serverUrl = process.argv[2] || 'http://127.0.0.1:4545';
  const sup = new AntigravityHostSupervisor({
    serverUrl,
    supervisorId: `antigravity-host-${process.pid}`,
    journalPath: path.resolve(process.cwd(), '.orchestrator', 'supervisor-journal.json'),
  });
  const shutdown = async () => {
    await sup.stop();
    process.exit(0);
  };
  process.on('SIGINT', () => void shutdown());
  process.on('SIGTERM', () => void shutdown());
  void sup.start().then(() => {
    console.log(JSON.stringify({ status: 'HOST_SUPERVISOR_RUNNING', serverUrl, pid: process.pid }));
  });
}
