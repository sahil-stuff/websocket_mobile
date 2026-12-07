/**
 * Context Collector for Autonomous Debug Agent
 */

const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

class ContextCollector {
  constructor(projectDir = path.resolve(__dirname, '../..')) {
    this.projectDir = projectDir;
  }

  resolveFilePath(targetPath) {
    if (!targetPath) return null;
    if (path.isAbsolute(targetPath) && fs.existsSync(targetPath)) {
      return targetPath;
    }

    const candidatePaths = [
      path.join(this.projectDir, targetPath),
      path.join(this.projectDir, 'src', targetPath),
      path.join(this.projectDir, 'app', targetPath),
      path.join(this.projectDir, 'screens', targetPath)
    ];

    for (const cand of candidatePaths) {
      if (fs.existsSync(cand)) {
        return cand;
      }
    }
    return null;
  }

  collectFileContext(filePath, targetLine = 1, range = 10) {
    const absPath = this.resolveFilePath(filePath);
    if (!absPath || !fs.existsSync(absPath)) {
      return null;
    }

    const content = fs.readFileSync(absPath, 'utf8');
    const lines = content.split('\n');

    const startLine = Math.max(1, targetLine - range);
    const endLine = Math.min(lines.length, targetLine + range);

    const snippet = lines.slice(startLine - 1, endLine).map((l, i) => {
      const lineNo = startLine + i;
      const marker = lineNo === targetLine ? '=> ' : '   ';
      return `${marker}${lineNo}: ${l}`;
    }).join('\n');

    return {
      filePath: absPath,
      relativePath: path.relative(this.projectDir, absPath),
      totalLines: lines.length,
      targetLine,
      snippet,
      fullContent: content
    };
  }

  getGitStatus() {
    try {
      const output = execSync('git status --porcelain', { cwd: this.projectDir, encoding: 'utf8' });
      const lines = output.trim().split('\n').filter(Boolean);
      return lines.map(line => {
        const state = line.substring(0, 2).trim();
        const file = line.substring(3).trim();
        return { state, file };
      });
    } catch (e) {
      return [];
    }
  }

  gatherIssueContext(issue) {
    const gitStatus = this.getGitStatus();
    const fileContexts = [];

    for (const file of issue.affectedFiles) {
      const lineNum = issue.rawError.lineNum || (issue.rawError.fileMatch ? issue.rawError.fileMatch.line : 1);
      const ctx = this.collectFileContext(file, lineNum);
      if (ctx) {
        fileContexts.push(ctx);
      }
    }

    return {
      issue,
      fileContexts,
      gitStatus
    };
  }
}

module.exports = ContextCollector;
