export class UniversalPermissionManager {
  private granted = new Set<string>();

  constructor(grants: string[] = []) {
    for (const grant of grants) this.granted.add(grant);
  }

  grant(permissions: string[]): void {
    for (const permission of permissions) this.granted.add(permission);
  }

  revoke(permissions: string[]): void {
    for (const permission of permissions) this.granted.delete(permission);
  }

  list(): string[] {
    return [...this.granted];
  }

  check(required: string[]): { ok: boolean; missing: string[] } {
    const missing = required.filter((permission) => !this.granted.has(permission));
    return { ok: missing.length === 0, missing };
  }

  assert(required: string[], skillId: string): void {
    const { ok, missing } = this.check(required);
    if (!ok) {
      throw new Error(`Skill "${skillId}" needs permissions it does not have: ${missing.join(', ')}.`);
    }
  }
}
