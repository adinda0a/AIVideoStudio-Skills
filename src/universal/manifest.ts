import { isSemver } from '../core/version.js';
import type { UniversalSkillManifest, ValidationIssue } from './types.js';

const ID_PATTERN = /^[a-z][a-z0-9_-]*(\.[a-z][a-z0-9_-]*)*$/;
const SYSTEM_VERSION = '1.0.0';

export const UNIVERSAL_MANIFEST_FILENAMES = ['skill.json', 'manifest.json', 'universal-skill.json'];

export function validateUniversalManifest(
  manifest: unknown,
  options: { systemVersion?: string; hostCapabilities?: string[] } = {},
): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const systemVersion = options.systemVersion ?? SYSTEM_VERSION;

  if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) {
    return [{ path: 'manifest', message: 'Manifest must be a JSON object.' }];
  }

  const m = manifest as Record<string, unknown>;

  if (typeof m.id !== 'string' || !ID_PATTERN.test(m.id)) {
    issues.push({ path: 'id', message: 'Skill id must be a lowercase dot-separated slug, for example "docs.summarize".' });
  }
  if (typeof m.name !== 'string' || m.name.trim().length === 0) {
    issues.push({ path: 'name', message: 'Skill name is required.' });
  }
  if (typeof m.version !== 'string' || !isSemver(m.version)) {
    issues.push({ path: 'version', message: 'Skill version must be semantic, for example 1.0.0.' });
  }
  if (typeof m.description !== 'string' || m.description.trim().length < 10) {
    issues.push({ path: 'description', message: 'Description must explain the Skill in at least 10 characters.' });
  }

  // Instructions may be inline text or { path }.
  if (typeof m.instructions === 'string') {
    if (m.instructions.trim().length < 10) {
      issues.push({ path: 'instructions', message: 'Instructions must contain at least 10 characters.' });
    }
  } else if (m.instructions && typeof m.instructions === 'object' && !Array.isArray(m.instructions)) {
    const instructions = m.instructions as Record<string, unknown>;
    if (typeof instructions.path !== 'string' || instructions.path.trim().length === 0) {
      issues.push({ path: 'instructions.path', message: 'Instruction path must be a non-empty string.' });
    }
  } else {
    issues.push({ path: 'instructions', message: 'Instructions are required, as text or { path }.' });
  }

  // Compatibility.
  const compatibility = m.compatibility;
  if (compatibility !== undefined) {
    if (typeof compatibility !== 'object' || Array.isArray(compatibility)) {
      issues.push({ path: 'compatibility', message: 'Compatibility must be an object.' });
    } else {
      const c = compatibility as Record<string, unknown>;
      if (c.universalSkills !== undefined && typeof c.universalSkills !== 'string') {
        issues.push({ path: 'compatibility.universalSkills', message: 'Compatibility range must be a string.' });
      }
      if (c.agents !== undefined && (!Array.isArray(c.agents) || c.agents.some((item) => typeof item !== 'string'))) {
        issues.push({ path: 'compatibility.agents', message: 'Compatibility agents must be an array of strings.' });
      }
    }
  }

  // Input/output.
  if (m.input !== undefined) {
    if (typeof m.input !== 'object' || Array.isArray(m.input)) {
      issues.push({ path: 'input', message: 'Input must be an object.' });
    } else {
      const input = m.input as Record<string, unknown>;
      if (typeof input.description !== 'string' || input.description.trim().length === 0) {
        issues.push({ path: 'input.description', message: 'Input description is required.' });
      }
      if (input.requires !== undefined && (!Array.isArray(input.requires) || input.requires.some((item) => typeof item !== 'string'))) {
        issues.push({ path: 'input.requires', message: 'Input requires must be an array of strings.' });
      }
    }
  }
  if (m.output !== undefined) {
    if (typeof m.output !== 'object' || Array.isArray(m.output)) {
      issues.push({ path: 'output', message: 'Output must be an object.' });
    } else {
      const output = m.output as Record<string, unknown>;
      if (typeof output.describes !== 'string' || output.describes.trim().length === 0) {
        issues.push({ path: 'output.describes', message: 'Output description is required.' });
      }
      if (!Array.isArray(output.fields) || output.fields.some((item) => typeof item !== 'string')) {
        issues.push({ path: 'output.fields', message: 'Output fields must be an array of strings.' });
      }
    }
  }

  // Dependencies.
  if (m.dependencies !== undefined) {
    if (typeof m.dependencies !== 'object' || Array.isArray(m.dependencies)) {
      issues.push({ path: 'dependencies', message: 'Dependencies must be an object.' });
    } else {
      const deps = m.dependencies as Record<string, unknown>;
      for (const key of ['skills', 'capabilities', 'packages']) {
        if (deps[key] !== undefined && (!Array.isArray(deps[key]) || (deps[key] as unknown[]).some((item) => typeof item !== 'string'))) {
          issues.push({ path: `dependencies.${key}`, message: `dependencies.${key} must be an array of strings.` });
        }
      }
    }
  }

  // Permissions.
  if (m.permissions !== undefined) {
    if (!Array.isArray(m.permissions) || m.permissions.some((item) => typeof item !== 'string')) {
      issues.push({ path: 'permissions', message: 'Permissions must be an array of strings.' });
    }
  }

  // Examples.
  if (m.examples !== undefined) {
    if (!Array.isArray(m.examples)) {
      issues.push({ path: 'examples', message: 'Examples must be an array.' });
    }
  }

  // Runtime.
  if (m.runtime !== undefined) {
    if (typeof m.runtime !== 'object' || Array.isArray(m.runtime)) {
      issues.push({ path: 'runtime', message: 'Runtime must be an object.' });
    } else {
      const runtime = m.runtime as Record<string, unknown>;
      if (runtime.type !== undefined && typeof runtime.type !== 'string') {
        issues.push({ path: 'runtime.type', message: 'Runtime type must be a string.' });
      }
      if (runtime.entry !== undefined && typeof runtime.entry !== 'string') {
        issues.push({ path: 'runtime.entry', message: 'Runtime entry must be a string.' });
      }
    }
  }

  // Files.
  if (m.files !== undefined) {
    if (!Array.isArray(m.files) || m.files.some((item) => typeof item !== 'string')) {
      issues.push({ path: 'files', message: 'Files must be an array of relative paths.' });
    } else {
      for (const file of m.files as string[]) {
        if (file.includes('..') || file.startsWith('/') || file.includes('\\')) {
          issues.push({ path: 'files', message: `Unsafe file path: ${file}` });
        }
      }
    }
  }

  // Integrity.
  if (m.integrity !== undefined) {
    if (typeof m.integrity !== 'object' || Array.isArray(m.integrity)) {
      issues.push({ path: 'integrity', message: 'Integrity must be an object.' });
    } else {
      const integrity = m.integrity as Record<string, unknown>;
      if (integrity.files !== undefined) {
        if (typeof integrity.files !== 'object' || Array.isArray(integrity.files)) {
          issues.push({ path: 'integrity.files', message: 'Integrity files must be an object of path to hash.' });
        }
      }
    }
  }

  return issues;
}

export function isUniversalManifest(value: unknown): value is UniversalSkillManifest {
  return validateUniversalManifest(value).length === 0;
}

export const validateManifest = validateUniversalManifest;
export const validateSkillManifest = validateUniversalManifest;
export const validateUniversalSkillManifest = validateUniversalManifest;
