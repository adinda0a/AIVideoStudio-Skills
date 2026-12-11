/**
 * Shared numeric helpers and validation for timeline operations.
 */

import { SkillError } from '../core/errors.js';

export const EPSILON = 0.001;

export function round(value: number, digits = 3): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

export function clamp(value: number, minimum: number, maximum: number): number {
  return Math.min(maximum, Math.max(minimum, value));
}

export function assertFinite(name: string, value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new SkillError('INVALID_PARAMETERS', `"${name}" must be a finite number.`, { name, value });
  }
  return value;
}

export function assertRange(name: string, value: number, minimum: number, maximum: number): number {
  if (value < minimum || value > maximum) {
    throw new SkillError(
      'INVALID_PARAMETERS',
      `"${name}" must be between ${minimum} and ${maximum}, got ${value}.`,
      { name, value, minimum, maximum },
    );
  }
  return value;
}

/** Assign with a temporary cast so strict optional-property checks stay simple. */
export function setOptional<T extends object, K extends keyof T>(target: T, key: K, value: T[K]): void {
  target[key] = value;
}

export function deleteOptional<T extends object, K extends keyof T>(target: T, key: K): void {
  delete target[key];
}
