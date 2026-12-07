/**
 * Real Skills & Project Rules Discovery
 *
 * Scans local Antigravity builtin skills, installed plugin skills, and repo .agents/rules
 * without inventing fictional skills. Newly discovered skills default to UNREVIEWED and disabled
 * until explicitly reviewed/approved in the Command Center.
 */

import fs from 'fs';
import os from 'os';
import path from 'path';
import Database from 'better-sqlite3';

export interface DiscoveredSkill {
  skill_id: string;
  name: string;
  source_type: 'builtin' | 'plugin' | 'project_rule';
  source_path: string;
  version: string;
  description: string;
}

function parseFrontmatter(content: string): { name?: string; description?: string; version?: string } {
  const match = content.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!match) return {};
  const out: Record<string, string> = {};
  for (const line of match[1].split('\n')) {
    const idx = line.indexOf(':');
    if (idx > 0) {
      const k = line.slice(0, idx).trim();
      const v = line.slice(idx + 1).trim().replace(/^["']|["']$/g, '');
      if (v) out[k] = v;
    }
  }
  return out;
}

function walkSkillFiles(dir: string, depth = 0): string[] {
  if (depth > 3 || !fs.existsSync(dir)) return [];
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkSkillFiles(full, depth + 1));
    } else if (entry.isFile() && entry.name === 'SKILL.md') {
      results.push(full);
    }
  }
  return results;
}

export function discoverAndSyncSkills(db: Database.Database, repoRoot = process.cwd()): DiscoveredSkill[] {
  const discovered: DiscoveredSkill[] = [];
  const home = os.homedir();

  // 1. Builtin Antigravity skills
  const builtinDir = path.join(home, '.gemini/antigravity/builtin/skills');
  for (const file of walkSkillFiles(builtinDir)) {
    const folder = path.basename(path.dirname(file));
    const fm = parseFrontmatter(fs.readFileSync(file, 'utf8'));
    discovered.push({
      skill_id: `builtin:${folder}`,
      name: fm.name || folder,
      source_type: 'builtin',
      source_path: file,
      version: fm.version || 'builtin',
      description: fm.description || `Builtin skill (${folder})`,
    });
  }

  // 2. Installed plugin skills
  const pluginsDir = path.join(home, '.gemini/config/plugins');
  for (const file of walkSkillFiles(pluginsDir)) {
    const rel = path.relative(pluginsDir, file);
    const pluginName = rel.split(path.sep)[0] || 'plugin';
    const folder = path.basename(path.dirname(file));
    const fm = parseFrontmatter(fs.readFileSync(file, 'utf8'));
    discovered.push({
      skill_id: `plugin:${pluginName}:${fm.name || folder}`,
      name: fm.name || folder,
      source_type: 'plugin',
      source_path: file,
      version: fm.version || 'plugin',
      description: fm.description || `Plugin skill from ${pluginName}`,
    });
  }

  // 3. Project governance rules in .agents/rules
  const rulesDir = path.join(repoRoot, '.agents/rules');
  if (fs.existsSync(rulesDir)) {
    for (const entry of fs.readdirSync(rulesDir, { withFileTypes: true })) {
      if (entry.isFile() && entry.name.endsWith('.md')) {
        const full = path.join(rulesDir, entry.name);
        const name = entry.name.replace(/\.md$/, '');
        discovered.push({
          skill_id: `rule:${name}`,
          name,
          source_type: 'project_rule',
          source_path: full,
          version: 'repo',
          description: `Project governance rule (${entry.name})`,
        });
      }
    }
  }

  const now = Date.now();
  const upsert = db.prepare(`
    INSERT INTO skills_registry (skill_id, name, source_type, source_path, version, description, discovered_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(skill_id) DO UPDATE SET
      name = excluded.name,
      source_path = excluded.source_path,
      version = excluded.version,
      description = excluded.description
  `);

  const tx = db.transaction(() => {
    for (const s of discovered) {
      upsert.run(s.skill_id, s.name, s.source_type, s.source_path, s.version, s.description, now);
    }
  });
  tx();

  return discovered;
}

