/**
 * Error Deduplication & Issue Clustering Engine
 */

const crypto = require('crypto');

class IssueClusterer {
  constructor() {
    this.issues = new Map();
    this.issueCounter = 0;
  }

  generateFingerprint(error) {
    const rawKey = `${error.type}:${error.moduleName || error.filePath || error.propertyName || error.message}:${error.severity}`;
    return crypto.createHash('md5').update(rawKey).digest('hex');
  }

  processError(error) {
    const fingerprint = this.generateFingerprint(error);

    if (this.issues.has(fingerprint)) {
      const existing = this.issues.get(fingerprint);
      existing.occurrences += 1;
      existing.lastSeen = new Date().toISOString();
      if (error.fileMatch && !existing.affectedFiles.includes(error.fileMatch.file)) {
        existing.affectedFiles.push(error.fileMatch.file);
      }
      return existing;
    } else {
      this.issueCounter += 1;
      const newIssue = {
        id: `ISSUE #${this.issueCounter}`,
        fingerprint,
        type: error.type,
        rootCause: this.summarizeRootCause(error),
        rawError: error,
        occurrences: 1,
        affectedFiles: error.fileMatch ? [error.fileMatch.file] : (error.filePath ? [error.filePath] : []),
        status: 'INVESTIGATING',
        attempts: 0,
        createdAt: new Date().toISOString(),
        lastSeen: new Date().toISOString()
      };

      this.issues.set(fingerprint, newIssue);
      return newIssue;
    }
  }

  summarizeRootCause(error) {
    switch (error.type) {
      case 'MISSING_IMPORT':
        return `Missing dependency/module import: '${error.moduleName}'`;
      case 'TYPESCRIPT_ERROR':
        return `TypeScript compiler error ${error.errorCode} in ${error.filePath}:${error.lineNum} - ${error.message}`;
      case 'UNDEFINED_REFERENCE':
        return `Undefined property access: '${error.propertyName}'`;
      case 'WEBSOCKET_ERROR':
        return `WebSocket connectivity issue: ${error.message}`;
      case 'ANDROID_CRASH':
        return `Android runtime crash: ${error.message}`;
      case 'SYNTAX_ERROR':
        return `Syntax error detected: ${error.message}`;
      default:
        return error.message || 'Unknown runtime exception';
    }
  }

  getIssue(idOrFingerprint) {
    if (this.issues.has(idOrFingerprint)) {
      return this.issues.get(idOrFingerprint);
    }
    for (const issue of this.issues.values()) {
      if (issue.id === idOrFingerprint) return issue;
    }
    return null;
  }

  markResolved(issueId) {
    const issue = this.getIssue(issueId);
    if (issue) {
      issue.status = 'RESOLVED';
    }
  }

  markNeedsAttention(issueId) {
    const issue = this.getIssue(issueId);
    if (issue) {
      issue.status = 'NEEDS_ATTENTION';
    }
  }
}

module.exports = new IssueClusterer();
