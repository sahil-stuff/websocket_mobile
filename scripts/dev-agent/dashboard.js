/**
 * Terminal UI Status Dashboard for Autonomous Debug Agent
 */

const readline = require('readline');

class Dashboard {
  constructor() {
    this.status = 'RUNNING';
    this.watchers = {
      Metro: true,
      ReactNative: true,
      TypeScript: true,
      Android: true,
      WebSocket: true,
    };
    this.currentIssue = null;
    this.lastAction = 'Monitoring processes';
    this.validation = {
      TypeScript: true,
      ESLint: true,
      Tests: true,
    };
    this.stats = {
      resolvedToday: 0,
      needsAttention: 0,
    };
  }

  updateWatcher(name, active) {
    this.watchers[name] = active;
    this.render();
  }

  setStatus(status) {
    this.status = status;
    this.render();
  }

  setCurrentIssue(issue) {
    this.currentIssue = issue;
    this.render();
  }

  setLastAction(action) {
    this.lastAction = action;
    this.render();
  }

  setValidation(results) {
    this.validation = { ...this.validation, ...results };
    this.render();
  }

  incrementResolved() {
    this.stats.resolvedToday += 1;
    this.render();
  }

  incrementNeedsAttention() {
    this.stats.needsAttention += 1;
    this.render();
  }

  render() {
    // Render clean status box in terminal
    const cyan = '\x1b[36m';
    const green = '\x1b[32m';
    const yellow = '\x1b[33m';
    const red = '\x1b[31m';
    const bold = '\x1b[1m';
    const reset = '\x1b[0m';

    const watcherStr = Object.entries(this.watchers)
      .map(([k, v]) => `${v ? green + '✓' : red + '✗'} ${k}${reset}`)
      .join('  ');

    const validationStr = Object.entries(this.validation)
      .map(([k, v]) => `${v ? green + '✓' : red + '✗'} ${k}${reset}`)
      .join('  ');

    const statusColor = this.status === 'RUNNING' ? green : this.status === 'INVESTIGATING' ? yellow : cyan;

    const issueText = this.currentIssue
      ? `${yellow}Investigating ${this.currentIssue.id} (${this.currentIssue.rootCause})${reset}`
      : `${green}None (System Healthy)${reset}`;

    const output = [
      `\n┌────────────────────────────────────────────────────────────────────────┐`,
      `│ ${bold}${cyan}🤖 AI DEBUGGER ● ${statusColor}${this.status}${reset}                                               │`,
      `├────────────────────────────────────────────────────────────────────────┤`,
      `│ Watching:   ${watcherStr}`,
      `│ Current:    ${issueText}`,
      `│ Last Action: ${this.lastAction}`,
      `│ Validation: ${validationStr}`,
      `│ Metrics:    Resolved Today: ${green}${this.stats.resolvedToday}${reset}  │  Needs Attention: ${yellow}${this.stats.needsAttention}${reset}`,
      `└────────────────────────────────────────────────────────────────────────┘\n`
    ].join('\n');

    process.stdout.write(output);
  }
}

module.exports = new Dashboard();
