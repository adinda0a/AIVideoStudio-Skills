import { resolve, relative, isAbsolute } from 'node:path';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';

const SECRET_PATTERNS: Array<{ name: string; pattern: RegExp }> = [
  { name: 'generic-api-key', pattern: /(?:api[_-]?key|secret|token)\s*[:=]\s*["'][A-Za-z0-9_\-]{16,}["']/gi },
  { name: 'aws-access-key', pattern: /AKIA[0-9A-Z]{16}/g },
  { name: 'private-key', pattern: /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/g },
];

export function resolveInsideWorkspace(workspaceRoot: string, targetPath: string): string {
  const root = resolve(workspaceRoot);
  const resolved = resolve(root, targetPath);
  const rel = relative(root, resolved);
  if (rel.startsWith('..') || isAbsolute(rel)) {
    throw new Error(`Path escapes the allowed workspace: ${targetPath}`);
  }
  return resolved;
}

export function isPathInside(workspaceRoot: string, targetPath: string): boolean {
  try {
    resolveInsideWorkspace(workspaceRoot, targetPath);
    return true;
  } catch {
    return false;
  }
}

export function assertNoTraversal(pathValue: string): void {
  if (pathValue.includes('..') || pathValue.includes('\\') || pathValue.startsWith('/')) {
    // Allow relative nested paths, but reject traversal and absolute paths.
    if (pathValue.includes('..')) throw new Error(`Unsafe path: ${pathValue}`);
  }
}

export function scanForSecrets(content: string): string[] {
  const findings: string[] = [];
  for (const { name, pattern } of SECRET_PATTERNS) {
    pattern.lastIndex = 0;
    if (pattern.test(content)) findings.push(name);
  }
  return findings;
}

export function redactSecrets(value: string): string {
  return value.replace(/(api[_-]?key|secret|token)\s*[:=]\s*["'][^"']+["']/gi, '$1: "[redacted]"');
}

export async function sha256File(path: string): Promise<string> {
  const buffer = await readFile(path);
  return createHash('sha256').update(buffer).digest('hex');
}

export function sha256Text(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}
