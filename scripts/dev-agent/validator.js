/**
 * Verification Loop Runner & Circuit Breaker
 */

const { execSync } = require('child_process');
const path = require('path');

class Validator {
  constructor(projectDir = path.resolve(__dirname, '../..')) {
    this.projectDir = projectDir;
    this.maxAttemptsPerIssue = 3;
  }

  runTypeScriptValidation() {
    try {
      execSync('npx tsc --noEmit', { cwd: this.projectDir, stdio: 'pipe' });
      return { success: true };
    } catch (e) {
      return {
        success: false,
        output: e.stdout ? e.stdout.toString() : (e.message || '')
      };
    }
  }

  runArchitectureTests() {
    try {
      execSync('node tests/mobile-architecture.test.js', { cwd: this.projectDir, stdio: 'pipe' });
      return { success: true };
    } catch (e) {
      return {
        success: false,
        output: e.stdout ? e.stdout.toString() : (e.message || '')
      };
    }
  }

  runValidationSuite() {
    const tsResult = this.runTypeScriptValidation();
    const archResult = this.runArchitectureTests();

    const allPassed = tsResult.success && archResult.success;
    return {
      success: allPassed,
      results: {
        TypeScript: tsResult.success,
        Tests: archResult.success
      },
      details: {
        tsOutput: tsResult.output,
        archOutput: archResult.output
      }
    };
  }

  checkCircuitBreaker(issue) {
    if (issue.attempts >= this.maxAttemptsPerIssue) {
      return {
        tripped: true,
        report: this.generateEscalationReport(issue)
      };
    }
    return { tripped: false };
  }

  generateEscalationReport(issue) {
    return [
      `\n======================================================`,
      `⚠️ UNABLE TO AUTOMATICALLY RESOLVE ${issue.id}`,
      `======================================================`,
      `Root error:`,
      `  ${issue.rootCause}`,
      ``,
      `What I investigated:`,
      `  Collected file context for ${issue.affectedFiles.join(', ')}`,
      `  Attempted auto-remediation ${issue.attempts} times`,
      ``,
      `Files involved:`,
      `  ${issue.affectedFiles.map(f => `• ${f}`).join('\n  ')}`,
      ``,
      `Attempts:`,
      `  ${issue.attempts} (Reached maximum safe threshold)`,
      ``,
      `Recommended next investigation:`,
      `  Inspect the referenced code logic manually or check for structural/dependency changes.`,
      `======================================================\n`
    ].join('\n');
  }
}

module.exports = Validator;
