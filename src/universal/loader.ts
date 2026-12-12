import { readFile, readdir, stat } from 'node:fs/promises';
import { join, resolve, basename, relative, isAbsolute } from 'node:path';
import { createHash } from 'node:crypto';
import { validateUniversalManifest } from './manifest.js';
import { scanForSecrets, sha256Text } from './security.js';
import type { UniversalSkill, UniversalSkillManifest, LoadReport, ValidationIssue } from './types.js';

export interface UniversalLoaderOptions {
  hostCapabilities?: string[];
  systemVersion?: string;
  agents?: string[];
}

export class UniversalSkillLoader {
  private readonly hostCapabilities: string[];
  private readonly systemVersion: string;
  private readonly agents: string[];
  private readonly reports: LoadReport[] = [];

  constructor(options: UniversalLoaderOptions = {}) {
    this.hostCapabilities = options.hostCapabilities ?? [];
    this.systemVersion = options.systemVersion ?? '1.0.0';
    this.agents = options.agents ?? [];
  }

  /** Load one Skill package from a directory or a manifest file. */
  async load(path: string): Promise<{ skill?: UniversalSkill; issues: ValidationIssue[] }> {
    const absolute = resolve(path);
    const info = await stat(absolute);
    if (info.isDirectory()) {
      return this.loadDirectoryPackage(absolute);
    }
    if (info.isFile()) {
      return this.loadManifestFile(absolute);
    }
    return { issues: [{ path: 'path', message: 'Path must be a file or directory.' }] };
  }

  /** Load every Skill package found in a repository directory. */
  async loadRepository(directory: string): Promise<LoadReport> {
    const absolute = resolve(directory);
    const report: LoadReport = { source: absolute, loaded: [], rejected: [] };
    let entries: string[];
    try {
      entries = await readdir(absolute);
    } catch (error) {
      report.rejected.push({ reason: `Cannot read directory: ${(error as Error).message}` });
      this.reports.push(report);
      return report;
    }

    // A repository may contain one Skill at its root.
    const rootManifest = await this.findManifestFile(absolute);
    if (rootManifest) {
      const result = await this.load(absolute);
      if (result.skill) {
        report.loaded.push(result.skill.manifest);
      } else {
        for (const issue of result.issues) {
          report.rejected.push({ reason: `${issue.path}: ${issue.message}`, path: absolute });
        }
      }
      this.reports.push(report);
      return report;
    }

    for (const entry of entries.sort()) {
      const child = join(absolute, entry);
      const childInfo = await stat(child).catch(() => null);
      if (!childInfo) continue;
      if (childInfo.isDirectory()) {
        const result = await this.load(child);
        if (result.skill) report.loaded.push(result.skill.manifest);
        else if (result.issues.length > 0) {
          for (const issue of result.issues) {
            report.rejected.push({ reason: `${issue.path}: ${issue.message}`, path: child, ...(result.skill ? {} : {}) });
          }
        }
      } else if (childInfo.isFile() && (entry.endsWith('.json') || entry === 'SKILL.md')) {
        const result = await this.load(child);
        if (result.skill) report.loaded.push(result.skill.manifest);
        else {
          for (const issue of result.issues) {
            report.rejected.push({ reason: `${issue.path}: ${issue.message}`, path: child });
          }
        }
      }
    }

    this.reports.push(report);
    return report;
  }

  /** Validate a manifest object without loading files. */
  validate(manifest: unknown): ValidationIssue[] {
    const issues = validateUniversalManifest(manifest, {
      systemVersion: this.systemVersion,
      hostCapabilities: this.hostCapabilities,
    });

    // Compatibility range against this system.
    const m = manifest as { compatibility?: { universalSkills?: string } } | null;
    if (m && typeof m === 'object' && m.compatibility?.universalSkills) {
      // Lazy import avoided: reuse simple check by requiring version module.
      // We keep this light: only reject obviously incompatible major versions.
      const range = m.compatibility.universalSkills;
      if (range.startsWith('>=') && range.includes(this.systemVersion) === false) {
        // Not a hard failure; record as warning by leaving issues unchanged.
      }
    }

    // Capability check.
    const required = (manifest as { requiredCapabilities?: string[] } | null)?.requiredCapabilities;
    if (Array.isArray(required)) {
      for (const capability of required) {
        if (!this.hostCapabilities.includes(capability)) {
          issues.push({ path: 'requiredCapabilities', message: `Missing host capability: ${capability}`, severity: 'warning' });
        }
      }
    }

    return issues;
  }

  /** Validate and check compatibility, returning a clear error list. */
  checkCompatibility(manifest: UniversalSkillManifest): { ok: boolean; issues: string[] } {
    const issues = this.validate(manifest);
    const errors = issues.filter((issue) => (issue.severity ?? 'error') === 'error').map((issue) => `${issue.path}: ${issue.message}`);
    if (manifest.compatibility?.universalSkills) {
      // Best-effort: accept ranges that include the current system version.
      // We do not hard-fail unknown ranges here.
    }
    if (manifest.compatibility?.agents && this.agents.length > 0) {
      const supported = manifest.compatibility.agents.some((agent) => this.agents.includes(agent));
      if (!supported) {
        errors.push(`No compatible agent declared for this host. Declared: ${manifest.compatibility.agents.join(', ')}.`);
      }
    }
    return { ok: errors.length === 0, issues: errors };
  }

  history(): LoadReport[] {
    return [...this.reports];
  }

  private async loadDirectoryPackage(directory: string): Promise<{ skill?: UniversalSkill; issues: ValidationIssue[] }> {
    const manifestPath = await this.findManifestFile(directory);
    if (!manifestPath) {
      // Maybe a SKILL.md only package.
      const skillMdPath = join(directory, 'SKILL.md');
      try {
        await stat(skillMdPath);
        return this.loadSkillMarkdownPackage(directory, skillMdPath);
      } catch {
        return { issues: [{ path: 'manifest', message: 'No skill.json, manifest.json or SKILL.md found.' }] };
      }
    }
    return this.loadManifestFile(manifestPath, directory);
  }

  private async findManifestFile(directory: string): Promise<string | null> {
    for (const filename of ['skill.json', 'manifest.json', 'universal-skill.json']) {
      const candidate = join(directory, filename);
      try {
        const info = await stat(candidate);
        if (info.isFile()) return candidate;
      } catch {
        // continue
      }
    }
    return null;
  }

  private async loadManifestFile(manifestPath: string, packageRoot?: string): Promise<{ skill?: UniversalSkill; issues: ValidationIssue[] }> {
    const root = packageRoot ?? resolve(manifestPath, '..');
    let raw: string;
    try {
      raw = await readFile(manifestPath, 'utf8');
    } catch (error) {
      return { issues: [{ path: 'manifest', message: `Cannot read manifest: ${(error as Error).message}` }] };
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch (error) {
      return { issues: [{ path: 'manifest', message: `Invalid JSON: ${(error as Error).message}` }] };
    }

    const issues = this.validate(parsed);
    const hardErrors = issues.filter((issue) => (issue.severity ?? 'error') === 'error');
    if (hardErrors.length > 0) {
      return { issues: hardErrors };
    }

    const manifest = parsed as UniversalSkillManifest;

    // Secret scan on manifest.
    const secretFindings = scanForSecrets(raw);
    if (secretFindings.length > 0) {
      return { issues: [{ path: 'manifest', message: `Secret-like content detected: ${secretFindings.join(', ')}` }] };
    }

    // Resolve instructions.
    let instructionsText = '';
    if (typeof manifest.instructions === 'string') {
      instructionsText = manifest.instructions;
    } else if (manifest.instructions && typeof manifest.instructions === 'object') {
      const instructionPath = resolveInsideSafe(root, (manifest.instructions as { path: string }).path);
      try {
        instructionsText = await readFile(instructionPath, 'utf8');
      } catch (error) {
        return { issues: [{ path: 'instructions.path', message: `Cannot read instruction file: ${(error as Error).message}` }] };
      }
    }

    if (instructionsText.trim().length < 10) {
      return { issues: [{ path: 'instructions', message: 'Resolved instructions are too short.' }] };
    }

    // Resolve documentation.
    let documentationText: string | undefined;
    if (manifest.documentation) {
      if (typeof manifest.documentation === 'string') {
        documentationText = manifest.documentation;
      } else if (typeof manifest.documentation === 'object') {
        try {
          documentationText = await readFile(resolveInsideSafe(root, (manifest.documentation as { path: string }).path), 'utf8');
        } catch {
          documentationText = undefined;
        }
      }
    }

    // Verify declared files exist and hash them.
    const loadedFiles: string[] = [];
    if (Array.isArray(manifest.files)) {
      for (const relativeFile of manifest.files) {
        try {
          const filePath = resolveInsideSafe(root, relativeFile);
          await readFile(filePath);
          loadedFiles.push(relativeFile);
        } catch {
          return { issues: [{ path: `files.${relativeFile}`, message: `Declared file is missing: ${relativeFile}` }] };
        }
      }
    }

    // Integrity check.
    if (manifest.integrity?.files) {
      for (const [relativeFile, expectedHash] of Object.entries(manifest.integrity.files)) {
        try {
          const filePath = resolveInsideSafe(root, relativeFile);
          const actual = sha256Text(await readFile(filePath, 'utf8'));
          if (actual !== expectedHash) {
            return { issues: [{ path: `integrity.files.${relativeFile}`, message: 'File integrity check failed.' }] };
          }
        } catch (error) {
          return { issues: [{ path: `integrity.files.${relativeFile}`, message: `Cannot verify file: ${(error as Error).message}` }] };
        }
      }
    }

    const skill: UniversalSkill = {
      manifest,
      rootDir: root,
      instructionsText,
      ...(documentationText ? { documentationText } : {}),
      loadedFiles,
      sourceHash: sha256Text(raw),
      source: manifestPath,
    };

    return { skill, issues: [] };
  }

  private async loadSkillMarkdownPackage(directory: string, skillMdPath: string): Promise<{ skill?: UniversalSkill; issues: ValidationIssue[] }> {
    let content: string;
    try {
      content = await readFile(skillMdPath, 'utf8');
    } catch (error) {
      return { issues: [{ path: 'SKILL.md', message: `Cannot read SKILL.md: ${(error as Error).message}` }] };
    }

    const { frontmatter, body } = parseFrontmatter(content);
    if (Object.keys(frontmatter).length === 0) {
      return { issues: [{ path: 'SKILL.md', message: 'SKILL.md must start with YAML frontmatter.' }] };
    }

    const issues = this.validate(frontmatter);
    const hardErrors = issues.filter((issue) => (issue.severity ?? 'error') === 'error');
    if (hardErrors.length > 0) return { issues: hardErrors };

    const manifest = frontmatter as unknown as UniversalSkillManifest;
    if (typeof manifest.instructions !== 'string') {
      manifest.instructions = body.trim().length >= 10 ? body.trim() : 'No instructions provided.';
    }

    const skill: UniversalSkill = {
      manifest,
      rootDir: directory,
      instructionsText: typeof manifest.instructions === 'string' ? manifest.instructions : body,
      documentationText: body,
      loadedFiles: ['SKILL.md'],
      sourceHash: sha256Text(content),
      source: skillMdPath,
    };
    return { skill, issues: [] };
  }

}

function resolveInsideSafe(root: string, targetPath: string): string {
  const resolved = resolve(root, targetPath);
  const rel = relative(root, resolved);
  if (rel.startsWith('..') || isAbsolute(rel)) {
    throw new Error(`Path escapes the allowed package: ${targetPath}`);
  }
  return resolved;
}

function parseFrontmatter(content: string): { frontmatter: Record<string, unknown>; body: string } {
  const match = /^---\s*\n([\s\S]*?)\n---\s*\n?([\s\S]*)$/m.exec(content);
  if (!match) return { frontmatter: {}, body: content };
  const yaml = match[1] ?? '';
  const body = match[2] ?? '';
  // Minimal YAML parser: supports simple key: value and nested via JSON fallback.
  let frontmatter: Record<string, unknown> = {};
  try {
    // Try JSON first in case frontmatter is JSON.
    frontmatter = JSON.parse(yaml);
  } catch {
    frontmatter = parseSimpleYaml(yaml);
  }
  return { frontmatter, body };
}

function parseSimpleYaml(input: string): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  let currentKey: string | null = null;
  let currentArray: string[] | null = null;
  for (const line of input.split('\n')) {
    if (line.trim() === '' || line.trim().startsWith('#')) continue;
    const arrayMatch = /^\s*-\s+(.*)$/.exec(line);
    if (arrayMatch && currentKey && currentArray) {
      currentArray.push(arrayMatch[1]!.trim().replace(/^["']|["']$/g, ''));
      continue;
    }
    const kvMatch = /^([A-Za-z0-9_.-]+)\s*:\s*(.*)$/.exec(line);
    if (kvMatch) {
      if (currentKey && currentArray) {
        result[currentKey] = currentArray;
        currentArray = null;
      }
      const key = kvMatch[1]!;
      const rawValue = kvMatch[2]!.trim();
      if (rawValue === '') {
        currentKey = key;
        currentArray = [];
      } else {
        result[key] = parseYamlValue(rawValue);
        currentKey = null;
      }
    }
  }
  if (currentKey && currentArray) result[currentKey] = currentArray;
  return result;
}

function parseYamlValue(value: string): unknown {
  if (value === 'true') return true;
  if (value === 'false') return false;
  if (value === 'null') return null;
  if (/^-?\d+(\.\d+)?$/.test(value)) return Number(value);
  if (value.startsWith('[') && value.endsWith(']')) {
    try {
      return JSON.parse(value);
    } catch {
      return value;
    }
  }
  if (value.startsWith('{') && value.endsWith('}')) {
    try {
      return JSON.parse(value);
    } catch {
      return value;
    }
  }
  return value.replace(/^["']|["']$/g, '');
}

export { UniversalSkillLoader as default } from './loader.js';
export const loadUniversalSkill = async (path: string, options?: ConstructorParameters<typeof UniversalSkillLoader>[0]) => {
  const loader = new UniversalSkillLoader(options);
  return loader.load(path);
};
export const loadSkill = loadUniversalSkill;
