/**
 * Skill registry.
 *
 * Holds every skill, keeps multiple versions of one skill, and finds skills by
 * id, category, permission, tag or free text.
 */

import { SkillError } from './errors.js';
import { compareVersions, highestVersion, satisfiesRange } from './version.js';
import { validateSkillDefinition } from './validator.js';
import type { Skill, SkillCategory, SkillManifest } from './types.js';

export interface SkillFilter {
  category?: SkillCategory;
  permission?: string;
  tag?: string;
  query?: string;
}

export class SkillRegistry {
  private skills = new Map<string, Map<string, Skill>>();

  register(skill: Skill): SkillManifest {
    const issues = validateSkillDefinition(skill);
    if (issues.length > 0) {
      throw new SkillError(
        'INVALID_SKILL_DEFINITION',
        `Skill "${skill.manifest?.id ?? 'unknown'}" is invalid: ${issues
          .map((issue) => `${issue.path}: ${issue.message}`)
          .join(' ')}`,
        { issues },
      );
    }
    const versions = this.skills.get(skill.manifest.id) ?? new Map<string, Skill>();
    if (versions.has(skill.manifest.version)) {
      throw new SkillError(
        'INVALID_SKILL_DEFINITION',
        `Skill "${skill.manifest.id}" version ${skill.manifest.version} is already registered.`,
        { skillId: skill.manifest.id, version: skill.manifest.version },
      );
    }
    versions.set(skill.manifest.version, skill);
    this.skills.set(skill.manifest.id, versions);
    return skill.manifest;
  }

  registerMany(skills: Skill[]): SkillManifest[] {
    return skills.map((skill) => this.register(skill));
  }

  unregister(skillId: string, version?: string): boolean {
    const versions = this.skills.get(skillId);
    if (!versions) return false;
    if (version && versions.size > 1) {
      const removed = versions.delete(version);
      if (versions.size === 0) this.skills.delete(skillId);
      return removed;
    }
    return this.skills.delete(skillId);
  }

  has(skillId: string, range?: string): boolean {
    return this.get(skillId, range) !== undefined;
  }

  /** Highest version that satisfies the range (default: any). */
  get(skillId: string, range = '*'): Skill | undefined {
    const versions = this.skills.get(skillId);
    if (!versions) return undefined;
    const matching = [...versions.keys()].filter((version) => satisfiesRange(version, range));
    const best = highestVersion(matching);
    return best ? versions.get(best) : undefined;
  }

  require(skillId: string, range = '*'): Skill {
    const skill = this.get(skillId, range);
    if (!skill) {
      throw new SkillError('SKILL_NOT_FOUND', `Skill "${skillId}" (${range}) is not registered.`, {
        skillId,
        range,
        known: [...this.skills.keys()],
      });
    }
    return skill;
  }

  versions(skillId: string): string[] {
    const versions = this.skills.get(skillId);
    return versions ? [...versions.keys()].sort(compareVersions) : [];
  }

  ids(): string[] {
    return [...this.skills.keys()].sort();
  }

  /** Current (highest) version of every skill. */
  all(): Skill[] {
    return this.ids()
      .map((id) => this.get(id))
      .filter((skill): skill is Skill => skill !== undefined);
  }

  list(filter: SkillFilter = {}): SkillManifest[] {
    return this.all()
      .filter((skill) => {
        const manifest = skill.manifest;
        if (filter.category && manifest.category !== filter.category) return false;
        if (filter.permission && !manifest.permissions.includes(filter.permission as never)) return false;
        if (filter.tag && !(manifest.tags ?? []).includes(filter.tag)) return false;
        if (filter.query && scoreMatch(filter.query, manifest) === 0) return false;
        return true;
      })
      .map((skill) => skill.manifest);
  }

  /** Ranked free-text search over id, name, description, tags and examples. */
  search(query: string, limit = 10): Array<{ manifest: SkillManifest; score: number }> {
    return this.all()
      .map((skill) => ({ manifest: skill.manifest, score: scoreMatch(query, skill.manifest) }))
      .filter((entry) => entry.score > 0)
      .sort((a, b) => b.score - a.score || a.manifest.id.localeCompare(b.manifest.id))
      .slice(0, limit);
  }

  size(): number {
    return [...this.skills.values()].reduce((sum, versions) => sum + versions.size, 0);
  }
}

export function scoreMatch(query: string, manifest: SkillManifest): number {
  const tokens = query.toLowerCase().split(/\s+/).filter((token) => token.length > 2);
  if (tokens.length === 0) return 0;
  const haystack = [
    manifest.id,
    manifest.name,
    manifest.description,
    ...(manifest.tags ?? []),
    ...manifest.examples.map((example) => example.utterance),
  ]
    .join(' ')
    .toLowerCase();
  let score = 0;
  for (const token of tokens) {
    if (haystack.includes(token)) score += 1;
  }
  return score;
}
