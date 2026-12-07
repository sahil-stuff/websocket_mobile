#!/usr/bin/env node

/**
 * Autonomous Debug Agent Launcher & Process Orchestrator
 */

const fs = require('fs');
const path = require('path');
const { spawn, execSync } = require('child_process');
const dashboard = require('./dashboard');
const logIngestor = require('./log-ingestor');
const issueClusterer = require('./issue-clusterer');
const ContextCollector = require('./context-collector');
const AutoFixer = require('./auto-fixer');
const Validator = require('./validator');

const PROJECT_DIR = path.resolve(__dirname, '../..');
const PID_FILE = path.join(PROJECT_DIR, '.ai-debug.pid');

// 1. Single Instance Guarantee
if (fs.existsSync(PID_FILE)) {
  try {
    const existingPid = parseInt(fs.readFileSync(PID_FILE, 'utf8'), 10);
    process.kill(existingPid, 0); // Test if PID is running
    console.log(`\x1b[33m⚠️ Autonomous Debug Agent is already running (PID: ${existingPid}). Skipping duplicate startup.\x1b[0m`);
    process.exit(0);
  } catch (e) {
    // Process not running, stale lock file
    fs.unlinkSync(PID_FILE);
  }
}

fs.writeFileSync(PID_FILE, process.pid.toString(), 'utf8');

const contextCollector = new ContextCollector(PROJECT_DIR);
const autoFixer = new AutoFixer();
const validator = new Validator(PROJECT_DIR);

let metroProcess = null;
let adbProcess = null;
let isProcessingFix = false;

// Clean exit handler
function cleanup() {
  dashboard.setLastAction('Shutting down gracefully...');
  if (fs.existsSync(PID_FILE)) {
    try { fs.unlinkSync(PID_FILE); } catch (e) {}
  }
  if (metroProcess) {
    try { metroProcess.kill('SIGINT'); } catch (e) {}
  }
  if (adbProcess) {
    try { adbProcess.kill('SIGINT'); } catch (e) {}
  }
  process.exit(0);
}

process.on('SIGINT', cleanup);
process.on('SIGTERM', cleanup);
process.on('exit', cleanup);

console.log('\n🚀 Initializing Autonomous Debug Agent for React Native...');
dashboard.render();

// 2. Start ADB Logcat Watcher (if device connected)
function startAdbWatcher() {
  try {
    const devices = execSync('adb devices', { encoding: 'utf8' });
    if (devices.includes('device')) {
      adbProcess = spawn('adb', ['logcat', '*:E'], { stdio: ['ignore', 'pipe', 'pipe'] });
      adbProcess.stdout.on('data', data => {
        const lines = data.toString().split('\n');
        for (const line of lines) {
          logIngestor.processLine(line, 'ANDROID');
        }
      });
      dashboard.updateWatcher('Android', true);
    } else {
      dashboard.updateWatcher('Android', false);
    }
  } catch (e) {
    dashboard.updateWatcher('Android', false);
  }
}

// 3. Start Expo / Metro Server
function startMetro() {
  const env = {
    ...process.env,
    ANDROID_HOME: '/home/shahid/Android/Sdk',
    PATH: `${process.env.PATH}:/home/shahid/Android/Sdk/platform-tools`
  };

  const args = process.argv.slice(2);
  const commandArgs = args.length > 0 ? args : ['expo', 'start', '--go', '--localhost', '-c'];

  const cmd = commandArgs[0] === 'npx' || commandArgs[0] === 'expo' ? commandArgs[0] : 'npx';
  const spawnArgs = commandArgs[0] === cmd ? commandArgs.slice(1) : commandArgs;

  metroProcess = spawn(cmd, spawnArgs, {
    cwd: PROJECT_DIR,
    env,
    stdio: ['inherit', 'pipe', 'pipe']
  });

  metroProcess.stdout.on('data', data => {
    const str = data.toString();
    process.stdout.write(str); // Forward output to user standard console
    const lines = str.split('\n');
    for (const line of lines) {
      logIngestor.processLine(line, 'METRO');
    }
  });

  metroProcess.stderr.on('data', data => {
    const str = data.toString();
    process.stderr.write(str);
    const lines = str.split('\n');
    for (const line of lines) {
      logIngestor.processLine(line, 'METRO');
    }
  });

  metroProcess.on('exit', code => {
    dashboard.setStatus('STOPPED');
    dashboard.setLastAction(`Metro process exited with code ${code}`);
    cleanup();
  });
}

// 4. Handle Error Events from Ingestor
logIngestor.on('error-detected', async error => {
  if (isProcessingFix) return; // Prevent concurrent fix thrashing
  isProcessingFix = true;

  try {
    const issue = issueClusterer.processError(error);
    dashboard.setStatus('INVESTIGATING');
    dashboard.setCurrentIssue(issue);
    dashboard.setLastAction(`Captured ${issue.type} in ${issue.affectedFiles.join(', ') || 'runtime'}`);

    const breaker = validator.checkCircuitBreaker(issue);
    if (breaker.tripped) {
      issueClusterer.markNeedsAttention(issue.id);
      dashboard.incrementNeedsAttention();
      dashboard.setStatus('PAUSED');
      console.log(breaker.report);
      isProcessingFix = false;
      return;
    }

    issue.attempts += 1;
    dashboard.setLastAction(`Gathering context for ${issue.id} (Attempt ${issue.attempts})...`);
    const context = contextCollector.gatherIssueContext(issue);

    dashboard.setLastAction(`Evaluating fix safety for ${issue.id}...`);
    const fixResult = autoFixer.applyFix(issue, context);

    if (fixResult.applied) {
      dashboard.setLastAction(`Applied fix to ${fixResult.filePath}. Running validation...`);
      const valSuite = validator.runValidationSuite();
      dashboard.setValidation(valSuite.results);

      if (valSuite.success) {
        issueClusterer.markResolved(issue.id);
        dashboard.incrementResolved();
        dashboard.setCurrentIssue(null);
        dashboard.setStatus('RUNNING');
        dashboard.setLastAction(`Successfully resolved ${issue.id}!`);
      } else {
        dashboard.setLastAction(`Validation failed after fix attempt for ${issue.id}.`);
      }
    } else {
      if (fixResult.confidence === 'LOW') {
        issueClusterer.markNeedsAttention(issue.id);
        dashboard.incrementNeedsAttention();
        dashboard.setStatus('NEEDS_ATTENTION');
        dashboard.setLastAction(`Paused on sensitive issue: ${fixResult.reason}`);
        console.log(`\n\x1b[33m⚠️ SENSITIVE ISSUE ESCALATION (${issue.id}): ${fixResult.reason}\x1b[0m\n`);
      } else {
        dashboard.setLastAction(`Could not auto-fix ${issue.id}: ${fixResult.reason}`);
      }
    }
  } catch (e) {
    dashboard.setLastAction(`Agent error during investigation: ${e.message}`);
  } finally {
    isProcessingFix = false;
  }
});

// Boot agent
startAdbWatcher();
startMetro();
