import { compareVersions, isSemver, satisfiesRange, highestVersion, parseVersion } from '../core/version.js';
import type { UniversalSkill, UniversalSkillManifest } from './types.js';
import { sha256Text } from './security.js';

export interface VersionCheck {
  current: string;
  latest: string;
  updateAvailable: boolean;
}

export interface UpdatePreview {
  skillId: string;
  fromVersion: string;
  toVersion: string;
  compatible: boolean;
  manifestChanged: boolean;
  fileChanges: Array<{ path: string; status: 'added' | 'removed' | 'changed' }>;
  approvalRequired: true;
}

export class UniversalVersionManager {
  compare(a: string, b: string): number {
    return compareVersions(a, b);
  }

  isSemver(value: string): boolean {
    return isSemver(value);
  }

  satisfies(version: string, range: string): boolean {
    return satisfiesRange(version, range);
  }

  latest(versions: string[]): string | undefined {
    return highestVersion(versions);
  }

  check(current: string, available: string[]): VersionCheck {
    const latestVersion = highestVersion(available) ?? current;
    return {
      current,
      latest: latestVersion,
      updateAvailable: compareVersions(latestVersion, current) > 0,
    };
  }

  compatibility(currentVersion: string, requiredRange: string): boolean {
    return satisfiesRange(currentVersion, requiredRange);
  }

  previewUpdate(installed: UniversalSkill, candidate: UniversalSkill): UpdatePreview {
    const fromVersion = installed.manifest.version;
    const toVersion = candidate.manifest.version;
    const compatible = satisfiesRange(toVersion, installed.manifest.compatibility?.universalSkills ?? '*');
    const installedFiles = new Set(installed.loadedFiles);
    const candidateFiles = new Set(candidate.loadedFiles);
    const fileChanges: UpdatePreview['fileChanges'] = [];
    for (const file of candidateFiles) {
      if (!installedFiles.has(file)) fileChanges.push({ path: file, status: 'added' });
      else fileChanges.push({ path: file, status: 'changed' });
    }
    for (const file of installedFiles) {
      if (!candidateFiles.has(file)) fileChanges.push({ path: file, status: 'removed' });
    }
    const manifestChanged = sha256Text(JSON.stringify(installed.manifest)) !== sha256Text(JSON.stringify(candidate.manifest));
    return {
      skillId: candidate.manifest.id,
      fromVersion,
      toVersion,
      compatible,
      manifestChanged,
      fileChanges,
      approvalRequired: true,
    };
  }

  rollbackPlan(installed: UniversalSkill): { version: string; files: string[] } {
    return { version: installed.manifest.version, files: [...installed.loadedFiles] };
  }
}

export { parseVersion };
