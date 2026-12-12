import type { UniversalSkillManifest, UniversalDependencyResolution } from './types.js';

export class UniversalDependencyResolver {
  private manifests = new Map<string, UniversalSkillManifest>();
  private hostCapabilities = new Set<string>();
  private packages = new Set<string>();

  constructor(manifests: UniversalSkillManifest[] = [], hostCapabilities: string[] = [], packages: string[] = []) {
    for (const manifest of manifests) this.manifests.set(manifest.id, manifest);
    this.hostCapabilities = new Set(hostCapabilities);
    this.packages = new Set(packages);
  }

  setHostCapabilities(capabilities: string[]): void {
    this.hostCapabilities = new Set(capabilities);
  }

  setPackages(packages: string[]): void {
    this.packages = new Set(packages);
  }

  register(manifest: UniversalSkillManifest): void {
    this.manifests.set(manifest.id, manifest);
  }

  unregister(id: string): void {
    this.manifests.delete(id);
  }

  directDependencies(id: string): { skills: string[]; capabilities: string[]; packages: string[] } {
    const manifest = this.manifests.get(id);
    if (!manifest) throw new Error(`Skill "${id}" is not registered.`);
    return {
      skills: manifest.dependencies?.skills ?? [],
      capabilities: [...(manifest.dependencies?.capabilities ?? []), ...(manifest.requiredCapabilities ?? [])],
      packages: manifest.dependencies?.packages ?? [],
    };
  }

  assertResolvable(id: string): void {
    const manifest = this.manifests.get(id);
    if (!manifest) throw new Error(`Skill "${id}" is not registered.`);
    const deps = this.directDependencies(id);
    const missingSkills = deps.skills.filter((skillId) => !this.manifests.has(skillId));
    const missingCapabilities = deps.capabilities.filter((capability) => !this.hostCapabilities.has(capability));
    const missingPackages = deps.packages.filter((pkg) => !this.packages.has(pkg));
    if (missingSkills.length > 0) {
      throw new Error(`Skill "${id}" needs skills that are not available: ${missingSkills.join(', ')}.`);
    }
    if (missingCapabilities.length > 0) {
      throw new Error(`Skill "${id}" needs host capabilities that are missing: ${missingCapabilities.join(', ')}.`);
    }
    if (missingPackages.length > 0) {
      throw new Error(`Skill "${id}" needs packages that are not installed: ${missingPackages.join(', ')}.`);
    }
  }

  resolve(): UniversalDependencyResolution {
    const order: string[] = [];
    const missingSkills = new Set<string>();
    const missingCapabilities = new Set<string>();
    const missingPackages = new Set<string>();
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
      const deps = this.directDependencies(id);
      for (const dependency of deps.skills) {
        if (!this.manifests.has(dependency)) {
          missingSkills.add(dependency);
          continue;
        }
        visit(dependency, [...stack, id]);
      }
      for (const capability of deps.capabilities) {
        if (!this.hostCapabilities.has(capability)) missingCapabilities.add(capability);
      }
      for (const pkg of deps.packages) {
        if (!this.packages.has(pkg)) missingPackages.add(pkg);
      }
      state.set(id, 'done');
      order.push(id);
    };

    for (const id of this.manifests.keys()) visit(id, []);
    return {
      order,
      missingSkills: [...missingSkills],
      missingCapabilities: [...missingCapabilities],
      missingPackages: [...missingPackages],
      cycles,
    };
  }
}
