// Multi-Repository Workspace Isolation & Controlled Patch Integration Manager
import fs from 'fs';
import path from 'path';
import { execSync } from 'child_process';

export interface WorkspaceConfig {
  taskId: string;
  repoRoot: string;
  workspacePath: string;
}

export class WorkspaceManager {
  private defaultRepoRoot: string;

  constructor(repoRoot: string = process.cwd()) {
    this.defaultRepoRoot = repoRoot;
  }

  public createWorktree(taskId: string, repoRoot?: string): string {
    const targetRepo = repoRoot || this.defaultRepoRoot;
    const safeTaskId = taskId.toLowerCase().replace(/[^a-z0-9_-]/g, '-');
    const worktreePath = path.resolve(this.defaultRepoRoot, `.orchestrator/worktrees/${safeTaskId}`);

    if (fs.existsSync(worktreePath)) {
      return worktreePath;
    }

    fs.mkdirSync(path.dirname(worktreePath), { recursive: true });

    // Create detached worktree from HEAD of targetRepo
    execSync(`git worktree add --detach "${worktreePath}" HEAD`, {
      cwd: targetRepo,
      stdio: 'pipe',
    });

    // Symlink node_modules (and client/node_modules if present) for fast compilation without npm install
    const nodeModulePairs = [
      [path.resolve(targetRepo, 'node_modules'), path.resolve(worktreePath, 'node_modules')],
      [path.resolve(targetRepo, 'client/node_modules'), path.resolve(worktreePath, 'client/node_modules')],
    ];
    for (const [srcNm, dstNm] of nodeModulePairs) {
      if (fs.existsSync(srcNm) && !fs.existsSync(dstNm) && fs.existsSync(path.dirname(dstNm))) {
        fs.symlinkSync(srcNm, dstNm, 'dir');
      }
    }

    return worktreePath;
  }

  public exportPatch(taskId: string, worktreePath: string): { patchPath: string; patchContent: string; filesChanged: string[] } {
    const safeTaskId = taskId.toLowerCase().replace(/[^a-z0-9_-]/g, '-');
    const patchesDir = path.resolve(this.defaultRepoRoot, '.orchestrator/patches');
    fs.mkdirSync(patchesDir, { recursive: true });
    const patchPath = path.resolve(patchesDir, `${safeTaskId}.patch`);

    try {
      execSync('git add -N -A', { cwd: worktreePath, stdio: 'pipe' });
      execSync('git reset -q HEAD -- node_modules client/node_modules', { cwd: worktreePath, stdio: 'pipe' });
    } catch (e) {}

    const patchContent = execSync("git diff --binary --no-color --full-index HEAD -- . ':!node_modules' ':!*/node_modules'", {
      cwd: worktreePath,
      encoding: 'utf8',
    });

    fs.writeFileSync(patchPath, patchContent, 'utf8');

    const statusOutput = execSync("git status --porcelain -- . ':!node_modules' ':!*/node_modules'", { cwd: worktreePath, encoding: 'utf8' });
    const filesChanged = statusOutput
      .split('\n')
      .filter((l) => l.length > 3)
      .map((l) => l.substring(3).trim());

    return {
      patchPath,
      patchContent,
      filesChanged,
    };
  }

  public applyPatch(patchPath: string, targetRepoRoot?: string): { applied: boolean; dryRunOk: boolean; error?: string } {
    const targetRepo = targetRepoRoot || this.defaultRepoRoot;
    if (!fs.existsSync(patchPath)) {
      return { applied: false, dryRunOk: false, error: `Patch not found: ${patchPath}` };
    }
    const content = fs.readFileSync(patchPath, 'utf8');
    if (!content.trim()) {
      return { applied: false, dryRunOk: false, error: 'Patch file is empty' };
    }

    try {
      execSync(`git apply --check "${patchPath}"`, { cwd: targetRepo, stdio: 'pipe' });
    } catch (err: any) {
      return { applied: false, dryRunOk: false, error: `Patch check failed: ${err.message}` };
    }

    execSync(`git apply "${patchPath}"`, { cwd: targetRepo, stdio: 'pipe' });
    return { applied: true, dryRunOk: true };
  }

  public checkDirtyOverlap(
    targetFiles: string[],
    repoRoot?: string
  ): { hasOverlap: boolean; overlappingFiles: string[]; dirtyFiles: string[] } {
    const targetRepo = repoRoot || this.defaultRepoRoot;
    if (!fs.existsSync(targetRepo)) {
      return { hasOverlap: false, overlappingFiles: [], dirtyFiles: [] };
    }
    let statusOut = '';
    try {
      statusOut = execSync('git status --porcelain', { cwd: targetRepo, encoding: 'utf8' });
    } catch {
      return { hasOverlap: false, overlappingFiles: [], dirtyFiles: [] };
    }

    const dirtyFiles: string[] = [];
    for (const line of statusOut.split('\n')) {
      if (line.length <= 3) continue;
      const raw = line.substring(3).trim();
      if (raw.includes(' -> ')) {
        const parts = raw.split(' -> ');
        for (const p of parts) {
          dirtyFiles.push(p.trim().replace(/^"|"$/g, ''));
        }
      } else {
        dirtyFiles.push(raw.replace(/^"|"$/g, ''));
      }
    }

    const normalizedTargets = targetFiles.map((tf) => {
      const abs = path.isAbsolute(tf) ? tf : path.resolve(targetRepo, tf);
      return path.relative(targetRepo, abs).replace(/\\/g, '/');
    });

    const overlappingFiles = dirtyFiles.filter((df) =>
      normalizedTargets.some((nt) => df === nt || df.endsWith('/' + nt))
    );

    return {
      hasOverlap: overlappingFiles.length > 0,
      overlappingFiles,
      dirtyFiles,
    };
  }

  public removeWorktree(worktreePath: string, repoRoot?: string): void {
    const targetRepo = repoRoot || this.defaultRepoRoot;
    if (fs.existsSync(worktreePath)) {
      try {
        execSync(`git worktree remove --force "${worktreePath}"`, {
          cwd: targetRepo,
          stdio: 'pipe',
        });
      } catch (e) {
        try {
          fs.rmSync(worktreePath, { recursive: true, force: true });
          execSync('git worktree prune', { cwd: targetRepo, stdio: 'pipe' });
        } catch (err) {}
      }
    }
  }
}
