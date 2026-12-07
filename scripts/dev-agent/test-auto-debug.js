/**
 * Automated Acceptance & Verification Test Suite for Autonomous Debug Agent
 */

const fs = require('fs');
const path = require('path');
const logIngestor = require('./log-ingestor');
const issueClusterer = require('./issue-clusterer');
const ContextCollector = require('./context-collector');
const AutoFixer = require('./auto-fixer');
const Validator = require('./validator');

const PROJECT_DIR = path.resolve(__dirname, '../..');

console.log('🧪 Starting Autonomous Debug Agent System Verification...\n');

let passed = 0;
let failed = 0;

function assert(condition, message) {
  if (condition) {
    console.log(`✅ PASS: ${message}`);
    passed++;
  } else {
    console.error(`❌ FAIL: ${message}`);
    failed++;
  }
}

// Test 1: Privacy Redaction Filter
const sensitiveLog = 'User login failed with Bearer eyJhbGciOiJIUzI1Ni... and password: "secretPassword123"';
const cleanLog = logIngestor.sanitize(sensitiveLog);
assert(!cleanLog.includes('secretPassword123'), 'Privacy filter redacts passwords');
assert(cleanLog.includes('[REDACTED_SENSITIVE_DATA]'), 'Privacy filter inserts redaction placeholder');

// Test 2: Log Ingestion & Error Pattern Recognition
let detectedError = null;
logIngestor.once('error-detected', err => {
  detectedError = err;
});

logIngestor.processLine("Unable to resolve module './missingModule' from 'src/services/testService.ts'", 'METRO');
assert(detectedError !== null, 'Detected error from Metro log stream');
assert(detectedError && detectedError.type === 'MISSING_IMPORT', 'Correctly categorized as MISSING_IMPORT');
assert(detectedError && detectedError.moduleName === './missingModule', 'Extracted target module name');

// Test 3: Issue Deduplication & Clustering
const issue1 = issueClusterer.processError(detectedError);
const issue2 = issueClusterer.processError(detectedError);
assert(issue1.id === issue2.id, 'Deduplicated duplicate error into single issue ID');
assert(issue2.occurrences === 2, 'Incremented occurrence count to 2');

// Test 4: Context Collection & Git Safety
const collector = new ContextCollector(PROJECT_DIR);
const context = collector.gatherIssueContext(issue1);
assert(context !== null, 'Context collector returned issue context');
assert(Array.isArray(context.gitStatus), 'Retrieved git modification status');

// Test 5: Safety Matrix Evaluation
const fixer = new AutoFixer();
const sensitiveIssue = {
  ...issue1,
  affectedFiles: ['src/core/storage/secureStore.ts']
};
const sensitiveContext = collector.gatherIssueContext(sensitiveIssue);
const confidence = fixer.evaluateConfidence(sensitiveIssue, sensitiveContext);
assert(confidence.confidence === 'LOW', 'Correctly flagged sensitive domain file as LOW confidence requiring human review');

// Test 6: Validation Runner & Circuit Breaker
const validator = new Validator(PROJECT_DIR);
const valResult = validator.runArchitectureTests();
assert(valResult.success === true, 'Architecture test validation suite passes');

const maxedIssue = { ...issue1, attempts: 3 };
const breaker = validator.checkCircuitBreaker(maxedIssue);
assert(breaker.tripped === true, 'Circuit breaker trips after maximum allowed fix attempts');
assert(breaker.report.includes('UNABLE TO AUTOMATICALLY RESOLVE'), 'Escalation report generated on circuit break');

console.log(`\n📊 DEBUG AGENT VERIFICATION SUMMARY: ${passed} Passed, ${failed} Failed.`);

if (failed > 0) {
  process.exit(1);
} else {
  console.log('🎉 ALL AUTONOMOUS DEBUG AGENT INTEGRATION TESTS PASSED!');
}
