import { satisfiesRange, highestVersion } from '../core/version.js';
import type { UniversalSkill, UniversalSkillManifest, ValidationIssue } from './types.js';

export interface UniversalSkillFilter {
  category?: string;
  tag?: string;
  query?: string;
  permission?: string;
}

export class UniversalSkillRegistry {
  private readonly skills = new Map<string, Map<string, UniversalSkill>>();

  register(skill: UniversalSkill): UniversalSkillManifest {
    const versions = this.skills.get(skill.manifest.id) ?? new Map<string, UniversalSkill>();
    if (versions.has(skill.manifest.version)) {
      throw new Error(`Skill "${skill.manifest.id}" version ${skill.manifest.version} is already registered.`);
    }
    versions.set(skill.manifest.version, skill);
    this.skills.set(skill.manifest.id, versions);
    return skill.manifest;
  }

  unregister(id: string, version?: string): boolean {
    const versions = this.skills.get(id);
    if (!versions) return false;
    if (version) {
      const removed = versions.delete(version);
      if (versions.size === 0) this.skills.delete(id);
      return removed;
    }
    return this.skills.delete(id);
  }

  get(id: string, range = '*'): UniversalSkill | undefined {
    const versions = this.skills.get(id);
    if (!versions) return undefined;
    const matching = [...versions.keys()].filter((version) => satisfiesRange(version, range));
    if (matching.length === 0) return undefined;
    const best = highestVersion(matching);
    return best ? versions.get(best) : undefined;
  }

  require(id: string, range = '*'): UniversalSkill {
    const skill = this.get(id, range);
    if (!skill) throw new Error(`Skill "${id}" (${range}) is not registered.`);
    return skill;
  }

  versions(id: string): string[] {
    const versions = this.skills.get(id);
    return versions ? [...versions.keys()] : [];
  }

  ids(): string[] {
    return [...this.skills.keys()].sort();
  }

  all(): UniversalSkill[] {
    return this.ids()
      .map((id) => this.get(id))
      .filter((skill): skill is UniversalSkill => Boolean(skill));
  }

  list(filter: UniversalSkillFilter = {}): UniversalSkillManifest[] {
    return this.all()
      .filter((skill) => {
        const manifest = skill.manifest;
        if (filter.category && manifest.category !== filter.category) return false;
        if (filter.permission && !(manifest.permissions ?? []).includes(filter.permission)) return false;
        if (filter.tag && !(manifest.tags ?? []).includes(filter.tag)) return false;
        if (filter.query && scoreUniversalMatch(filter.query, manifest) === 0) return false;
        return true;
      })
      .map((skill) => skill.manifest);
  }

  search(query: string, limit = 10): Array<{ manifest: UniversalSkillManifest; score: number; skill: UniversalSkill }> {
    return this.all()
      .map((skill) => ({ manifest: skill.manifest, score: scoreUniversalMatch(query, skill.manifest), skill }))
      .filter((entry) => entry.score > 0)
      .sort((a, b) => b.score - a.score || a.manifest.id.localeCompare(b.manifest.id))
      .slice(0, limit);
  }

  discover(query?: string, filter: UniversalSkillFilter = {}): UniversalSkillManifest[] {
    if (query) return this.search(query, 50).map((entry) => entry.manifest);
    return this.list(filter);
  }

  size(): number {
    return [...this.skills.values()].reduce((sum, versions) => sum + versions.size, 0);
  }

  checkCompatibility(skill: UniversalSkill, host: { systemVersion?: string; capabilities?: string[]; agents?: string[] }): { ok: boolean; issues: string[] } {
    const issues: string[] = [];
    if (skill.manifest.compatibility?.universalSkills) {
      // Simple check: require same major.
      const required = skill.manifest.compatibility.universalSkills;
      const current = host.systemVersion ?? '1.0.0';
      if (required.startsWith('^') && !current.startsWith(required.slice(1).split('.')[0] + '.')) {
        issues.push(`Universal Skills version ${current} is not compatible with ${required}.`);
      }
    }
    for (const capability of skill.manifest.requiredCapabilities ?? []) {
      if (!(host.capabilities ?? []).includes(capability)) {
        issues.push(`Missing capability: ${capability}`);
      }
    }
    for (const capability of skill.manifest.dependencies?.capabilities ?? []) {
      if (!(host.capabilities ?? []).includes(capability)) {
        issues.push(`Missing dependency capability: ${capability}`);
      }
    }
    return { ok: issues.length === 0, issues };
  }
}

export function scoreUniversalMatch(query: string, manifest: UniversalSkillManifest): number {
  const tokens = query.toLowerCase().split(/\s+/).filter((token) => token.length > 2);
  if (tokens.length === 0) return 0;
  const haystack = [
    manifest.id,
    manifest.name,
    manifest.description,
    manifest.purpose ?? '',
    ...(manifest.tags ?? []),
    ...((manifest.examples ?? []).map((example) => example.utterance ?? example.title ?? '')),
  ]
    .join(' ')
    .toLowerCase();
  let score = 0;
  for (const token of tokens) {
    if (haystack.includes(token)) score += 1;
  }
  return score;
}

export function pickHighestVersion(versions: string[]): string | undefined {
  return highestVersion(versions);
}
