/**
 * Skill permission manager.
 *
 * Permissions are granted per session (by the app or the desktop host).
 * A skill that needs a permission it does not have never runs.
 */

import { SkillError } from './errors.js';
import type { Permission } from './types.js';

export const ALL_PERMISSIONS: Permission[] = [
  'project:read',
  'timeline:write',
  'audio:write',
  'subtitle:write',
  'media:read',
  'media:write',
  'project:save',
  'project:delete',
  'ai:network',
  'ai:generate',
];

/** Safe defaults: editing is allowed, deleting and paid AI calls are not. */
export const DEFAULT_GRANTS: Permission[] = [
  'project:read',
  'timeline:write',
  'audio:write',
  'subtitle:write',
  'media:read',
  'media:write',
  'project:save',
];

export interface PermissionCheck {
  ok: boolean;
  missing: Permission[];
}

export class SkillPermissionManager {
  private granted: Set<Permission>;

  constructor(grants: Permission[] = DEFAULT_GRANTS) {
    this.granted = new Set(grants);
  }

  grant(permissions: Permission[]): void {
    for (const permission of permissions) this.granted.add(permission);
  }

  revoke(permissions: Permission[]): void {
    for (const permission of permissions) this.granted.delete(permission);
  }

  list(): Permission[] {
    return [...this.granted];
  }

  check(required: Permission[]): PermissionCheck {
    const missing = required.filter((permission) => !this.granted.has(permission));
    return { ok: missing.length === 0, missing };
  }

  assert(required: Permission[], skillId: string): void {
    const { ok, missing } = this.check(required);
    if (!ok) {
      throw new SkillError(
        'MISSING_PERMISSION',
        `Skill "${skillId}" needs permission it does not have: ${missing.join(', ')}.`,
        { skillId, missing, granted: this.list() },
      );
    }
  }

  snapshot(): Set<Permission> {
    return new Set(this.granted);
  }
}
