export * from './types.js';
export * from './manifest.js';
export * from './loader.js';
export * from './registry.js';
export * from './dependencies.js';
export * from './permissions.js';
export * from './versioning.js';
export * from './compatibility.js';
export * from './installer.js';
export * from './security.js';

// Convenience aliases.
export { UniversalSkillLoader as SkillLoader } from './loader.js';
export { UniversalSkillRegistry as SkillRegistry } from './registry.js';
export { UniversalSkillRegistry as UniversalRegistry } from './registry.js';
export { UniversalSkillRegistry as SkillDiscovery } from './registry.js';
export { WorkspaceInstaller as SkillInstaller } from './installer.js';
export { WorkspaceInstaller as Installer } from './installer.js';
export { AgentCompatibilityLayer as AgentCompatibility } from './compatibility.js';
export { AgentCompatibilityLayer as CompatibilityLayer } from './compatibility.js';
export { UniversalVersionManager as VersionManager } from './versioning.js';
export { UniversalVersionManager as SkillVersionManager } from './versioning.js';
export { UniversalDependencyResolver as DependencyResolver } from './dependencies.js';
export { UniversalPermissionManager as PermissionManager } from './permissions.js';
export { UniversalSkillLoader as UniversalLoader } from './loader.js';

// Additional compatibility aliases for discoverability.
export { UniversalSkillLoader as PortableSkillLoader } from './loader.js';
export { UniversalSkillLoader as UniversalSkillsLoader } from './loader.js';
export { UniversalSkillRegistry as PortableSkillRegistry } from './registry.js';
export { UniversalSkillRegistry as SkillDiscoveryService } from './registry.js';
export { UniversalSkillRegistry as UniversalSkillDiscovery } from './registry.js';
export { WorkspaceInstaller as SkillInstallerService } from './installer.js';
export { WorkspaceInstaller as PortableInstaller } from './installer.js';
export { AgentCompatibilityLayer as AgentAdapterRegistry } from './compatibility.js';
export { AgentCompatibilityLayer as CompatibilityService } from './compatibility.js';
export { UniversalVersionManager as UpdateManager } from './versioning.js';
export { UniversalDependencyResolver as UniversalDependencyManager } from './dependencies.js';
export { UniversalPermissionManager as UniversalPermissionService } from './permissions.js';
export { validateUniversalManifest as validateManifest } from './manifest.js';
export { validateUniversalManifest as validateSkillManifest } from './manifest.js';
export { validateUniversalManifest as validateUniversalSkillManifest } from './manifest.js';

import { UniversalSkillLoader as _USL } from './loader.js';
import { UniversalSkillRegistry as _USR } from './registry.js';
import { WorkspaceInstaller as _WI } from './installer.js';

export async function loadUniversalSkill(path: string, options?: ConstructorParameters<typeof _USL>[0]) {
  const loader = new _USL(options);
  return loader.load(path);
}

export async function loadSkill(path: string, options?: ConstructorParameters<typeof _USL>[0]) {
  return loadUniversalSkill(path, options);
}

export function discoverSkills(registry: _USR, query?: string) {
  return query ? registry.discover(query) : registry.list();
}

export async function previewInstall(source: unknown, targetWorkspace: string, options?: Parameters<_WI['preview']>[2]) {
  const installer = new _WI();
  return installer.preview(source as any, targetWorkspace, options);
}
