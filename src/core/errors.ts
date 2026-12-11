/**
 * Error handling for the Skill system.
 *
 * Every failure that reaches the API carries a stable machine code, a message
 * that a user can read, and optional structured details.
 */

export type SkillErrorCode =
  | 'SKILL_NOT_FOUND'
  | 'INVALID_PARAMETERS'
  | 'MISSING_PERMISSION'
  | 'DEPENDENCY_UNRESOLVED'
  | 'VERSION_INCOMPATIBLE'
  | 'SKILL_FAILED'
  | 'VERIFICATION_FAILED'
  | 'PROVIDER_UNAVAILABLE'
  | 'CLIP_NOT_FOUND'
  | 'TRACK_NOT_FOUND'
  | 'INVALID_TIMELINE'
  | 'INVALID_PROJECT'
  | 'APPROVAL_REQUIRED'
  | 'CONFIRMATION_REQUIRED'
  | 'NOTHING_TO_UNDO'
  | 'NOTHING_TO_REDO'
  | 'UNKNOWN_INTENT'
  | 'CLARIFICATION_REQUIRED'
  | 'MEDIA_REQUIRED'
  | 'IO_ERROR'
  | 'INVALID_SKILL_DEFINITION';

export interface SerializedSkillError {
  code: SkillErrorCode;
  message: string;
  details?: unknown;
}

export class SkillError extends Error {
  readonly code: SkillErrorCode;
  readonly details?: unknown;

  constructor(code: SkillErrorCode, message: string, details?: unknown) {
    super(message);
    this.name = 'SkillError';
    this.code = code;
    this.details = details;
  }

  toJSON(): SerializedSkillError {
    return this.details === undefined
      ? { code: this.code, message: this.message }
      : { code: this.code, message: this.message, details: this.details };
  }
}

/** Convert anything that was thrown into a SerializedSkillError. */
export function toSerializedError(error: unknown): SerializedSkillError {
  if (error instanceof SkillError) return error.toJSON();
  if (error instanceof Error) {
    return { code: 'SKILL_FAILED', message: error.message };
  }
  return { code: 'SKILL_FAILED', message: String(error) };
}

/** True when the thrown value is one of our typed errors. */
export function isSkillError(error: unknown): error is SkillError {
  return error instanceof SkillError;
}
