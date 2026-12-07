/**
 * Autonomous Fix Engine & Safety Matrix Evaluator
 */

const fs = require('fs');
const path = require('path');

class AutoFixer {
  constructor() {
    this.sensitivePaths = [
      /auth/i,
      /keychain/i,
      /secureStore/i,
      /socketService/i,
      /reconnect/i,
      /security/i
    ];
  }

  evaluateConfidence(issue, context) {
    // Check if issue touches sensitive domain
    for (const ctx of context.fileContexts) {
      for (const pattern of this.sensitivePaths) {
        if (pattern.test(ctx.relativePath)) {
          return {
            isSafe: false,
            confidence: 'LOW',
            reason: `Issue affects sensitive component: ${ctx.relativePath}`
          };
        }
      }
    }

    if (issue.type === 'MISSING_IMPORT' || issue.type === 'UNDEFINED_REFERENCE' || issue.type === 'SYNTAX_ERROR' || issue.type === 'TYPESCRIPT_ERROR') {
      return {
        isSafe: true,
        confidence: 'HIGH',
        reason: `High confidence standard error fixable automatically`
      };
    }

    return {
      isSafe: false,
      confidence: 'MEDIUM',
      reason: `Requires human architectural review`
    };
  }

  applyFix(issue, context) {
    const confidence = this.evaluateConfidence(issue, context);
    if (!confidence.isSafe) {
      return {
        applied: false,
        reason: confidence.reason,
        confidence: confidence.confidence
      };
    }

    if (context.fileContexts.length === 0) {
      return {
        applied: false,
        reason: 'No target source file context found'
      };
    }

    const targetCtx = context.fileContexts[0];
    let content = targetCtx.fullContent;
    let modified = false;

    if (issue.type === 'MISSING_IMPORT') {
      const moduleName = issue.rawError.moduleName;
      if (moduleName && !content.includes(moduleName)) {
        // Add import statement at top
        const varName = moduleName.replace(/[^a-zA-Z0-9]/g, '');
        const importLine = moduleName.startsWith('.') || moduleName.startsWith('/')
          ? `import ${varName} from '${moduleName}';\n`
          : `import * as ${varName} from '${moduleName}';\n`;
        content = importLine + content;
        modified = true;
      }
    } else if (issue.type === 'UNDEFINED_REFERENCE') {
      const prop = issue.rawError.propertyName;
      if (prop) {
        // Safe replace property access with optional chaining if matching pattern
        const regex = new RegExp(`(\\b\\w+)\\.${prop}\\b`, 'g');
        if (regex.test(content)) {
          content = content.replace(regex, `$1?.${prop}`);
          modified = true;
        }
      }
    } else if (issue.type === 'SYNTAX_ERROR' || issue.type === 'TYPESCRIPT_ERROR') {
      // Fix missing bracket/semicolon or straightforward type annotation if recognizable
      const targetLineIndex = targetCtx.targetLine - 1;
      const lines = content.split('\n');
      if (lines[targetLineIndex]) {
        let line = lines[targetLineIndex];
        if (!line.endsWith(';') && !line.endsWith('{') && !line.endsWith('}') && !line.endsWith(',')) {
          lines[targetLineIndex] = line + ';';
          content = lines.join('\n');
          modified = true;
        }
      }
    }

    if (modified) {
      fs.writeFileSync(targetCtx.filePath, content, 'utf8');
      return {
        applied: true,
        filePath: targetCtx.relativePath,
        confidence: confidence.confidence
      };
    }

    return {
      applied: false,
      reason: 'Could not auto-generate targeted code modification'
    };
  }
}

module.exports = AutoFixer;
