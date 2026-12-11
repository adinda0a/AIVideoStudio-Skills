/**
 * Skill validator: checks a skill definition and its parameters before a run.
 */

import { SkillError } from './errors.js';
import { isSemver } from './version.js';
import type { ParamSpec, ParamValues, Skill, SkillCategory, Permission } from './types.js';
import { ALL_PERMISSIONS } from './permissions.js';

export interface ValidationIssue {
  path: string;
  message: string;
}

const SKILL_ID_PATTERN = /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/;
const CATEGORIES: SkillCategory[] = ['analysis', 'video', 'audio', 'subtitle', 'ai', 'social', 'system'];
const PARAM_TYPES = [
  'number',
  'integer',
  'boolean',
  'string',
  'enum',
  'clipRef',
  'clipRefList',
  'trackRef',
  'path',
  'numberList',
  'json',
];
const INPUTS = ['project', 'timeline', 'clips', 'selection', 'audio', 'subtitles', 'beats'];

export function validateSkillDefinition(skill: Skill): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const manifest = skill?.manifest;
  if (!manifest) return [{ path: 'manifest', message: 'Skill has no manifest.' }];

  if (!SKILL_ID_PATTERN.test(manifest.id ?? '')) {
    issues.push({ path: 'id', message: 'Skill id must look like "video.trim" (lowercase, dot separated).' });
  }
  if (!manifest.name || manifest.name.trim().length === 0) {
    issues.push({ path: 'name', message: 'Skill name is empty.' });
  }
  if (!isSemver(manifest.version ?? '')) {
    issues.push({ path: 'version', message: 'Skill version must be semantic, for example 1.0.0.' });
  }
  if (!manifest.description || manifest.description.trim().length < 10) {
    issues.push({ path: 'description', message: 'Description must explain the skill in at least 10 characters.' });
  }
  if (!CATEGORIES.includes(manifest.category)) {
    issues.push({ path: 'category', message: `Category must be one of: ${CATEGORIES.join(', ')}.` });
  }
  if (!manifest.parameters || typeof manifest.parameters !== 'object') {
    issues.push({ path: 'parameters', message: 'Parameters map is required (may be empty).' });
  } else {
    for (const [name, spec] of Object.entries(manifest.parameters)) {
      issues.push(...validateParamSpec(`parameters.${name}`, spec));
    }
    for (const key of ['required', 'default'] as const) {
      // no-op, kept for clarity
      void key;
    }
  }
  if (!manifest.input || !Array.isArray(manifest.input.requires)) {
    issues.push({ path: 'input', message: 'Input spec with a "requires" list is required.' });
  } else {
    for (const requirement of manifest.input.requires) {
      if (!INPUTS.includes(requirement)) {
        issues.push({ path: 'input.requires', message: `Unknown input requirement "${requirement}".` });
      }
    }
    if (!manifest.input.description) {
      issues.push({ path: 'input.description', message: 'Input description is required.' });
    }
  }
  if (!manifest.output || !Array.isArray(manifest.output.fields)) {
    issues.push({ path: 'output', message: 'Output spec with a "fields" list is required.' });
  }
  if (!manifest.dependencies || typeof manifest.dependencies !== 'object') {
    issues.push({ path: 'dependencies', message: 'Dependencies object is required (may be empty).' });
  }
  if (!Array.isArray(manifest.permissions)) {
    issues.push({ path: 'permissions', message: 'Permissions array is required.' });
  } else {
    for (const permission of manifest.permissions) {
      if (!ALL_PERMISSIONS.includes(permission as Permission)) {
        issues.push({ path: 'permissions', message: `Unknown permission "${permission}".` });
      }
    }
  }
  if (!Array.isArray(manifest.examples) || manifest.examples.length === 0) {
    issues.push({ path: 'examples', message: 'At least one usage example is required.' });
  }
  if (!manifest.instructions || manifest.instructions.trim().length < 10) {
    issues.push({ path: 'instructions', message: 'Usage instructions are required.' });
  }
  if (typeof skill.execute !== 'function') {
    issues.push({ path: 'execute', message: 'Skill must implement execute().' });
  }
  return issues;
}

function validateParamSpec(path: string, spec: ParamSpec): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  if (!spec || typeof spec !== 'object') return [{ path, message: 'Parameter spec must be an object.' }];
  if (!PARAM_TYPES.includes(spec.type)) {
    issues.push({ path: `${path}.type`, message: `Unknown type "${spec.type}".` });
  }
  if (!spec.description) issues.push({ path: `${path}.description`, message: 'Parameter description is required.' });
  if (spec.type === 'enum' && (!spec.values || spec.values.length === 0)) {
    issues.push({ path: `${path}.values`, message: 'Enum parameters need a values list.' });
  }
  if (spec.minimum !== undefined && spec.maximum !== undefined && spec.minimum > spec.maximum) {
    issues.push({ path, message: 'minimum is greater than maximum.' });
  }
  if (spec.default !== undefined) {
    const issue = checkValue(path, spec, spec.default, true);
    if (issue) issues.push(issue);
  }
  return issues;
}

export interface ParamValidation {
  ok: boolean;
  errors: ValidationIssue[];
  value: ParamValues;
}

export function validateParams(
  parameters: Record<string, ParamSpec>,
  input: ParamValues = {},
): ParamValidation {
  const errors: ValidationIssue[] = [];
  const value: ParamValues = {};

  for (const [name, spec] of Object.entries(parameters)) {
    const raw = input[name];
    if (raw === undefined || raw === null) {
      if (spec.default !== undefined) {
        value[name] = spec.default;
      } else if (spec.required) {
        errors.push({ path: name, message: `Parameter "${name}" is required. ${spec.description}` });
      }
      continue;
    }
    const coerced = coerce(name, spec, raw, errors);
    if (coerced !== undefined) value[name] = coerced;
  }

  for (const name of Object.keys(input)) {
    if (!(name in parameters)) {
      errors.push({ path: name, message: `Unknown parameter "${name}".` });
    }
  }

  return { ok: errors.length === 0, errors, value };
}

function coerce(name: string, spec: ParamSpec, raw: unknown, errors: ValidationIssue[]): unknown {
  switch (spec.type) {
    case 'number':
    case 'integer': {
      const numeric = typeof raw === 'string' ? Number(raw.replace(',', '.')) : raw;
      if (typeof numeric !== 'number' || !Number.isFinite(numeric)) {
        errors.push({ path: name, message: `Parameter "${name}" must be a number.` });
        return undefined;
      }
      if (spec.type === 'integer' && !Number.isInteger(numeric)) {
        errors.push({ path: name, message: `Parameter "${name}" must be a whole number.` });
        return undefined;
      }
      const issue = checkValue(name, spec, numeric);
      if (issue) errors.push(issue);
      return numeric;
    }
    case 'boolean': {
      if (typeof raw === 'boolean') return raw;
      if (raw === 'true' || raw === 'false') return raw === 'true';
      errors.push({ path: name, message: `Parameter "${name}" must be true or false.` });
      return undefined;
    }
    case 'enum': {
      if (typeof raw !== 'string' || !(spec.values ?? []).includes(raw)) {
        errors.push({
          path: name,
          message: `Parameter "${name}" must be one of: ${(spec.values ?? []).join(', ')}.`,
        });
        return undefined;
      }
      return raw;
    }
    case 'clipRefList': {
      const list = Array.isArray(raw)
        ? raw
        : typeof raw === 'string'
          ? raw.split(',').map((item) => item.trim())
          : null;
      if (!list || list.length === 0 || list.some((item) => typeof item !== 'string' || item.trim().length === 0)) {
        errors.push({ path: name, message: `Parameter "${name}" must be a list of clip ids.` });
        return undefined;
      }
      return list as string[];
    }
    case 'numberList': {
      const list = Array.isArray(raw)
        ? raw
        : typeof raw === 'string'
          ? raw.split(',').map((item) => item.trim())
          : null;
      if (!list || list.length === 0) {
        errors.push({ path: name, message: `Parameter "${name}" must be a list of numbers.` });
        return undefined;
      }
      const numbers = list.map((item) => (typeof item === 'string' ? Number(item) : item));
      if (numbers.some((value) => typeof value !== 'number' || !Number.isFinite(value))) {
        errors.push({ path: name, message: `Parameter "${name}" must contain only numbers.` });
        return undefined;
      }
      return numbers as number[];
    }
    case 'json': {
      if (raw === null || raw === undefined) {
        errors.push({ path: name, message: `Parameter "${name}" must be an object or array.` });
        return undefined;
      }
      if (typeof raw === 'string') {
        try {
          return JSON.parse(raw) as unknown;
        } catch {
          errors.push({ path: name, message: `Parameter "${name}" must be valid JSON.` });
          return undefined;
        }
      }
      if (typeof raw !== 'object') {
        errors.push({ path: name, message: `Parameter "${name}" must be an object or array.` });
        return undefined;
      }
      return raw;
    }
    case 'clipRef':
    case 'trackRef':
    case 'path':
    case 'string': {
      if (typeof raw !== 'string' || raw.trim().length === 0) {
        errors.push({ path: name, message: `Parameter "${name}" must be a non-empty string.` });
        return undefined;
      }
      return raw;
    }
    default:
      errors.push({ path: name, message: `Parameter "${name}" has unsupported type.` });
      return undefined;
  }
}

function checkValue(
  path: string,
  spec: ParamSpec,
  value: unknown,
  isDefault = false,
): ValidationIssue | undefined {
  if ((spec.type === 'number' || spec.type === 'integer') && typeof value === 'number') {
    if (spec.minimum !== undefined && value < spec.minimum) {
      return { path, message: `Value ${value} is below the minimum ${spec.minimum}.` };
    }
    if (spec.maximum !== undefined && value > spec.maximum) {
      return { path, message: `Value ${value} is above the maximum ${spec.maximum}.` };
    }
  }
  if (spec.type === 'enum' && typeof value === 'string' && !(spec.values ?? []).includes(value)) {
    return { path, message: `Value "${value}" is not allowed.` };
  }
  if (isDefault) return undefined;
  return undefined;
}

/** Throw a typed error when validation fails. */
export function assertValidParams(parameters: Record<string, ParamSpec>, input: ParamValues): ParamValues {
  const result = validateParams(parameters, input);
  if (!result.ok) {
    throw new SkillError(
      'INVALID_PARAMETERS',
      result.errors.map((issue) => `${issue.path}: ${issue.message}`).join(' '),
      { errors: result.errors },
    );
  }
  return result.value;
}
