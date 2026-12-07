/**
 * ASTRA Plans Recursive Discovery Engine
 *
 * Recursively scans planning documents, detects document hash changes,
 * extracts milestones, target files, acceptance criteria, and dependencies,
 * compares against existing codebase files, and populates SQLite task_metadata.
 */

import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import Database from 'better-sqlite3';
import { getDatabase } from './db';
import { TaskEngine } from './taskEngine';

export interface DiscoveredMilestone {
  id: string;
  batchId: string;
  phaseId: string;
  title: string;
  sourceDoc: string;
  sourceSection: string;
  targetFiles: string[];
  existingFiles: string[];
  missingFiles: string[];
  acceptanceCriteria: string[];
  agentRole: string;
  repoRoot: string;
  requiresDesignReview: boolean;
  requiresSecurityReview: boolean;
  requiresPhysicalDevice: boolean;
  dependencies: string[];
}

export interface DiscoveryReport {
  plansDir: string;
  documentsScanned: number;
  changedDocuments: string[];
  milestonesDiscovered: DiscoveredMilestone[];
  conflictsOrGaps: string[];
}

const DEFAULT_BACKEND_ROOT = '/home/shahid/projects/WebSocket';
const DEFAULT_MOBILE_ROOT = '/home/shahid/projects/WebSocket-Mobile';

function walkMarkdownFiles(dir: string, acc: string[] = []): string[] {
  if (!fs.existsSync(dir)) return acc;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkMarkdownFiles(full, acc);
    else if (entry.isFile() && entry.name.endsWith('.md')) acc.push(full);
  }
  return acc.sort();
}

function sha256File(filePath: string): string {
  return crypto.createHash('sha256').update(fs.readFileSync(filePath, 'utf8')).digest('hex');
}

function resolveAliasPath(rawPath: string, backendRoot: string, mobileRoot: string): string {
  const clean = rawPath.replace(/[`'"]/g, '').trim();
  if (clean.startsWith('W3/')) return path.join(backendRoot, 'location-service-3d', clean.slice(3));
  if (clean.startsWith('W/')) return path.join(backendRoot, clean.slice(2));
  if (clean.startsWith('M/')) return path.join(mobileRoot, clean.slice(2));
  return clean;
}

function inferBatchAndDeps(id: string): { phaseId: string; batchId: string; deps: string[] } {
  if (id.startsWith('P1.')) {
    const depMap: Record<string, string[]> = {
      'P1.01': [],
      'P1.02': [],
      'P1.03': ['P1.01', 'P1.02'],
      'P1.04': ['P1.03'],
      'P1.05': ['P1.04'],
      'P1.06': ['P1.03'],
      'P1.06a': ['P1.06'],
      'P1.07': ['P1.05', 'P1.06a'],
      'P1.08': ['P1.07'],
      'P1.09': ['P1.08'],
      'P1.10': ['P1.09'],
    };
    return { phaseId: 'ASTRA-P1', batchId: 'ASTRA-B1', deps: depMap[id] || [] };
  }
  if (id.startsWith('P2.')) {
    const depMap: Record<string, string[]> = {
      'P2.01': [],
      'P2.02': ['P2.01'],
      'P2.03': ['P2.02'],
      'P2.04': ['P2.03'],
      'P2.05': ['P2.02'],
      'P2.06': ['P2.01'],
      'P2.07': ['P2.01', 'P2.02', 'P2.03'],
    };
    return { phaseId: 'ASTRA-P2', batchId: 'ASTRA-B2', deps: depMap[id] || [] };
  }
  if (id.startsWith('P3.')) {
    const depMap: Record<string, string[]> = {
      'P3.01': [],
      'P3.02': ['P3.01'],
      'P3.03': ['P3.01', 'P3.02'],
      'P3.04': ['P3.02', 'P3.03'],
      'P3.05': [],
      'P3.06': ['P3.01'],
    };
    return { phaseId: 'ASTRA-P3', batchId: 'ASTRA-B3', deps: depMap[id] || [] };
  }
  if (id.startsWith('P4.')) {
    const depMap: Record<string, string[]> = {
      'P4.01': ['P3.04'],
      'P4.02': ['P4.01'],
      'P4.03': ['P4.01'],
      'P4.04': ['P4.01'],
      'P4.05': ['P4.01'],
      'P4.06': ['P2.05', 'P3.05'],
      'P4.07': ['P4.02', 'P4.03', 'P4.04', 'P4.05'],
    };
    return { phaseId: 'ASTRA-P4', batchId: 'ASTRA-B4', deps: depMap[id] || [] };
  }
  return { phaseId: 'ASTRA-P5', batchId: 'ASTRA-B5', deps: ['P1.10', 'P2.07', 'P4.07'] };
}

export function discoverPlans(options: {
  plansDir?: string;
  backendRoot?: string;
  mobileRoot?: string;
  db?: Database.Database;
  syncToDb?: boolean;
} = {}): DiscoveryReport {
  const mobileRoot = options.mobileRoot || DEFAULT_MOBILE_ROOT;
  const backendRoot = options.backendRoot || DEFAULT_BACKEND_ROOT;
  const plansDir = options.plansDir || path.join(mobileRoot, 'astra_plans');
  const db = options.db || getDatabase();
  const engine = new TaskEngine(db);

  const mdFiles = walkMarkdownFiles(plansDir);
  const changedDocuments: string[] = [];
  const milestonesDiscovered: DiscoveredMilestone[] = [];
  const conflictsOrGaps: string[] = [];

  for (const filePath of mdFiles) {
    const hash = sha256File(filePath);
    const prevDoc = db.prepare('SELECT sha256 FROM plan_documents WHERE file_path = ?').get(filePath) as { sha256: string } | undefined;
    const docChanged = !prevDoc || prevDoc.sha256 !== hash;
    if (docChanged) changedDocuments.push(filePath);

    const content = fs.readFileSync(filePath, 'utf8');
    const lines = content.split('\n');
    let currentSection = 'Root';
    const docMilestones: string[] = [];

    for (const line of lines) {
      if (line.startsWith('## ')) {
        currentSection = line.replace(/^#+\s*/, '').trim();
      }
      // Match roadmap table rows like: | P1.01 | files | work | exit check |
      const rowMatch = line.match(/^\|\s*(P[1-4]\.\d{2}a?)\s*\|\s*([^|]+)\|\s*([^|]+)(?:\|\s*([^|]+))?\|/);
      if (rowMatch) {
        const id = rowMatch[1].trim();
        const col2 = rowMatch[2].trim();
        const col3 = rowMatch[3].trim();
        const col4 = (rowMatch[4] || '').trim();
        docMilestones.push(id);

        const rawPaths = [...(col2.match(/(?:W3|W|M)\/[^\s,;)]+/g) || [])];
        const targetFiles = rawPaths.map((p) => resolveAliasPath(p, backendRoot, mobileRoot));
        const existingFiles = targetFiles.filter((p) => fs.existsSync(p));
        const missingFiles = targetFiles.filter((p) => !fs.existsSync(p));

        const { phaseId, batchId, deps } = inferBatchAndDeps(id);
        const isBackend = id.startsWith('P1.');
        const isMobileOnly = targetFiles.length > 0 && targetFiles.every((f) => f.startsWith(mobileRoot));
        const agentRole = isBackend
          ? (id === 'P1.10' ? 'qa_engineer' : 'backend_developer')
          : (id.endsWith('.07') ? 'qa_engineer' : isMobileOnly ? 'mobile_developer' : 'frontend_developer');

        const repoRoot = isMobileOnly ? mobileRoot : backendRoot;
        const requiresDesignReview = id.startsWith('P3.') || id.startsWith('P4.');
        const requiresSecurityReview = id.startsWith('P1.') || id === 'P2.04' || id === 'P3.02';
        const criteriaBlob = `${col3} ${col4}`.toLowerCase();
        const explicitNoDevice = /no_device_required|unit-only|server-only/.test(criteriaBlob);
        const explicitDeviceCue = /\b(?:physical[- ]device|real[- ]device|adb|device[- ]verification|on[- ]device|native gestures|safe areas)\b/.test(criteriaBlob);
        const requiresPhysicalDevice = !explicitNoDevice && (isMobileOnly || explicitDeviceCue);

        const milestone: DiscoveredMilestone = {
          id,
          batchId,
          phaseId,
          title: `${id}: ${col3.slice(0, 72)}`,
          sourceDoc: filePath,
          sourceSection: currentSection,
          targetFiles,
          existingFiles,
          missingFiles,
          acceptanceCriteria: col4 ? [col4] : [col3],
          agentRole,
          repoRoot,
          requiresDesignReview,
          requiresSecurityReview,
          requiresPhysicalDevice,
          dependencies: deps,
        };
        milestonesDiscovered.push(milestone);

        if (options.syncToDb !== false) {
          engine.registerPhase(phaseId, `ASTRA ${phaseId}`);
          engine.registerBatch(batchId, phaseId, `ASTRA ${batchId}`, id.startsWith('P1.') ? 'PLANNING_AUDIT' : 'APPROVED_EXECUTION');
          engine.registerTask({
            id,
            batchId,
            title: milestone.title,
            description: col3,
            agentRole,
            dependencies: deps,
          });

          db.prepare(`
            INSERT INTO task_metadata (
              task_id, milestone_id, source_doc, source_section, repo_root,
              lifecycle_stage, acceptance_criteria_json, target_files_json,
              requires_design_review, requires_security_review, requires_physical_device, needs_reassessment
            ) VALUES (?, ?, ?, ?, ?, 'DISCOVER', ?, ?, ?, ?, ?, ?)
            ON CONFLICT(task_id) DO UPDATE SET
              source_doc = excluded.source_doc,
              source_section = excluded.source_section,
              acceptance_criteria_json = excluded.acceptance_criteria_json,
              target_files_json = excluded.target_files_json,
              requires_physical_device = excluded.requires_physical_device,
              needs_reassessment = CASE WHEN ? = 1 THEN 1 ELSE task_metadata.needs_reassessment END
          `).run(
            id,
            id,
            filePath,
            currentSection,
            repoRoot,
            JSON.stringify(milestone.acceptanceCriteria),
            JSON.stringify(targetFiles),
            requiresDesignReview ? 1 : 0,
            requiresSecurityReview ? 1 : 0,
            requiresPhysicalDevice ? 1 : 0,
            docChanged && prevDoc ? 1 : 0,
            docChanged && prevDoc ? 1 : 0
          );
        }
      }
    }

    if (options.syncToDb !== false) {
      db.prepare(`
        INSERT INTO plan_documents (file_path, sha256, milestone_ids_json, last_scanned_at)
        VALUES (?, ?, ?, ?)
        ON CONFLICT(file_path) DO UPDATE SET
          sha256 = excluded.sha256,
          milestone_ids_json = excluded.milestone_ids_json,
          last_scanned_at = excluded.last_scanned_at
      `).run(filePath, hash, JSON.stringify(docMilestones), Date.now());
    }
  }

  // Flag known unresolved gates as explicit conflict/gap notices
  const openBlockers = db.prepare("SELECT task_id, decision_id FROM blockers_decisions WHERE status = 'OPEN'").all() as { task_id: string; decision_id: string }[];
  for (const b of openBlockers) {
    conflictsOrGaps.push(`${b.task_id}: OPEN decision ${b.decision_id}`);
  }

  return {
    plansDir,
    documentsScanned: mdFiles.length,
    changedDocuments,
    milestonesDiscovered,
    conflictsOrGaps,
  };
}

