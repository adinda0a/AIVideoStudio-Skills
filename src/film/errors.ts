/** Errors from the film pipeline. */

import { SkillError, type SkillErrorCode } from '../core/errors.js';

export type FilmErrorCode =
  | 'FILM_NOT_FOUND'
  | 'INVALID_STAGE'
  | 'STAGE_BLOCKED'
  | 'INVALID_INPUT'
  | 'QUALITY_FAILED'
  | 'SCENE_NOT_FOUND'
  | 'SHOT_NOT_FOUND'
  | 'LINE_NOT_FOUND'
  | 'CHARACTER_NOT_FOUND'
  | 'CONTINUITY_VIOLATION'
  | 'APPROVAL_REQUIRED';

export class FilmError extends SkillError {
  readonly filmCode: FilmErrorCode;

  constructor(code: FilmErrorCode, message: string, details?: unknown) {
    super(code as unknown as SkillErrorCode, message, details);
    this.name = 'FilmError';
    this.filmCode = code;
  }
}
