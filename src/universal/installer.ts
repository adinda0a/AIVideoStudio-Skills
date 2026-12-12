import {
  cp,
  mkdir,
  readdir,
  rm,
  stat,
  copyFile,
  symlink,
  readFile,
  writeFile,
} from 'node:fs/promises';
import { join, resolve, relative, dirname, basename } from 'node:path';
import { UniversalSkillLoader } from './loader.js';
import type { UniversalSkill } from './types.js';
import { resolveInsideWorkspace } from './security.js';

export interface InstallOptions {
  method?: 'copy' | 'link' | 'package' | 'workspace-local';
  destination?: string;
  approved?: boolean;
  dryRun?: boolean;
  overwrite?: boolean;
  backup?: boolean;
}

export interface UninstallOptions {
  approved?: boolean;
  dryRun?: boolean;
}

export class WorkspaceInstaller {
  private loader = new UniversalSkillLoader();

  async resolveSkill(source: UniversalSkill | string): Promise<UniversalSkill> {
    if (typeof source === 'string') {
      const loaded = await this.loader.load(source);
      if (!loaded.skill) {
        throw new Error(`Cannot load Skill from ${source}: ${loaded.issues.map((i) => i.message).join('; ')}`);
      }
      return loaded.skill;
    }
    return source;
  }

  async preview(source: UniversalSkill | string, targetWorkspace: string, options: InstallOptions = {}) {
    const skill = await this.resolveSkill(source);
    const method = options.method ?? 'copy';
    const workspace = resolve(targetWorkspace);
    await this.validateWorkspace(workspace);
    const destinationRelative = options.destination ?? `.skills/${sanitizeId(skill.manifest.id)}`;
    const destination = resolveInsideWorkspace(workspace, destinationRelative);
    const files = await this.collectFiles(skill);
    const filePlans = [];
    const conflicts: string[] = [];
    for (const relativeFile of files) {
      const destFile = resolveInsideWorkspace(destination, relativeFile);
      const destRelative = relative(workspace, destFile);
      let action: 'create' | 'update' | 'skip' | 'conflict' = 'create';
      try {
        await stat(destFile);
        action = options.overwrite ? 'update' : 'conflict';
        if (action === 'conflict') conflicts.push(destRelative);
      } catch {
        action = 'create';
      }
      filePlans.push({ source: join(skill.rootDir, relativeFile), destination: destRelative, action });
    }
    return {
      skillId: skill.manifest.id,
      version: skill.manifest.version,
      method,
      targetWorkspace: workspace,
      destination: destinationRelative,
      files: filePlans,
      conflicts,
      approvedRequired: true,
      previewOnly: true,
    };
  }

  async install(source: UniversalSkill | string, targetWorkspace: string, options: InstallOptions = {}) {
    const plan = await this.preview(source, targetWorkspace, options);
    if (options.dryRun) {
      return {
        skillId: plan.skillId,
        version: plan.version,
        method: plan.method,
        destination: plan.destination,
        installedFiles: [],
        rolledBack: false,
      };
    }
    if (options.approved !== true) {
      throw new Error('APPROVAL_REQUIRED: installation requires approved: true.');
    }
    if (plan.conflicts.length > 0 && !options.overwrite) {
      throw new Error(`CONFLICT: destination already contains files: ${plan.conflicts.join(', ')}`);
    }

    const workspace = resolve(targetWorkspace);
    const destination = resolveInsideWorkspace(workspace, plan.destination);
    const skill = await this.resolveSkill(source);
    let backupPath: string | undefined;
    let rolledBack = false;
    const installedFiles: string[] = [];

    try {
      await mkdir(dirname(destination), { recursive: true });

      if (plan.method === 'link') {
        // Linked installation: symlink the whole package directory.
        try {
          await rm(destination, { recursive: true, force: true });
        } catch {
          // ignore
        }
        await symlink(skill.rootDir, destination);
        installedFiles.push(plan.destination);
      } else {
        await mkdir(destination, { recursive: true });
        // Backup existing destination if present.
        if (options.backup !== false) {
          try {
            await stat(destination);
            backupPath = `${destination}.backup-${Date.now()}`;
            await cp(destination, backupPath, { recursive: true });
          } catch {
            backupPath = undefined;
          }
        }
        for (const filePlan of plan.files) {
          const src = filePlan.source;
          const dest = resolveInsideWorkspace(workspace, filePlan.destination);
          await mkdir(dirname(dest), { recursive: true });
          await copyFile(src, dest);
          installedFiles.push(filePlan.destination);
        }
      }

      // Write installation record.
      const record = {
        id: skill.manifest.id,
        version: skill.manifest.version,
        destination: plan.destination,
        method: plan.method,
        installedAt: new Date().toISOString(),
        files: installedFiles,
        integrity: skill.manifest.integrity,
      };
      await writeFile(join(destination, '.installed.json'), JSON.stringify(record, null, 2), 'utf8');

      return {
        skillId: skill.manifest.id,
        version: skill.manifest.version,
        method: plan.method,
        destination: plan.destination,
        installedFiles,
        ...(backupPath ? { backupPath } : {}),
        rolledBack: false,
      };
    } catch (error) {
      rolledBack = true;
      try {
        if (backupPath) {
          await rm(destination, { recursive: true, force: true });
          await cp(backupPath, destination, { recursive: true });
        } else {
          await rm(destination, { recursive: true, force: true });
        }
      } catch {
        // best effort
      }
      throw error;
    }
  }

  async uninstall(skillId: string, targetWorkspace: string, options: UninstallOptions = {}) {
    if (options.dryRun) {
      return { skillId, removed: false, dryRun: true };
    }
    if (options.approved !== true) {
      throw new Error('APPROVAL_REQUIRED: uninstall requires approved: true.');
    }
    const workspace = resolve(targetWorkspace);
    await this.validateWorkspace(workspace);
    const destinationRelative = `.skills/${sanitizeId(skillId)}`;
    const destination = resolveInsideWorkspace(workspace, destinationRelative);
    try {
      await stat(destination);
    } catch {
      return { skillId, removed: false, reason: 'Not installed.' };
    }
    await rm(destination, { recursive: true, force: true });
    return { skillId, removed: true };
  }

  async update(source: UniversalSkill | string, targetWorkspace: string, options: InstallOptions = {}) {
    const previewPlan = await this.preview(source, targetWorkspace, { ...options, overwrite: true });
    if (options.approved !== true || options.dryRun) {
      return { preview: previewPlan, result: null };
    }
    const result = await this.install(source, targetWorkspace, { ...options, overwrite: true });
    return { preview: previewPlan, result };
  }

  async listInstalled(targetWorkspace: string): Promise<Array<Record<string, unknown>>> {
    const workspace = resolve(targetWorkspace);
    await this.validateWorkspace(workspace);
    const base = resolveInsideWorkspace(workspace, '.skills');
    let entries: string[] = [];
    try {
      entries = await readdir(base);
    } catch {
      return [];
    }
    const records: Array<Record<string, unknown>> = [];
    for (const entry of entries) {
      try {
        const raw = await readFile(join(base, entry, '.installed.json'), 'utf8');
        records.push(JSON.parse(raw));
      } catch {
        // skip
      }
    }
    return records;
  }

  private async validateWorkspace(workspace: string): Promise<void> {
    let info;
    try {
      info = await stat(workspace);
    } catch {
      throw new Error(`Target workspace does not exist: ${workspace}`);
    }
    if (!info.isDirectory()) {
      throw new Error(`Target workspace is not a directory: ${workspace}`);
    }
  }

  private async collectFiles(skill: UniversalSkill): Promise<string[]> {
    const files = new Set<string>();
    const manifestFilename = await this.detectManifestFilename(skill.rootDir);
    if (manifestFilename) files.add(manifestFilename);
    try {
      await stat(join(skill.rootDir, 'SKILL.md'));
      files.add('SKILL.md');
    } catch {
      // no SKILL.md
    }
    if (Array.isArray(skill.manifest.files)) {
      for (const file of skill.manifest.files) files.add(file);
    }
    if (skill.manifest.instructions && typeof skill.manifest.instructions === 'object') {
      files.add((skill.manifest.instructions as { path: string }).path);
    }
    if (skill.manifest.documentation && typeof skill.manifest.documentation === 'object') {
      files.add((skill.manifest.documentation as { path: string }).path);
    }
    // Validate all paths.
    for (const file of files) {
      if (file.includes('..') || file.startsWith('/')) {
        throw new Error(`Unsafe file path in Skill package: ${file}`);
      }
    }
    return [...files];
  }

  private async detectManifestFilename(root: string): Promise<string | null> {
    for (const filename of ['skill.json', 'manifest.json', 'universal-skill.json']) {
      try {
        const info = await stat(join(root, filename));
        if (info.isFile()) return filename;
      } catch {
        // continue
      }
    }
    return null;
  }
}

function sanitizeId(id: string): string {
  return id.replace(/[^a-zA-Z0-9._-]/g, '_');
}
