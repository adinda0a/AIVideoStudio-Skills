/**
 * Skill dependency manager.
 *
 * Resolves the order in which skills may run, rejects cycles, reports missing
 * skills and checks host capabilities (for example "media3-transformer").
 */

import { SkillError } from './errors.js';
import type { SkillManifest } from './types.js';

export interface DependencyResolution {
  order: string[];
  missingSkills: string[];
  missingCapabilities: string[];
  cycles: string[][];
}

export class SkillDependencyManager {
  private manifests = new Map<string, SkillManifest>();
  private hostCapabilities: Set<string>;

  constructor(manifests: SkillManifest[] = [], hostCapabilities: string[] = []) {
    for (const manifest of manifests) this.manifests.set(manifest.id, manifest);
    this.hostCapabilities = new Set(hostCapabilities);
  }

  setHostCapabilities(capabilities: string[]): void {
    this.hostCapabilities = new Set(capabilities);
  }

  hostCapabilitiesList(): string[] {
    return [...this.hostCapabilities];
  }

  register(manifest: SkillManifest): void {
    this.manifests.set(manifest.id, manifest);
  }

  unregister(skillId: string): void {
    this.manifests.delete(skillId);
  }

  /** Direct dependencies of one skill, resolved against the registry. */
  directDependencies(skillId: string): { skills: string[]; capabilities: string[] } {
    const manifest = this.manifests.get(skillId);
    if (!manifest) {
      throw new SkillError('SKILL_NOT_FOUND', `Skill "${skillId}" is not registered.`, { skillId });
    }
    return {
      skills: manifest.dependencies.skills ?? [],
      capabilities: manifest.dependencies.capabilities ?? [],
    };
  }

  /** Throw when a skill cannot run in this host. */
  assertResolvable(skillId: string, availableSkills?: Set<string>): void {
    const manifest = this.manifests.get(skillId);
    if (!manifest) {
      throw new SkillError('SKILL_NOT_FOUND', `Skill "${skillId}" is not registered.`, { skillId });
    }
    const known = availableSkills ?? new Set(this.manifests.keys());
    const missingSkills = (manifest.dependencies.skills ?? []).filter((id) => !known.has(id));
    const missingCapabilities = (manifest.dependencies.capabilities ?? []).filter(
      (capability) => !this.hostCapabilities.has(capability),
    );
    if (missingSkills.length > 0) {
      throw new SkillError(
        'DEPENDENCY_UNRESOLVED',
        `Skill "${skillId}" needs skills that are not available: ${missingSkills.join(', ')}.`,
        { skillId, missingSkills },
      );
    }
    if (missingCapabilities.length > 0) {
      throw new SkillError(
        'DEPENDENCY_UNRESOLVED',
        `Skill "${skillId}" needs host capabilities that are missing: ${missingCapabilities.join(', ')}.`,
        { skillId, missingCapabilities, host: this.hostCapabilitiesList() },
      );
    }
  }

  /** Full resolution with a run order (dependencies first). */
  resolve(): DependencyResolution {
    const order: string[] = [];
    const missingSkills = new Set<string>();
    const missingCapabilities = new Set<string>();
    const cycles: string[][] = [];
    const state = new Map<string, 'visiting' | 'done'>();

    const visit = (id: string, stack: string[]): void => {
      if (state.get(id) === 'done') return;
      if (state.get(id) === 'visiting') {
        cycles.push([...stack.slice(stack.indexOf(id)), id]);
        return;
      }
      const manifest = this.manifests.get(id);
      if (!manifest) return;
      state.set(id, 'visiting');
      for (const dependency of manifest.dependencies.skills ?? []) {
        if (!this.manifests.has(dependency)) {
          missingSkills.add(dependency);
          continue;
        }
        visit(dependency, [...stack, id]);
      }
      for (const capability of manifest.dependencies.capabilities ?? []) {
        if (!this.hostCapabilities.has(capability)) missingCapabilities.add(capability);
      }
      state.set(id, 'done');
      order.push(id);
    };

    for (const id of this.manifests.keys()) visit(id, []);
    return {
      order,
      missingSkills: [...missingSkills],
      missingCapabilities: [...missingCapabilities],
      cycles,
    };
  }
}
