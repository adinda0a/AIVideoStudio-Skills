/**
 * Skill loader.
 *
 * Loads the built-in skills and external skill modules. A loaded module must
 * export `skills` (or a default export) that is an array of Skill objects.
 * Invalid skills are rejected with a reason; loading never crashes the host.
 */

import { readdir, stat } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { SkillError } from './errors.js';
import type { Skill, SkillManifest } from './types.js';
import { SkillRegistry } from './registry.js';

export interface LoadReport {
  source: string;
  loaded: SkillManifest[];
  rejected: Array<{ reason: string; skillId?: string }>;
}

export interface SkillSource {
  name: string;
  skills: Skill[];
}

export class SkillLoader {
  private registry: SkillRegistry;
  private reports: LoadReport[] = [];

  constructor(registry: SkillRegistry) {
    this.registry = registry;
  }

  /** Load an in-memory skill list (used for the built-in collection). */
  loadStatic(source: SkillSource): LoadReport {
    const report: LoadReport = { source: source.name, loaded: [], rejected: [] };
    for (const skill of source.skills) {
      try {
        report.loaded.push(this.registry.register(skill));
      } catch (error) {
        report.rejected.push({
          reason: error instanceof Error ? error.message : String(error),
          ...(skill?.manifest?.id ? { skillId: skill.manifest.id } : {}),
        });
      }
    }
    this.reports.push(report);
    return report;
  }

  /** Import a compiled JavaScript module that exports skills. */
  async loadModule(path: string): Promise<LoadReport> {
    const absolute = resolve(path);
    const report: LoadReport = { source: absolute, loaded: [], rejected: [] };
    try {
      const info = await stat(absolute);
      if (!info.isFile()) {
        report.rejected.push({ reason: 'Not a file.' });
        this.reports.push(report);
        return report;
      }
      const module = (await import(`${pathToFileURL(absolute).href}?t=${Date.now()}`)) as {
        skills?: unknown;
        default?: unknown;
      };
      const exported = module.skills ?? module.default;
      if (!Array.isArray(exported)) {
        report.rejected.push({ reason: 'Module must export an array of skills as "skills".' });
        this.reports.push(report);
        return report;
      }
      for (const candidate of exported as Skill[]) {
        try {
          report.loaded.push(this.registry.register(candidate));
        } catch (error) {
          report.rejected.push({
            reason: error instanceof Error ? error.message : String(error),
            ...(candidate?.manifest?.id ? { skillId: candidate.manifest.id } : {}),
          });
        }
      }
    } catch (error) {
      report.rejected.push({ reason: error instanceof Error ? error.message : String(error) });
    }
    this.reports.push(report);
    return report;
  }

  /** Load every .js or .mjs file in a directory. */
  async loadDirectory(directory: string): Promise<LoadReport[]> {
    const absolute = resolve(directory);
    let entries: string[];
    try {
      entries = await readdir(absolute);
    } catch (error) {
      return [
        {
          source: absolute,
          loaded: [],
          rejected: [{ reason: `Cannot read directory: ${(error as Error).message}` }],
        },
      ];
    }
    const files = entries
      .filter((file) => (file.endsWith('.js') || file.endsWith('.mjs')) && !file.endsWith('.d.js'))
      .sort();
    const reports: LoadReport[] = [];
    for (const file of files) {
      reports.push(await this.loadModule(join(absolute, file)));
    }
    return reports;
  }

  /** Load from AIVS_SKILLS_DIR (or a given path) if it exists. */
  async loadExternal(directory = process.env.AIVS_SKILLS_DIR): Promise<LoadReport[]> {
    if (!directory) return [];
    try {
      const info = await stat(resolve(directory));
      if (!info.isDirectory()) return [];
    } catch {
      return [];
    }
    return this.loadDirectory(directory);
  }

  history(): LoadReport[] {
    return [...this.reports];
  }

  /** Throw when any source failed; useful in CI. */
  assertClean(): void {
    const rejected = this.reports.flatMap((report) => report.rejected);
    if (rejected.length > 0) {
      throw new SkillError(
        'INVALID_SKILL_DEFINITION',
        `Some skills failed to load: ${rejected.map((entry) => entry.reason).join(' | ')}`,
        { rejected },
      );
    }
  }
}
