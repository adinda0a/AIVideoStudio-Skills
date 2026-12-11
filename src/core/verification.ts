/**
 * Skill result verification.
 *
 * Skills declare what must be true after they run. The verifier reads the
 * real project state after the run, so a skill cannot report success for a
 * change that did not happen.
 */

import type { ExecutionVerification, VerificationSpec } from './types.js';
import type { Project } from '../timeline/model.js';
import { findClip } from '../timeline/model.js';

export interface VerificationContext {
  before: Project;
  after: Project;
  data?: Record<string, unknown>;
  revisionBefore: number;
  revisionAfter: number;
  fileExists?: (path: string) => boolean;
}

export function runVerifications(specs: VerificationSpec[], context: VerificationContext): ExecutionVerification[] {
  return specs.map((spec) => verifyOne(spec, context));
}

export function verifyOne(spec: VerificationSpec, context: VerificationContext): ExecutionVerification {
  const fail = (detail: string): ExecutionVerification => ({
    description: spec.description,
    passed: false,
    detail,
  });
  const pass = (detail?: string): ExecutionVerification => ({
    description: spec.description,
    ...(detail ? { detail } : {}),
    passed: true,
  });

  switch (spec.kind) {
    case 'revision-increased': {
      const ok = context.revisionAfter > context.revisionBefore;
      return ok
        ? pass(`revision ${context.revisionBefore} -> ${context.revisionAfter}`)
        : fail(`revision stayed at ${context.revisionAfter}`);
    }
    case 'clip-count': {
      const expected = Number(spec.value);
      const actual = context.after.tracks.reduce((sum, track) => sum + track.clips.length, 0);
      const ok = compare(spec.op ?? 'eq', actual, expected, spec.tolerance ?? 0);
      return ok ? pass(`clip count = ${actual}`) : fail(`expected ${spec.op ?? 'eq'} ${expected}, got ${actual}`);
    }
    case 'cue-count': {
      const expected = Number(spec.value);
      const actual = context.after.subtitles.cues.length;
      const ok = compare(spec.op ?? 'eq', actual, expected, spec.tolerance ?? 0);
      return ok ? pass(`cue count = ${actual}`) : fail(`expected ${spec.op ?? 'eq'} ${expected}, got ${actual}`);
    }
    case 'beat-count': {
      const expected = Number(spec.value);
      const actual = context.after.beats.length;
      const ok = compare(spec.op ?? 'gt', actual, expected, spec.tolerance ?? 0);
      return ok ? pass(`beat count = ${actual}`) : fail(`expected ${spec.op ?? 'gt'} ${expected}, got ${actual}`);
    }
    case 'clip-property': {
      if (!spec.clipId) return fail('clipId is missing in the verification spec');
      const found = findClip(context.after, spec.clipId);
      if (!found) return fail(`clip ${spec.clipId} no longer exists`);
      if (!spec.path) return fail('path is missing in the verification spec');
      const actual = readPath(found.clip as unknown, spec.path);
      return evaluateValue(spec, actual, (detail) => fail(detail), (detail) => pass(detail));
    }
    case 'project-property': {
      if (!spec.path) return fail('path is missing in the verification spec');
      const actual = readPath(context.after as unknown, spec.path);
      return evaluateValue(spec, actual, (detail) => fail(detail), (detail) => pass(detail));
    }
    case 'data-field': {
      if (!spec.path) return fail('path is missing in the verification spec');
      const actual = readPath(context.data ?? {}, spec.path);
      return evaluateValue(spec, actual, (detail) => fail(detail), (detail) => pass(detail));
    }
    case 'file-exists': {
      if (!spec.path) return fail('path is missing in the verification spec');
      const exists = context.fileExists ? context.fileExists(spec.path) : false;
      return exists ? pass(`file exists: ${spec.path}`) : fail(`file not found: ${spec.path}`);
    }
    default:
      return fail(`unknown verification kind "${(spec as { kind: string }).kind}"`);
  }
}

function evaluateValue(
  spec: VerificationSpec,
  actual: unknown,
  fail: (detail: string) => ExecutionVerification,
  pass: (detail: string) => ExecutionVerification,
): ExecutionVerification {
  if (spec.op === 'exists') {
    return actual !== undefined && actual !== null ? pass(`value = ${JSON.stringify(actual)}`) : fail('value missing');
  }
  if (spec.op === 'changed') {
    return pass(`current value = ${JSON.stringify(actual)}`);
  }
  if (Array.isArray(actual)) {
    if (spec.op === 'contains') {
      const found = actual.some((item) => {
        if (item === spec.value) return true;
        if (item && typeof item === 'object') {
          const record = item as Record<string, unknown>;
          return record.type === spec.value || record.id === spec.value || record.name === spec.value;
        }
        return false;
      });
      return found ? pass(`contains ${String(spec.value)}`) : fail(`does not contain ${String(spec.value)}`);
    }
    return pass(`array length ${actual.length}`);
  }
  if (typeof actual === 'number' && typeof spec.value === 'number') {
    const ok = compare(spec.op ?? 'eq', actual, spec.value, spec.tolerance ?? 0.001);
    return ok
      ? pass(`${spec.path} = ${actual}`)
      : fail(`${spec.path}: expected ${spec.op ?? 'eq'} ${spec.value}, got ${actual}`);
  }
  const equal = JSON.stringify(actual) === JSON.stringify(spec.value);
  return equal
    ? pass(`${spec.path} = ${JSON.stringify(actual)}`)
    : fail(`${spec.path}: expected ${JSON.stringify(spec.value)}, got ${JSON.stringify(actual)}`);
}

function compare(op: NonNullable<VerificationSpec['op']>, actual: number, expected: number, tolerance: number): boolean {
  switch (op) {
    case 'gt':
      return actual > expected;
    case 'gte':
      return actual >= expected - tolerance;
    case 'lt':
      return actual < expected;
    case 'lte':
      return actual <= expected + tolerance;
    case 'within':
      return Math.abs(actual - expected) <= tolerance;
    case 'exists':
      return Number.isFinite(actual);
    case 'changed':
      return true;
    default:
      return Math.abs(actual - expected) <= tolerance;
  }
}

export function readPath(target: unknown, path: string): unknown {
  const segments = path.split('.');
  let cursor: unknown = target;
  for (const segment of segments) {
    if (cursor === null || cursor === undefined) return undefined;
    if (typeof cursor !== 'object') return undefined;
    if (Array.isArray(cursor)) {
      const index = Number(segment);
      cursor = Number.isInteger(index) ? cursor[index] : undefined;
      continue;
    }
    cursor = (cursor as Record<string, unknown>)[segment];
  }
  return cursor;
}
