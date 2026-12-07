/**
 * Live Real-File End-to-End Test for Autonomous Debug Agent
 */

const fs = require('fs');
const path = require('path');
const logIngestor = require('./log-ingestor');
const issueClusterer = require('./issue-clusterer');
const ContextCollector = require('./context-collector');
const AutoFixer = require('./auto-fixer');
const Validator = require('./validator');

const PROJECT_DIR = path.resolve(__dirname, '../..');
const TEST_FILE = path.join(PROJECT_DIR, 'src/components/TestAutoFixComponent.tsx');

console.log('🧪 Starting Live End-to-End Real-File Error Remediation Test...\n');

// 1. Create a component file with an un-guarded property access
const initialContent = `import React from 'react';
import { View, Text } from 'react-native';

interface Props {
  user?: {
    name: string;
  };
}

export const TestAutoFixComponent: React.FC<Props> = ({ user }) => {
  return (
    <View>
      <Text>{user.name}</Text>
    </View>
  );
};
`;

fs.writeFileSync(TEST_FILE, initialContent, 'utf8');
console.log(`📝 Step 1: Created test component file at src/components/TestAutoFixComponent.tsx`);

// 2. Simulate Metro reporting an undefined reference error
let capturedError = null;
logIngestor.once('error-detected', err => {
  capturedError = err;
});

logIngestor.processLine(
  `TypeError: Cannot read property 'name' of undefined in src/components/TestAutoFixComponent.tsx:12`,
  'METRO'
);

console.log(`🔍 Step 2: Agent detected error: ${capturedError ? capturedError.type : 'None'}`);

// 3. Cluster into issue
const issue = issueClusterer.processError(capturedError);
console.log(`📋 Step 3: Issue assigned -> ${issue.id} (${issue.rootCause})`);

// 4. Gather context
const collector = new ContextCollector(PROJECT_DIR);
const context = collector.gatherIssueContext(issue);
console.log(`📂 Step 4: Context gathered for file: ${context.fileContexts[0]?.relativePath}`);

// 5. Apply auto-fix (optional chaining guard addition)
const fixer = new AutoFixer();
const fixResult = fixer.applyFix(issue, context);
console.log(`⚡ Step 5: Auto-fix applied: ${fixResult.applied} (File: ${fixResult.filePath})`);

// Read modified content to verify optional chaining `user?.name` was inserted
const updatedContent = fs.readFileSync(TEST_FILE, 'utf8');
const hasOptionalChaining = updatedContent.includes('user?.name');
console.log(`🔎 Step 6: Verified code modification -> Optional chaining user?.name inserted: ${hasOptionalChaining}`);

// 6. Validate via TypeScript and Architecture tests
const validator = new Validator(PROJECT_DIR);
const valResults = validator.runValidationSuite();
console.log(`✅ Step 7: TypeScript validation -> ${valResults.results.TypeScript ? 'PASSED' : 'FAILED'}`);
console.log(`✅ Step 8: Architecture tests -> ${valResults.results.Tests ? 'PASSED' : 'FAILED'}`);

// 7. Cleanup test file
if (fs.existsSync(TEST_FILE)) {
  fs.unlinkSync(TEST_FILE);
  console.log(`🧹 Step 9: Cleaned up temporary test file.`);
}

if (fixResult.applied && hasOptionalChaining && valResults.success) {
  console.log('\n🎉 DEMONSTRATION SUCCESS: The Autonomous Debug Agent automatically detected the undefined property access, gathered context, inserted optional chaining (user?.name), validated the codebase, and verified clean compilation!');
} else {
  console.error('\n❌ DEMONSTRATION FAILED');
  process.exit(1);
}
