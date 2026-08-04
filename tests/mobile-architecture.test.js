const fs = require('fs');
const path = require('path');

console.log('🧪 Starting Static File & Directory Structure Validation...\n');

let passedTests = 0;
let failedTests = 0;

function assert(condition, message) {
  if (condition) {
    console.log(`✅ PASS: ${message}`);
    passedTests++;
  } else {
    console.error(`❌ FAIL: ${message}`);
    failedTests++;
  }
}

// 1. Verify SecureStore Web LocalStorage Fallback
const secureStorePath = path.join(__dirname, '../src/core/storage/secureStore.ts');
assert(fs.existsSync(secureStorePath), 'secureStore.ts exists');
const secureStoreContent = fs.readFileSync(secureStorePath, 'utf8');
assert(secureStoreContent.includes("Platform.OS === 'web'"), 'secureStore.ts includes Platform.OS web fallback');
assert(secureStoreContent.includes('localStorage'), 'secureStore.ts uses window.localStorage on web platform');

// 2. Verify Session Restoration in Root Layout
const rootLayoutPath = path.join(__dirname, '../app/_layout.tsx');
assert(fs.existsSync(rootLayoutPath), 'app/_layout.tsx exists');
const rootLayoutContent = fs.readFileSync(rootLayoutPath, 'utf8');
assert(rootLayoutContent.includes('restoreSession'), 'app/_layout.tsx contains session restoration logic');
assert(rootLayoutContent.includes('getSecureItem'), 'app/_layout.tsx fetches token from secure store on boot');

// 3. Verify Theme Colors & Accents
const tokensPath = path.join(__dirname, '../src/theme/tokens.ts');
const tokensContent = fs.readFileSync(tokensPath, 'utf8');
assert(tokensContent.includes('#090d16'), 'Dark theme base color #090d16');
assert(tokensContent.includes('#0d59f2'), 'Primary electric blue accent #0d59f2');
assert(tokensContent.includes('#22c55e'), 'Presence emerald color #22c55e');

// 4. Verify Location Hub Sub-Stack Navigation
assert(fs.existsSync(path.join(__dirname, '../app/(tabs)/location/_layout.tsx')), 'Location Hub sub-stack layout exists');
assert(fs.existsSync(path.join(__dirname, '../app/(tabs)/location/index.tsx')), 'Location Hub map canvas exists');
assert(fs.existsSync(path.join(__dirname, '../app/(tabs)/location/dating.tsx')), 'Location Hub dating sub-stack exists');
assert(fs.existsSync(path.join(__dirname, '../app/(tabs)/location/events.tsx')), 'Location Hub events sub-stack exists');
assert(fs.existsSync(path.join(__dirname, '../app/(tabs)/location/geofences.tsx')), 'Location Hub geofences sub-stack exists');

console.log(`\n📊 STATIC VALIDATION SUMMARY: ${passedTests} Passed, ${failedTests} Failed.`);

if (failedTests > 0) {
  process.exit(1);
} else {
  console.log('🎉 STATIC FILE & STRUCTURE VALIDATION COMPLETE!');
}
