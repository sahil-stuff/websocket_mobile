#!/usr/bin/env node
/**
 * scripts/reverse-devices.js
 * 
 * Automatically detects all connected Android devices/emulators via ADB
 * and reverses both:
 *   - tcp:4000 (Backend API & Socket.io)
 *   - tcp:8081 (Metro Bundler)
 * 
 * Supports both one-shot execution and continuous watch mode (--watch).
 */

const { execSync, spawn } = require('child_process');
const path = require('path');
const fs = require('fs');

// Locate ADB executable
function getAdbPath() {
  const androidHome = process.env.ANDROID_HOME || '/home/shahid/Android/Sdk';
  const candidate = path.join(androidHome, 'platform-tools', 'adb');
  if (fs.existsSync(candidate)) {
    return candidate;
  }
  return 'adb';
}

const ADB = getAdbPath();

function getConnectedDevices() {
  try {
    const output = execSync(`${ADB} devices -l`, { encoding: 'utf-8' });
    const lines = output.split('\n');
    const devices = [];

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('List of devices attached')) continue;

      // Lines look like: "emulator-5554 device product:..." or "897f17df device product:..."
      const parts = trimmed.split(/\s+/);
      if (parts.length >= 2 && parts[1] === 'device') {
        const id = parts[0];
        const modelMatch = trimmed.match(/model:([^\s]+)/);
        const productMatch = trimmed.match(/product:([^\s]+)/);
        const model = modelMatch ? modelMatch[1] : (productMatch ? productMatch[1] : 'Android Device');
        const isEmulator = id.startsWith('emulator-');
        devices.push({ id, model, isEmulator });
      }
    }
    return devices;
  } catch (err) {
    console.error('[reverse-devices] Error running adb devices:', err.message);
    return [];
  }
}

function reverseDevice(device) {
  const { id, model, isEmulator } = device;
  const tag = isEmulator ? 'Emulator' : 'Physical';

  try {
    // Reverse Backend port 4000
    execSync(`${ADB} -s ${id} reverse tcp:4000 tcp:4000`, { stdio: 'pipe' });
    // Reverse Metro port 8081
    execSync(`${ADB} -s ${id} reverse tcp:8081 tcp:8081`, { stdio: 'pipe' });

    // Verify
    const reverseList = execSync(`${ADB} -s ${id} reverse --list`, { encoding: 'utf-8' });
    const has4000 = reverseList.includes('tcp:4000');
    const has8081 = reverseList.includes('tcp:8081');

    if (has4000 && has8081) {
      console.log(`  ✔ [${tag}] ${id} (${model}): tcp:4000 (Backend) & tcp:8081 (Metro) reversed successfully`);
      return true;
    } else {
      console.warn(`  ⚠ [${tag}] ${id} (${model}): Partial reverse - 4000:${has4000}, 8081:${has8081}`);
      return false;
    }
  } catch (err) {
    console.error(`  ✖ [${tag}] ${id} (${model}): Failed to reverse ports - ${err.message}`);
    return false;
  }
}

function reverseAllDevices() {
  console.log(`\n[ADB Reverse] Scanning connected Android devices...`);
  const devices = getConnectedDevices();

  if (devices.length === 0) {
    console.log(`  ℹ No attached devices in 'device' state found.`);
    console.log(`  ℹ Connect an Android device with USB debugging enabled or launch an emulator.`);
    return 0;
  }

  console.log(`  Found ${devices.length} connected device(s):`);
  let successCount = 0;
  for (const device of devices) {
    if (reverseDevice(device)) {
      successCount++;
    }
  }

  console.log(`[ADB Reverse] Completed: ${successCount}/${devices.length} device(s) configured.\n`);
  return successCount;
}

// Watch mode: continuously monitor for device connections/reconnections
function startWatchMode() {
  console.log('[ADB Reverse] Starting device watch mode (polling every 3 seconds)...');
  console.log('Press Ctrl+C to stop.');

  let knownDevices = new Set();
  reverseAllDevices();
  const initial = getConnectedDevices();
  initial.forEach(d => knownDevices.add(d.id));

  setInterval(() => {
    const current = getConnectedDevices();
    const currentIds = new Set(current.map(d => d.id));

    // Check for newly connected devices
    for (const d of current) {
      if (!knownDevices.has(d.id)) {
        console.log(`\n[ADB Reverse] 🔔 New device detected: ${d.id} (${d.model})`);
        reverseDevice(d);
        knownDevices.add(d.id);
      }
    }

    // Check for disconnected devices
    for (const id of knownDevices) {
      if (!currentIds.has(id)) {
        console.log(`\n[ADB Reverse] 🔕 Device disconnected: ${id}`);
        knownDevices.delete(id);
      }
    }
  }, 3000);
}

// Entrypoint
const isWatch = process.argv.includes('--watch');
if (isWatch) {
  startWatchMode();
} else {
  reverseAllDevices();
}

