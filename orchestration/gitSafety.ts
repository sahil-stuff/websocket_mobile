// Git Baseline, Safety Verification, and Scope Enforcement
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { execSync } from 'child_process';

export interface BaselineEntry {
  code: string;
  filePath: string;
  exists: boolean;
  sha256: string | null;
}

export interface BaselineManifest {
  timestamp: number;
  headCommit: string;
  entryCount: number;
  entries: BaselineEntry[];
}

export const BASELINE_FILE = path.resolve(process.cwd(), '.orchestrator/baseline_T0.json');

export function loadBaseline(): BaselineManifest {
  if (!fs.existsSync(BASELINE_FILE)) {
    throw new Error(`Baseline file not found at ${BASELINE_FILE}. Run baseline capture first.`);
  }
  return JSON.parse(fs.readFileSync(BASELINE_FILE, 'utf8'));
}

export function isFileInBaseline(filePath: string, baseline?: BaselineManifest): boolean {
  const bl = baseline || loadBaseline();
  const normalizedTarget = path.posix.normalize(filePath);
  return bl.entries.some(e => path.posix.normalize(e.filePath) === normalizedTarget);
}

export function verifyMainTreeIntegrity(baseline?: BaselineManifest): { intact: boolean; violations: string[] } {
  const bl = baseline || loadBaseline();
  const currentStatus = execSync('git status --porcelain', { encoding: 'utf8' }).trim().split('\n').filter(Boolean);
  const violations: string[] = [];

  const baselineMap = new Map<string, BaselineEntry>();
  for (const entry of bl.entries) {
    baselineMap.set(path.posix.normalize(entry.filePath), entry);
  }

  for (const line of currentStatus) {
    const filePath = path.posix.normalize(line.substring(3).trim());
    if (!baselineMap.has(filePath)) {
      violations.push(`UNAUTHORIZED_NEW_MODIFICATION: ${filePath}`);
    }
  }

  return {
    intact: violations.length === 0,
    violations
  };
}

