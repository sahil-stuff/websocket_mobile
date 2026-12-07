#!/usr/bin/env node
/**
 * scripts/verify-build-env.js
 * 
 * Pre-flight verification script executed before building an APK or release bundle.
 * Ensures the build strictly targets the Render Cloud Backend:
 *   - https://websocket-chat-app-docker.onrender.com
 * Prevents any accidental baking of localhost, 10.0.2.2, or LAN IPs into exported APKs.
 */

const EXPECTED_RENDER_HOST = 'websocket-chat-app-docker.onrender.com';
const EXPECTED_RENDER_API = `https://${EXPECTED_RENDER_HOST}/api`;
const EXPECTED_RENDER_SOCKET = `https://${EXPECTED_RENDER_HOST}`;

console.log('\n======================================================');
console.log('🚀 EXPORTED APK PRE-FLIGHT ENVIRONMENT VERIFICATION');
console.log('======================================================');

// 1. Force Production Environment Flags
process.env.APP_ENV = 'production';
process.env.NODE_ENV = 'production';

// 2. Evaluate app.config.js
let appConfig;
try {
  const configModule = require('../app.config.js');
  appConfig = configModule.default || configModule;
  if (typeof appConfig === 'function') {
    appConfig = appConfig({ config: {} });
  }
} catch (err) {
  console.error('❌ Failed to load app.config.js:', err.message);
  process.exit(1);
}

const extra = appConfig?.expo?.extra || {};
const apiBaseUrl = extra.apiBaseUrl;
const socketServerUrl = extra.socketServerUrl;

console.log(`Checking configuration baked into APK:`);
console.log(`  - APP_ENV: ${process.env.APP_ENV}`);
console.log(`  - NODE_ENV: ${process.env.NODE_ENV}`);
console.log(`  - extra.apiBaseUrl: ${apiBaseUrl}`);
console.log(`  - extra.socketServerUrl: ${socketServerUrl}`);

const errors = [];

if (!apiBaseUrl || !apiBaseUrl.includes(EXPECTED_RENDER_HOST)) {
  errors.push(`Invalid apiBaseUrl: "${apiBaseUrl}". Must contain "${EXPECTED_RENDER_HOST}".`);
}

if (!socketServerUrl || !socketServerUrl.includes(EXPECTED_RENDER_HOST)) {
  errors.push(`Invalid socketServerUrl: "${socketServerUrl}". Must contain "${EXPECTED_RENDER_HOST}".`);
}

if (apiBaseUrl && (apiBaseUrl.includes('localhost') || apiBaseUrl.includes('10.0.2.2') || apiBaseUrl.includes('127.0.0.1'))) {
  errors.push(`apiBaseUrl contains local loopback origin: "${apiBaseUrl}". NEVER allowed in release APK.`);
}

if (socketServerUrl && (socketServerUrl.includes('localhost') || socketServerUrl.includes('10.0.2.2') || socketServerUrl.includes('127.0.0.1'))) {
  errors.push(`socketServerUrl contains local loopback origin: "${socketServerUrl}". NEVER allowed in release APK.`);
}

if (errors.length > 0) {
  console.error('\n❌ PRE-FLIGHT VERIFICATION FAILED:');
  for (const err of errors) {
    console.error(`  - ${err}`);
  }
  console.error('\nBuild aborted to prevent generating an unroutable APK.\n');
  process.exit(1);
}

console.log('\n✔ All pre-flight checks passed!');
console.log(`✔ Exported APK is strictly locked to Render Cloud Backend (${EXPECTED_RENDER_HOST}).\n`);
process.exit(0);

