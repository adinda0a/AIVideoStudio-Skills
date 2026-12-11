/**
 * Skill version handling.
 *
 * Skills use semantic versions ("1.2.3"). The engine refuses to run a skill
 * whose declared version does not satisfy the host requirement, and the
 * registry keeps the highest compatible version when several are loaded.
 */

export interface ParsedVersion {
  major: number;
  minor: number;
  patch: number;
  prerelease?: string;
}

const VERSION_PATTERN = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?$/;

export function parseVersion(input: string): ParsedVersion | null {
  const match = VERSION_PATTERN.exec(input.trim());
  if (!match) return null;
  const parsed: ParsedVersion = {
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: Number(match[3]),
  };
  if (match[4]) parsed.prerelease = match[4];
  return parsed;
}

export function isSemver(input: string): boolean {
  return parseVersion(input) !== null;
}

/** Compare two semantic versions. Returns -1, 0 or 1. */
export function compareVersions(a: string, b: string): number {
  const left = parseVersion(a);
  const right = parseVersion(b);
  if (!left || !right) throw new Error(`Invalid semantic version: ${!left ? a : b}`);
  const keys: Array<keyof Omit<ParsedVersion, 'prerelease'>> = ['major', 'minor', 'patch'];
  for (const key of keys) {
    if (left[key] !== right[key]) return left[key] < right[key] ? -1 : 1;
  }
  if (left.prerelease === right.prerelease) return 0;
  if (left.prerelease === undefined) return 1;
  if (right.prerelease === undefined) return -1;
  return left.prerelease < right.prerelease ? -1 : 1;
}

export interface VersionRange {
  /** Raw range text, for example ">=1.0.0 <2.0.0" or "1.x". */
  raw: string;
}

/**
 * Check a specific version against a range.
 * Supported forms: "*", "1.x", "1.2.x", ">=1.0.0", ">=1.0.0 <2.0.0",
 * "^1.2.0" (same major), "~1.2.0" (same minor).
 */
export function satisfiesRange(version: string, range: string): boolean {
  const trimmed = range.trim();
  if (trimmed === '' || trimmed === '*') return true;

  if (trimmed.startsWith('^')) return sameMajor(version, trimmed.slice(1));
  if (trimmed.startsWith('~')) return sameMinor(version, trimmed.slice(1));

  if (/^\d+\.x$/.test(trimmed)) {
    return String(parseVersion(version)?.major) === trimmed.split('.')[0];
  }
  if (/^\d+\.\d+\.x$/.test(trimmed)) {
    const [major, minor] = trimmed.split('.');
    const parsed = parseVersion(version);
    return parsed !== null && String(parsed.major) === major && String(parsed.minor) === minor;
  }

  const comparatorParts = trimmed.split(/\s+/).filter((part) => part.length > 0);
  if (comparatorParts.every((part) => /^(>=|<=|>|<|=)?\d+\.\d+\.\d+/.test(part))) {
    return comparatorParts.every((part) => compareComparator(version, part));
  }

  return compareVersions(version, trimmed) === 0;
}

function sameMajor(version: string, base: string): boolean {
  const parsed = parseVersion(version);
  const target = parseVersion(base);
  if (!parsed || !target) return false;
  return parsed.major === target.major && compareVersions(version, base) >= 0;
}

function sameMinor(version: string, base: string): boolean {
  const parsed = parseVersion(version);
  const target = parseVersion(base);
  if (!parsed || !target) return false;
  return (
    parsed.major === target.major &&
    parsed.minor === target.minor &&
    compareVersions(version, base) >= 0
  );
}

function compareComparator(version: string, comparator: string): boolean {
  const match = /^(>=|<=|>|<|=)?(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)$/.exec(comparator);
  if (!match) return false;
  const operator = match[1] ?? '=';
  const target = match[2]!;
  const comparison = compareVersions(version, target);
  switch (operator) {
    case '>=':
      return comparison >= 0;
    case '<=':
      return comparison <= 0;
    case '>':
      return comparison > 0;
    case '<':
      return comparison < 0;
    default:
      return comparison === 0;
  }
}

/** Pick the highest version from a list of versions. */
export function highestVersion(versions: string[]): string | undefined {
  return versions.reduce<string | undefined>((best, version) => {
    if (!isSemver(version)) return best;
    if (best === undefined) return version;
    return compareVersions(version, best) > 0 ? version : best;
  }, undefined);
}
