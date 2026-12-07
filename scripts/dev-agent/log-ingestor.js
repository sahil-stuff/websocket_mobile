/**
 * Log Ingestor & Normalizer for Autonomous Debug Agent
 */

const EventEmitter = require('events');

class LogIngestor extends EventEmitter {
  constructor() {
    super();
    this.privacyRegexes = [
      /bearer\s+[a-zA-Z0-9\-\._~\+\/]+=*/gi,
      /password["']?\s*:\s*["'][^"']+["']/gi,
      /token["']?\s*:\s*["'][^"']+["']/gi,
      /secret["']?\s*:\s*["'][^"']+["']/gi,
    ];
  }

  sanitize(text) {
    if (!text || typeof text !== 'string') return '';
    let sanitized = text;
    for (const regex of this.privacyRegexes) {
      sanitized = sanitized.replace(regex, '[REDACTED_SENSITIVE_DATA]');
    }
    return sanitized;
  }

  processLine(line, source = 'METRO') {
    if (!line || typeof line !== 'string') return;
    const cleanLine = this.sanitize(line.trim());
    if (!cleanLine) return;

    // Detect error patterns
    const errorPattern = this.detectErrorPattern(cleanLine, source);
    if (errorPattern) {
      this.emit('error-detected', {
        raw: cleanLine,
        source,
        timestamp: new Date().toISOString(),
        ...errorPattern
      });
    }
  }

  detectErrorPattern(line, source) {
    // 1. Missing or unresolved module import
    const unresolvedImportMatch = line.match(/(?:Unable to resolve module|Cannot find module)\s+['"]([^'"]+)['"]/i) ||
                                 line.match(/Module not found:\s*Error:\s*Can't resolve\s+['"]([^'"]+)['"]/i) ||
                                 line.match(/Cannot find module ['"]([^'"]+)['"] or its corresponding type declarations/i);
    if (unresolvedImportMatch) {
      return {
        type: 'MISSING_IMPORT',
        moduleName: unresolvedImportMatch[1],
        fileMatch: this.extractFilePath(line),
        severity: 'HIGH'
      };
    }

    // 2. TypeScript Error
    const tsMatch = line.match(/(.+)\((\d+),(\d+)\):\s+error\s+(TS\d+):\s+(.+)/);
    if (tsMatch) {
      return {
        type: 'TYPESCRIPT_ERROR',
        filePath: tsMatch[1],
        lineNum: parseInt(tsMatch[2], 10),
        colNum: parseInt(tsMatch[3], 10),
        errorCode: tsMatch[4],
        message: tsMatch[5],
        severity: 'HIGH'
      };
    }

    // 3. Undefined Property / Reference Error
    const undefinedRefMatch = line.match(/TypeError:\s*Cannot read property\s+['"]([^'"]+)['"]\s+of\s+(undefined|null)/i) ||
                               line.match(/ReferenceError:\s*Property\s+['"]([^'"]+)['"]\s+doesn't exist/i) ||
                               line.match(/TypeError:\s*undefined is not an object\s*\(evaluating\s*['"]([^'"]+)['"]\)/i);
    if (undefinedRefMatch) {
      return {
        type: 'UNDEFINED_REFERENCE',
        propertyName: undefinedRefMatch[1],
        fileMatch: this.extractFilePath(line),
        severity: 'HIGH'
      };
    }

    // 4. WebSocket Error
    if (line.includes('WebSocket') || line.includes('Socket.io') || line.includes('ECONNREFUSED')) {
      if (line.includes('Connection failed') || line.includes('reconnect_failed') || line.includes('disconnect') || line.includes('stale socket')) {
        return {
          type: 'WEBSOCKET_ERROR',
          message: line,
          fileMatch: this.extractFilePath(line),
          severity: 'MEDIUM'
        };
      }
    }

    // 5. Android Logcat Exception
    if (source === 'ANDROID' && (line.includes('FATAL EXCEPTION') || line.includes('AndroidRuntime: E'))) {
      return {
        type: 'ANDROID_CRASH',
        message: line,
        severity: 'CRITICAL'
      };
    }

    // 6. Generic Syntax Error
    if (line.includes('SyntaxError') || line.includes('Unexpected token')) {
      return {
        type: 'SYNTAX_ERROR',
        message: line,
        fileMatch: this.extractFilePath(line),
        severity: 'HIGH'
      };
    }

    // 7. Gradle Native Build & Compilation Failures
    if (line.includes('BUILD FAILED') || line.includes('Plugin [id:') || line.includes('exited with non-zero code') || (line.includes(':compile') && line.includes('FAILED'))) {
      return {
        type: 'GRADLE_BUILD_FAILURE',
        message: line,
        severity: 'CRITICAL'
      };
    }

    return null;
  }

  extractFilePath(line) {
    const match = line.match(/([a-zA-Z0-9_\-\/\.]+\.(?:tsx?|jsx?)):?(\d+)?/);
    if (match) {
      return {
        file: match[1],
        line: match[2] ? parseInt(match[2], 10) : 1
      };
    }
    return null;
  }
}

module.exports = new LogIngestor();
