#!/usr/bin/env node
/**
 * TC-PERF-01..06: ADB Performance, Frame Smoothness, Memory Leak, Logcat,
 * Network-Drop Resilience & Soak Stability Harness for com.websocket.app.
 *
 * Usage:
 *   node scripts/qa/adb-perf-stability.mjs --device <serial> [--runs 5] [--net-drop] [--soak] [--out <jsonPath>]
 */

import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const execFileAsync = promisify(execFile);

export const APP_ID = 'com.websocket.app';
export const MAIN_ACTIVITY = `${APP_ID}/.MainActivity`;
export const COLD_LAUNCH_THRESHOLD_MS = 2500;
export const LOGCAT_PATTERNS = [
  /FATAL EXCEPTION/i,
  /ANR in/i,
  /ReactNativeJS.*Error/i,
  /ICE failed/i,
  /\bHTTP\s+(4\d{2}|5\d{2})\b/i,
  /\bstatus(?::|=|\s)+(4\d{2}|5\d{2})\b/i,
];

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function adb(device, args, { timeout = 30000 } = {}) {
  const fullArgs = device ? ['-s', device, ...args] : args;
  const { stdout, stderr } = await execFileAsync('adb', fullArgs, { timeout, maxBuffer: 10 * 1024 * 1024 });
  return { stdout: stdout || '', stderr: stderr || '' };
}

function statsFromNumbers(values) {
  if (!values.length) return { min: 0, avg: 0, max: 0, samples: [] };
  const min = Math.min(...values);
  const max = Math.max(...values);
  const avg = Math.round((values.reduce((a, b) => a + b, 0) / values.length) * 100) / 100;
  return { min, avg, max, samples: values };
}

function percentile(sorted, p) {
  if (!sorted.length) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return Math.round(sorted[idx] * 100) / 100;
}

/**
 * TC-PERF-01 & TC-PERF-02: Cold & Warm Launch Time via `am start -W`.
 */
export async function measureLaunchTimes(device, runs = 5) {
  const coldSamples = [];
  const warmSamples = [];

  for (let i = 0; i < runs; i++) {
    await adb(device, ['shell', 'am', 'force-stop', APP_ID]);
    await sleep(600);
    const { stdout } = await adb(device, ['shell', 'am', 'start', '-W', MAIN_ACTIVITY]);
    const match = stdout.match(/TotalTime:\s*(\d+)/i) || stdout.match(/WaitTime:\s*(\d+)/i);
    if (match) coldSamples.push(Number(match[1]));
    await sleep(1000);
  }

  for (let i = 0; i < runs; i++) {
    await adb(device, ['shell', 'input', 'keyevent', '3']); // KEYCODE_HOME
    await sleep(600);
    const { stdout } = await adb(device, ['shell', 'am', 'start', '-W', MAIN_ACTIVITY]);
    const match = stdout.match(/TotalTime:\s*(\d+)/i) || stdout.match(/WaitTime:\s*(\d+)/i);
    if (match) warmSamples.push(Number(match[1]));
    await sleep(800);
  }

  const cold = statsFromNumbers(coldSamples);
  const warm = statsFromNumbers(warmSamples);
  const passed = cold.samples.length > 0 && cold.avg <= COLD_LAUNCH_THRESHOLD_MS;

  return {
    thresholdColdMs: COLD_LAUNCH_THRESHOLD_MS,
    passed,
    cold,
    warm,
  };
}

/**
 * TC-PERF-03: UI Frame Smoothness / Jank via `dumpsys gfxinfo framestats`.
 */
export async function measureFrameStats(device) {
  await adb(device, ['shell', 'dumpsys', 'gfxinfo', APP_ID, 'reset']);
  // Perform a few light UI swipes so framestats has samples
  for (let i = 0; i < 4; i++) {
    await adb(device, ['shell', 'input', 'swipe', '500', '1400', '500', '600', '250']);
    await sleep(350);
  }

  const { stdout } = await adb(device, ['shell', 'dumpsys', 'gfxinfo', APP_ID, 'framestats']);

  // Parse raw PROFILEDATA frames if present (IntendedVsync=col 1, FrameCompleted=col 13 in ns)
  const frameDurationsMs = [];
  const profileBlocks = stdout.split('---PROFILEDATA---');
  if (profileBlocks.length >= 3) {
    const lines = profileBlocks[1].split('\n').map((l) => l.trim()).filter(Boolean);
    for (const line of lines) {
      if (line.startsWith('Flags,')) continue;
      const cols = line.split(',');
      if (cols.length >= 14 && cols[0] === '0') {
        const intended = Number(cols[1]);
        const completed = Number(cols[13]);
        if (Number.isFinite(intended) && Number.isFinite(completed) && completed > intended) {
          const ms = (completed - intended) / 1e6;
          if (ms > 0 && ms < 5000) frameDurationsMs.push(ms);
        }
      }
    }
  }

  let p95Ms = 0;
  let p99Ms = 0;
  let jankyPct = 0;
  let totalFrames = frameDurationsMs.length;

  if (frameDurationsMs.length > 0) {
    const sorted = [...frameDurationsMs].sort((a, b) => a - b);
    p95Ms = percentile(sorted, 95);
    p99Ms = percentile(sorted, 99);
    const janky = frameDurationsMs.filter((ms) => ms > 16.6).length;
    jankyPct = Math.round((janky / frameDurationsMs.length) * 10000) / 100;
  } else {
    // Fallback to summary lines
    const totalMatch = stdout.match(/Total frames rendered:\s*(\d+)/i);
    const jankyMatch = stdout.match(/Janky frames:\s*\d+\s*\(([\d.]+)%\)/i);
    const p95Match = stdout.match(/95th percentile:\s*(\d+)ms/i);
    const p99Match = stdout.match(/99th percentile:\s*(\d+)ms/i);
    totalFrames = totalMatch ? Number(totalMatch[1]) : 0;
    jankyPct = jankyMatch ? Number(jankyMatch[1]) : 0;
    p95Ms = p95Match ? Number(p95Match[1]) : 0;
    p99Ms = p99Match ? Number(p99Match[1]) : 0;
  }

  return {
    totalFrames,
    p95Ms,
    p99Ms,
    jankyPct,
    passed: jankyPct <= 15.0,
  };
}

export async function readTotalPssMb(device) {
  const { stdout } = await adb(device, ['shell', 'dumpsys', 'meminfo', APP_ID]);
  const match = stdout.match(/TOTAL\s+PSS:\s*(\d+)/i) || stdout.match(/TOTAL:\s*(\d+)/i);
  if (!match) return null;
  return Math.round((Number(match[1]) / 1024) * 100) / 100;
}

/**
 * TC-PERF-04: Memory Leak Check before/after screen cycles.
 */
export async function measureMemoryDelta(device) {
  const beforeMb = await readTotalPssMb(device);

  // Cycle app foreground/background + scroll interactions
  for (let i = 0; i < 5; i++) {
    await adb(device, ['shell', 'input', 'swipe', '500', '1300', '500', '500', '200']);
    await sleep(300);
    await adb(device, ['shell', 'input', 'swipe', '500', '500', '500', '1300', '200']);
    await sleep(300);
  }

  const afterMb = await readTotalPssMb(device);
  const deltaMb =
    beforeMb !== null && afterMb !== null ? Math.round((afterMb - beforeMb) * 100) / 100 : null;

  return {
    beforeMb,
    afterMb,
    deltaMb,
    passed: deltaMb === null ? false : deltaMb < 75,
  };
}

/**
 * TC-PERF-05: Live Dual-Device Logcat Watcher.
 * Streams `adb -s <id> logcat` and captures fatal/ANR/JS/ICE/HTTP-4xx-5xx lines.
 */
export function startLogcatWatcher(device, outLogPath) {
  fs.mkdirSync(path.dirname(outLogPath), { recursive: true });
  const stream = fs.createWriteStream(outLogPath, { flags: 'a' });
  const matchedEvents = [];

  // Clear ring buffer first (best effort)
  const proc = spawn('adb', ['-s', device, 'logcat', '-v', 'time'], {
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  let buffer = '';
  proc.stdout.on('data', (chunk) => {
    buffer += chunk.toString('utf8');
    const lines = buffer.split('\n');
    buffer = lines.pop() || '';
    for (const line of lines) {
      if (LOGCAT_PATTERNS.some((re) => re.test(line))) {
        stream.write(`${line}\n`);
        if (matchedEvents.length < 200) {
          matchedEvents.push(line.slice(0, 300));
        }
      }
    }
  });

  proc.stderr.on('data', (chunk) => {
    stream.write(`[logcat-stderr] ${chunk.toString('utf8')}`);
  });

  return {
    device,
    outLogPath,
    getEvents: () => matchedEvents,
    stop: async () => {
      try {
        proc.kill('SIGTERM');
      } catch {
        // ignore
      }
      await new Promise((resolve) => stream.end(resolve));
      return {
        device,
        outLogPath,
        errorCount: matchedEvents.length,
        sampleEvents: matchedEvents.slice(0, 20),
      };
    },
  };
}

export async function isAppAlive(device) {
  try {
    const { stdout } = await adb(device, ['shell', 'pidof', APP_ID]);
    return stdout.trim().length > 0;
  } catch {
    return false;
  }
}

/**
 * TC-PERF-05b: Network Drop Resilience (`svc wifi disable` / `enable`).
 */
export async function testNetworkDropResilience(device) {
  const aliveBefore = await isAppAlive(device);
  await adb(device, ['shell', 'svc', 'wifi', 'disable']);
  await sleep(4000);
  const aliveDuringDrop = await isAppAlive(device);
  await adb(device, ['shell', 'svc', 'wifi', 'enable']);
  await sleep(5000);
  const aliveAfterRecover = await isAppAlive(device);

  return {
    aliveBefore,
    aliveDuringDrop,
    aliveAfterRecover,
    passed: aliveDuringDrop && aliveAfterRecover,
  };
}

/**
 * TC-PERF-06: 10-minute Soak Stability Loop with periodic memory + crash sampling.
 */
export async function runSoakLoop(device, durationSeconds = 600, intervalSeconds = 30) {
  const samples = [];
  const start = Date.now();
  const end = start + durationSeconds * 1000;

  while (Date.now() < end) {
    const alive = await isAppAlive(device);
    const pssMb = await readTotalPssMb(device);
    samples.push({
      elapsedSec: Math.round((Date.now() - start) / 1000),
      alive,
      pssMb,
    });
    if (!alive) break;
    await adb(device, ['shell', 'input', 'swipe', '500', '1200', '500', '700', '200']).catch(() => {});
    const remaining = end - Date.now();
    if (remaining > 0) {
      await sleep(Math.min(intervalSeconds * 1000, remaining));
    }
  }

  const allAlive = samples.length > 0 && samples.every((s) => s.alive);
  return {
    durationSeconds,
    sampleCount: samples.length,
    allAlive,
    passed: allAlive,
    samples,
  };
}

function parseArgs(argv) {
  const args = {
    device: '',
    runs: 5,
    netDrop: false,
    soak: false,
    soakSeconds: 600,
    out: '',
  };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--device' && argv[i + 1]) args.device = argv[++i];
    else if (a === '--runs' && argv[i + 1]) args.runs = Number(argv[++i]) || 5;
    else if (a === '--net-drop') args.netDrop = true;
    else if (a === '--soak') args.soak = true;
    else if (a === '--soak-seconds' && argv[i + 1]) args.soakSeconds = Number(argv[++i]) || 600;
    else if (a === '--out' && argv[i + 1]) args.out = argv[++i];
  }
  return args;
}

export async function runPerfSuite({ device, runs = 5, netDrop = false, soak = false, soakSeconds = 600 }) {
  const report = {
    device,
    appId: APP_ID,
    timestamp: new Date().toISOString(),
    launch: await measureLaunchTimes(device, runs),
    frameStats: await measureFrameStats(device),
    memory: await measureMemoryDelta(device),
    networkDrop: netDrop ? await testNetworkDropResilience(device) : { skipped: true, passed: true },
    soak: soak ? await runSoakLoop(device, soakSeconds) : { skipped: true, passed: true },
  };

  report.passed =
    report.launch.passed &&
    report.frameStats.passed &&
    report.memory.passed &&
    report.networkDrop.passed &&
    report.soak.passed;

  return report;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const opts = parseArgs(process.argv);
  if (!opts.device) {
    console.error('Usage: node scripts/qa/adb-perf-stability.mjs --device <serial> [--runs 5] [--net-drop] [--soak] [--out <jsonPath>]');
    process.exit(2);
  }
  runPerfSuite(opts)
    .then((report) => {
      const json = JSON.stringify(report, null, 2);
      if (opts.out) {
        fs.mkdirSync(path.dirname(opts.out), { recursive: true });
        fs.writeFileSync(opts.out, json, 'utf8');
      }
      console.log(json);
      process.exit(report.passed ? 0 : 1);
    })
    .catch((err) => {
      console.error('[adb-perf-stability] Error:', err?.message || err);
      process.exit(1);
    });
}
