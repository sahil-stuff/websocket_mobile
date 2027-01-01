#!/usr/bin/env node
/**
 * Dual-Device Full QA Orchestrator
 *
 * Usage:
 *   node scripts/qa/run-dual-device-qa.mjs \
 *     --deviceA 897f17df --deviceB emulator-5554 \
 *     --suite all|core|perf \
 *     [--baseUrl https://websocket-chat-app-docker.onrender.com] \
 *     [--soak] [--dry-run]
 */

import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { APP_ID, runPerfSuite, startLogcatWatcher } from './adb-perf-stability.mjs';

const execFileAsync = promisify(execFile);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MOBILE_ROOT = path.resolve(__dirname, '../..');
const BACKEND_SUITE_PATH = path.resolve(MOBILE_ROOT, '../WebSocket/scripts/qa/full-backend-realtime-suite.mjs');
const MAESTRO_FLOWS_DIR = path.join(MOBILE_ROOT, 'maestro/flows');
const REPORT_DIR = path.join(MOBILE_ROOT, 'test-results/qa');
const REPORT_MD_PATH = path.join(REPORT_DIR, 'DUAL_DEVICE_QA_REPORT.md');
const REPORT_JSON_PATH = path.join(REPORT_DIR, 'DUAL_DEVICE_QA_REPORT.json');

const PAIRED_FLOW_GROUPS = [
  { name: 'Call Caller & Callee Pair', a: '05a_call_caller.yaml', b: '05b_call_callee.yaml' },
  { name: 'Meeting Host & Participant Pair', a: '06a_meeting_host.yaml', b: '06b_meeting_participant.yaml' },
  { name: 'Voice Room Host & Listener Pair', a: '07a_voice_host.yaml', b: '07b_voice_listener.yaml' },
];

const DEVICE_ACCOUNTS = {
  A: {
    EMAIL: process.env.QA_EMAIL_A || 'conwick007@gmail.com',
    PASSWORD: process.env.QA_PASSWORD_A || 'Apply@2021',
    PEER_HANDLE: process.env.QA_HANDLE_B || 'hehe_beka',
    PEER_NAME: process.env.QA_NAME_B || 'Beka James',
  },
  B: {
    EMAIL: process.env.QA_EMAIL_B || 'bekajames@gmail.com',
    PASSWORD: process.env.QA_PASSWORD_B || 'Apply@2021',
    PEER_HANDLE: process.env.QA_HANDLE_A || 'yo_aevin',
    PEER_NAME: process.env.QA_NAME_A || 'Aevin Black',
  },
};

const JDK17_HOME = '/usr/lib/jvm/java-17-openjdk-amd64';
const MAESTRO_BIN_DIR = path.join(process.env.HOME || '/home/shahid', '.maestro/bin');

function buildMaestroEnv(baseEnv = process.env) {
  return {
    ...baseEnv,
    JAVA_HOME: JDK17_HOME,
    PATH: `${JDK17_HOME}/bin:${MAESTRO_BIN_DIR}:${baseEnv.PATH || ''}`,
  };
}

const SINGLE_FLOWS_ORDER = [
  '01_auth_register_login_applock.yaml',
  '02_posts_likes_comments_shares.yaml',
  '03_friends_notifications_presence.yaml',
  '04_chats_dm_and_group_rbac.yaml',
  '08_stories_communities_vlogs.yaml',
  '09_profile_settings_search_location_dating.yaml',
];

function parseArgs(argv) {
  const opts = {
    deviceA: '897f17df',
    deviceB: 'emulator-5554',
    suite: 'all',
    baseUrl: 'https://websocket-chat-app-docker.onrender.com',
    soak: false,
    dryRun: false,
  };

  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--deviceA' && argv[i + 1]) opts.deviceA = argv[++i];
    else if (a === '--deviceB' && argv[i + 1]) opts.deviceB = argv[++i];
    else if (a === '--suite' && argv[i + 1]) opts.suite = argv[++i];
    else if (a === '--baseUrl' && argv[i + 1]) opts.baseUrl = argv[++i];
    else if (a === '--soak') opts.soak = true;
    else if (a === '--dry-run') opts.dryRun = true;
  }

  if (!['all', 'core', 'perf'].includes(opts.suite)) {
    throw new Error(`Invalid --suite "${opts.suite}". Expected all|core|perf.`);
  }
  return opts;
}

function resolveAvailableFlows() {
  const existing = fs.existsSync(MAESTRO_FLOWS_DIR)
    ? new Set(fs.readdirSync(MAESTRO_FLOWS_DIR))
    : new Set();

  const singles = SINGLE_FLOWS_ORDER.filter((f) => existing.has(f));
  const pairs = PAIRED_FLOW_GROUPS.filter((g) => existing.has(g.a) && existing.has(g.b));
  return { singles, pairs };
}

function printDryRunPlan(opts, { singles, pairs }) {
  const plan = {
    mode: 'DRY_RUN',
    devices: { deviceA: opts.deviceA, deviceB: opts.deviceB },
    appId: APP_ID,
    suite: opts.suite,
    baseUrl: opts.baseUrl,
    soak: opts.soak,
    steps: [
      { step: 1, name: 'Verify ADB devices & app installation', targets: [opts.deviceA, opts.deviceB] },
      {
        step: 2,
        name: 'Start dual-device logcat watchers',
        logs: [
          path.join(REPORT_DIR, `logcat-${opts.deviceA}.log`),
          path.join(REPORT_DIR, `logcat-${opts.deviceB}.log`),
        ],
      },
      ...(opts.suite === 'all' || opts.suite === 'core'
        ? [
            {
              step: 3,
              name: 'Backend realtime suite',
              command: `node ${BACKEND_SUITE_PATH} --baseUrl ${opts.baseUrl}`,
            },
            {
              step: 4,
              name: 'Single-device Maestro flows (Device A)',
              flows: singles.map((f) => path.join(MAESTRO_FLOWS_DIR, f)),
            },
            {
              step: 5,
              name: 'Paired dual-device Maestro flows (Device A || Device B)',
              pairs: pairs.map((p) => ({
                name: p.name,
                deviceA: path.join(MAESTRO_FLOWS_DIR, p.a),
                deviceB: path.join(MAESTRO_FLOWS_DIR, p.b),
              })),
            },
          ]
        : []),
      ...(opts.suite === 'all' || opts.suite === 'perf'
        ? [
            {
              step: 6,
              name: 'ADB performance & stability harness',
              devices: [opts.deviceA, opts.deviceB],
              soak: opts.soak,
              netDrop: true,
            },
          ]
        : []),
      {
        step: 7,
        name: 'Write QA reports',
        outputs: [REPORT_MD_PATH, REPORT_JSON_PATH],
      },
    ],
  };

  console.log('=== Dual-Device QA Execution Plan (Dry Run) ===');
  console.log(JSON.stringify(plan, null, 2));
}

async function verifyAdbDeviceAndApp(serial) {
  const { stdout: devOut } = await execFileAsync('adb', ['devices']);
  const connected = devOut
    .split('\n')
    .slice(1)
    .map((l) => l.trim())
    .filter((l) => l.endsWith('\tdevice') || /\s+device$/.test(l))
    .map((l) => l.split(/\s+/)[0]);

  if (!connected.includes(serial)) {
    throw new Error(`ADB device "${serial}" not connected. Connected devices: ${connected.join(', ') || 'none'}`);
  }

  const { stdout: pkgOut } = await execFileAsync('adb', ['-s', serial, 'shell', 'pm', 'path', APP_ID]);
  if (!pkgOut.includes('package:')) {
    throw new Error(`App "${APP_ID}" is not installed on device "${serial}".`);
  }

  let pid = '';
  try {
    const { stdout: pidOut } = await execFileAsync('adb', ['-s', serial, 'shell', 'pidof', APP_ID]);
    pid = pidOut.trim();
  } catch {
    pid = '';
  }

  let fgOut = '';
  try {
    const { stdout } = await execFileAsync('adb', ['-s', serial, 'shell', 'dumpsys', 'window', 'windows']);
    fgOut = stdout;
  } catch {
    fgOut = '';
  }
  const inForeground = fgOut.includes(APP_ID);

  if (!pid || !inForeground) {
    console.log(`[Preflight] Waking and launching ${APP_ID} on ${serial}...`);
    await execFileAsync('adb', ['-s', serial, 'shell', 'input', 'keyevent', 'KEYCODE_WAKEUP']).catch(() => {});
    await execFileAsync('adb', ['-s', serial, 'shell', 'am', 'start', '-W', '-n', `${APP_ID}/.MainActivity`]);
    await new Promise((r) => setTimeout(r, 1500));
    const { stdout: pidCheck } = await execFileAsync('adb', ['-s', serial, 'shell', 'pidof', APP_ID]).catch(() => ({ stdout: '' }));
    pid = pidCheck.trim();
    if (!pid) {
      throw new Error(`Failed to verify live PID for "${APP_ID}" on device "${serial}".`);
    }
  }
  console.log(`[Preflight] ${serial}: ${APP_ID} live (PID ${pid})`);
}

function runSubprocess(cmd, args, { cwd = MOBILE_ROOT, env = process.env } = {}) {
  return new Promise((resolve) => {
    const start = Date.now();
    const child = spawn(cmd, args, { cwd, env, stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (d) => (stdout += d.toString('utf8')));
    child.stderr.on('data', (d) => (stderr += d.toString('utf8')));
    child.on('close', (code) => {
      resolve({
        command: `${cmd} ${args.join(' ')}`,
        exitCode: code ?? 1,
        passed: code === 0,
        durationMs: Date.now() - start,
        stdoutTail: stdout.slice(-2000),
        stderrTail: stderr.slice(-1000),
      });
    });
    child.on('error', (err) => {
      resolve({
        command: `${cmd} ${args.join(' ')}`,
        exitCode: 1,
        passed: false,
        durationMs: Date.now() - start,
        stdoutTail: stdout.slice(-2000),
        stderrTail: err.message,
      });
    });
  });
}

function findLatestMaestroDebugArtifacts(flowName) {
  const testsRoot = path.join(process.env.HOME || '/home/shahid', '.maestro/tests');
  if (!fs.existsSync(testsRoot)) return { screenshot: null, dir: null };
  try {
    const dirs = fs.readdirSync(testsRoot).sort().reverse();
    for (const d of dirs.slice(0, 6)) {
      const fullDir = path.join(testsRoot, d);
      if (!fs.statSync(fullDir).isDirectory()) continue;
      const files = fs.readdirSync(fullDir);
      const hasFlow = files.some((f) => f.includes(flowName.replace('.yaml', '')) || f.endsWith('.png'));
      if (hasFlow) {
        const png = files.find((f) => f.endsWith('.png'));
        return { screenshot: png ? path.join(fullDir, png) : null, dir: fullDir };
      }
    }
  } catch {
    // ignore
  }
  return { screenshot: null, dir: null };
}

function extractFailureLine(stdoutTail = '', stderrTail = '') {
  const combined = `${stdoutTail}\n${stderrTail}`.split('\n').map((l) => l.trim()).filter(Boolean);
  const match = combined.find((l) => /FAILED|Assertion|Exception|Error:|Timed out|not visible/i.test(l));
  return match || combined[combined.length - 1] || '';
}

async function runMaestroFlow(device, flowFile, accountKey = 'A') {
  const flowPath = path.join(MAESTRO_FLOWS_DIR, flowFile);
  const acct = DEVICE_ACCOUNTS[accountKey] || DEVICE_ACCOUNTS.A;
  console.log(`[Maestro] Starting ${flowFile} on ${device} (${acct.EMAIL})...`);
  const args = [
    '--device', device,
    'test',
    '-e', `APP_ID=${APP_ID}`,
    '-e', `EMAIL=${acct.EMAIL}`,
    '-e', `PASSWORD=${acct.PASSWORD}`,
    '-e', `PEER_HANDLE=${acct.PEER_HANDLE}`,
    '-e', `PEER_NAME=${acct.PEER_NAME}`,
    flowPath,
  ];
  const res = await runSubprocess('maestro', args, { env: buildMaestroEnv() });
  const failureLine = res.passed ? '' : extractFailureLine(res.stdoutTail, res.stderrTail);
  const debug = res.passed ? { screenshot: null, dir: null } : findLatestMaestroDebugArtifacts(flowFile);
  console.log(`[Maestro] ${res.passed ? 'PASS' : 'FAIL'} ${flowFile} on ${device} (${res.durationMs}ms)${failureLine ? ` — ${failureLine}` : ''}`);
  return { ...res, failureLine, screenshot: debug.screenshot, maestroDebugDir: debug.dir };
}

function buildMarkdownReport(summary) {
  const lines = [
    '# Dual-Device Full QA Report',
    '',
    `- **Timestamp:** ${summary.timestamp}`,
    `- **Suite:** \`${summary.suite}\``,
    `- **Base URL:** \`${summary.baseUrl}\``,
    `- **Device A:** \`${summary.devices.deviceA}\``,
    `- **Device B:** \`${summary.devices.deviceB}\``,
    `- **Overall Status:** ${summary.passed ? 'PASS' : 'FAIL'}`,
    '',
  ];

  if (summary.backend) {
    lines.push('## Backend Realtime Suite', '');
    lines.push(`- Status: ${summary.backend.passed ? 'PASS' : 'FAIL'} (${summary.backend.durationMs}ms)`);
    lines.push('');
  }

  if (summary.maestro.singles.length || summary.maestro.pairs.length) {
    lines.push('## Maestro UI Flows', '');
    lines.push('| Flow / Pair | Device(s) | Status | Duration (ms) | Failure / Artifact |');
    lines.push('|---|---|---|---|---|');
    for (const r of summary.maestro.singles) {
      const note = r.passed ? '-' : `${r.failureLine || 'Failed'}${r.screenshot ? ` (screenshot: \`${r.screenshot}\`)` : ''}`;
      lines.push(`| ${r.flow} | ${summary.devices.deviceA} | ${r.passed ? 'PASS' : 'FAIL'} | ${r.durationMs} | ${note} |`);
    }
    for (const p of summary.maestro.pairs) {
      const noteA = p.resultA.passed ? '-' : `${p.resultA.failureLine || 'Failed'}${p.resultA.screenshot ? ` (screenshot: \`${p.resultA.screenshot}\`)` : ''}`;
      const noteB = p.resultB.passed ? '-' : `${p.resultB.failureLine || 'Failed'}${p.resultB.screenshot ? ` (screenshot: \`${p.resultB.screenshot}\`)` : ''}`;
      lines.push(`| ${p.name} (A: ${p.flowA}) | ${summary.devices.deviceA} | ${p.resultA.passed ? 'PASS' : 'FAIL'} | ${p.resultA.durationMs} | ${noteA} |`);
      lines.push(`| ${p.name} (B: ${p.flowB}) | ${summary.devices.deviceB} | ${p.resultB.passed ? 'PASS' : 'FAIL'} | ${p.resultB.durationMs} | ${noteB} |`);
    }
    lines.push('');
  }

  if (summary.perf.length) {
    lines.push('## ADB Performance & Stability', '');
    lines.push('| Device | Cold Avg (ms) | Warm Avg (ms) | Janky (%) | p95 (ms) | Mem Delta (MB) | Net Drop | Soak | Status |');
    lines.push('|---|---|---|---|---|---|---|---|---|');
    for (const p of summary.perf) {
      const net = p.networkDrop?.skipped ? 'SKIP' : p.networkDrop?.passed ? 'PASS' : 'FAIL';
      const soak = p.soak?.skipped ? 'SKIP' : p.soak?.passed ? 'PASS' : 'FAIL';
      lines.push(
        `| ${p.device} | ${p.launch.cold.avg} | ${p.launch.warm.avg} | ${p.frameStats.jankyPct} | ${p.frameStats.p95Ms} | ${p.memory.deltaMb ?? 'N/A'} | ${net} | ${soak} | ${p.passed ? 'PASS' : 'FAIL'} |`,
      );
    }
    lines.push('');
  }

  lines.push('## Logcat Watchers', '');
  for (const lw of summary.logcat) {
    lines.push(`- \`${lw.device}\`: ${lw.errorCount} matched error events -> \`${path.relative(MOBILE_ROOT, lw.outLogPath)}\``);
  }
  lines.push('');

  return lines.join('\n');
}

async function main() {
  const opts = parseArgs(process.argv);
  const availableFlows = resolveAvailableFlows();

  if (opts.dryRun) {
    printDryRunPlan(opts, availableFlows);
    process.exit(0);
  }

  fs.mkdirSync(REPORT_DIR, { recursive: true });

  await verifyAdbDeviceAndApp(opts.deviceA);
  await verifyAdbDeviceAndApp(opts.deviceB);

  const watcherA = startLogcatWatcher(opts.deviceA, path.join(REPORT_DIR, `logcat-${opts.deviceA}.log`));
  const watcherB = startLogcatWatcher(opts.deviceB, path.join(REPORT_DIR, `logcat-${opts.deviceB}.log`));

  const summary = {
    timestamp: new Date().toISOString(),
    suite: opts.suite,
    baseUrl: opts.baseUrl,
    devices: { deviceA: opts.deviceA, deviceB: opts.deviceB },
    backend: null,
    maestro: { singles: [], pairs: [] },
    perf: [],
    logcat: [],
    passed: true,
  };

  try {
    if (opts.suite === 'all' || opts.suite === 'core') {
      if (fs.existsSync(BACKEND_SUITE_PATH)) {
        summary.backend = await runSubprocess('node', [BACKEND_SUITE_PATH, '--baseUrl', opts.baseUrl]);
        if (!summary.backend.passed) summary.passed = false;
      } else {
        summary.backend = {
          passed: false,
          durationMs: 0,
          stderrTail: `Backend suite not found at ${BACKEND_SUITE_PATH}`,
        };
        summary.passed = false;
      }

      for (const flow of availableFlows.singles) {
        const res = await runMaestroFlow(opts.deviceA, flow, 'A');
        summary.maestro.singles.push({ flow, ...res });
        if (!res.passed) summary.passed = false;
      }

      for (const pair of availableFlows.pairs) {
        const [resultA, resultB] = await Promise.all([
          runMaestroFlow(opts.deviceA, pair.a, 'A'),
          runMaestroFlow(opts.deviceB, pair.b, 'B'),
        ]);
        summary.maestro.pairs.push({
          name: pair.name,
          flowA: pair.a,
          flowB: pair.b,
          resultA,
          resultB,
        });
        if (!resultA.passed || !resultB.passed) summary.passed = false;
      }
    }

    if (opts.suite === 'all' || opts.suite === 'perf') {
      const [perfA, perfB] = await Promise.all([
        runPerfSuite({ device: opts.deviceA, runs: 5, netDrop: true, soak: opts.soak }),
        runPerfSuite({ device: opts.deviceB, runs: 5, netDrop: true, soak: opts.soak }),
      ]);
      summary.perf.push(perfA, perfB);
      if (!perfA.passed || !perfB.passed) summary.passed = false;
    }
  } finally {
    summary.logcat = await Promise.all([watcherA.stop(), watcherB.stop()]);
  }

  fs.writeFileSync(REPORT_JSON_PATH, JSON.stringify(summary, null, 2), 'utf8');
  fs.writeFileSync(REPORT_MD_PATH, buildMarkdownReport(summary), 'utf8');

  console.log(`QA Reports written to:\n  - ${REPORT_MD_PATH}\n  - ${REPORT_JSON_PATH}`);
  process.exit(summary.passed ? 0 : 1);
}

main().catch((err) => {
  console.error('[run-dual-device-qa] Fatal:', err?.message || err);
  process.exit(1);
});
