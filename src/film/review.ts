/**
 * Director review engine.
 *
 * Automatic checks before and after scene generation. Returns PASS, WARNING,
 * FAILED or NEEDS_REVIEW with causes and recommendations.
 */

import type {
  DirectorReviewIssue,
  DirectorReviewReport,
  DirectorReviewStatus,
  FilmProject,
  QualityIssue,
} from './types.js';
import { reviewFilm, blockingIssues } from './quality.js';
import { consistencyIssues } from './characters.js';
import { checkScriptContinuity } from './script.js';

export interface ReviewInput {
  film: FilmProject;
  sceneId?: string;
  shotId?: string;
}

export class DirectorReviewEngine {
  private film: FilmProject | undefined;
  constructor(film?: FilmProject) { this.film = film; }
  review(film?: FilmProject, sceneId?: string, shotId?: string): DirectorReviewReport {
    const target = film ?? this.film;
    if (!target) throw new Error('No film provided.');
    return directorReview(target, sceneId, shotId);
  }
}

export class ReviewEngine extends DirectorReviewEngine {}
export class FilmReviewer extends DirectorReviewEngine {}

export function directorReview(filmOrInput: FilmProject | { film: FilmProject }, sceneId?: string, shotId?: string): DirectorReviewReport {
  const film = (filmOrInput as { film?: FilmProject }).film ?? (filmOrInput as FilmProject);
  const baseReport = reviewFilm(film);
  const issues: DirectorReviewIssue[] = baseReport.issues.map((issue: QualityIssue) => ({
    code: issue.code,
    severity: issue.severity,
    message: issue.message,
    ...(issue.sceneId ? { sceneId: issue.sceneId } : {}),
    ...(issue.shotId ? { shotId: issue.shotId } : {}),
    recommendation: recommendationFor(issue.code),
  }));

  // Scene-specific filter
  const filtered = sceneId
    ? issues.filter((issue) => !issue.sceneId || issue.sceneId === sceneId)
    : issues;
  const shotFiltered = shotId
    ? filtered.filter((issue) => !issue.shotId || issue.shotId === shotId)
    : filtered;

  // Continuity validation
  if (film.scenes.length > 0) {
    const consistency = consistencyIssues(film.characters, film.scenes);
    for (const issue of consistency) {
      shotFiltered.push({
        code: issue.code,
        severity: issue.code === 'UNKNOWN_CHARACTER' ? 'error' : 'warning',
        message: issue.message,
        ...(issue.sceneId ? { sceneId: issue.sceneId } : {}),
        recommendation: 'Keep character reference images and locked traits stable.',
      });
    }
  }

  // Script continuity
  if (film.script) {
    const scriptIssues = checkScriptContinuity(film.script, film.characters);
    for (const issue of scriptIssues) {
      shotFiltered.push({
        code: issue.code,
        severity: issue.severity,
        message: issue.message,
        ...(issue.sceneId ? { sceneId: issue.sceneId } : {}),
        recommendation: 'Revise the dialogue or character assignment.',
      });
    }
  }

  // Provider execution validity
  const execRecords = film.executionRecords ?? [];
  for (const record of execRecords) {
    if (record.status === 'failed') {
      shotFiltered.push({
        code: 'PROVIDER_EXECUTION_FAILED',
        severity: 'error',
        message: `Execution ${record.id} failed: ${record.error ?? 'unknown error'}.`,
        ...(record.sceneId ? { sceneId: record.sceneId } : {}),
        ...(record.shotId ? { shotId: record.shotId } : {}),
        recommendation: 'Retry the failed scene or choose a capable provider.',
      });
    }
  }

  // Asset completeness
  const generatedShots = new Set(
    Object.values(film.sceneStates).flatMap((state) => state.generations).filter((r) => r.status === 'generated' || r.status === 'pending').map((r) => r.shotId),
  );
  const missing = film.scenes.flatMap((scene) => scene.shots).filter((shot) => !generatedShots.has(shot.id));
  if (missing.length > 0) {
    shotFiltered.push({
      code: 'SHOTS_NOT_GENERATED',
      severity: 'warning',
      message: `${missing.length} shot(s) have no generated clip.`,
      recommendation: 'Run scene generation for the missing shots.',
    });
  }

  const hasError = shotFiltered.some((issue) => issue.severity === 'error');
  const hasWarning = shotFiltered.some((issue) => issue.severity === 'warning');
  const allGenerated = missing.length === 0 && film.scenes.length > 0;
  const needsReview = allGenerated && !hasError;

  let status: DirectorReviewStatus;
  if (hasError) status = 'FAILED';
  else if (needsReview && hasWarning) status = 'NEEDS_REVIEW';
  else if (hasWarning) status = 'WARNING';
  else status = 'PASS';

  // For ungenerated projects, PASS only if no errors and no scenes? keep strict: no scenes -> FAILED already from base
  if (film.scenes.length === 0) status = 'FAILED';

  const report: DirectorReviewReport = {
    id: `review-${Date.now()}`,
    status,
    ok: status === 'PASS' || status === 'WARNING' || status === 'NEEDS_REVIEW',
    issues: shotFiltered,
    recommendations: [...new Set(shotFiltered.map((issue) => issue.recommendation).filter(Boolean) as string[])],
    checkedAt: new Date().toISOString(),
    stage: film.stage,
  };

  if (!film.reviewReports) film.reviewReports = [];
  film.reviewReports.push(report);
  return report;
}

export function review(film: FilmProject, sceneId?: string, shotId?: string): DirectorReviewReport {
  return directorReview(film, sceneId, shotId);
}

export function reviewDirector(film: FilmProject, sceneId?: string, shotId?: string): DirectorReviewReport {
  return directorReview(film, sceneId, shotId);
}

export function reviewScene(film: FilmProject, sceneId: string): DirectorReviewReport {
  return directorReview(film, sceneId);
}

export function reviewShot(film: FilmProject, shotId: string): DirectorReviewReport {
  return directorReview(film, undefined, shotId);
}

export function runReview(film: FilmProject, sceneId?: string, shotId?: string): DirectorReviewReport {
  return directorReview(film, sceneId, shotId);
}

export function checkReview(film: FilmProject, sceneId?: string, shotId?: string): DirectorReviewReport {
  return directorReview(film, sceneId, shotId);
}

function recommendationFor(code: string): string {
  const map: Record<string, string> = {
    NO_STORY: 'Run the story stage first.',
    NO_SCRIPT: 'Run the script stage.',
    NO_SCENES: 'Run the storyboard stage.',
    NO_SHOTS: 'Build shots for each scene.',
    NO_CAMERA_MOTIVATION: 'Add a reason for every camera movement.',
    SHOT_TOO_SHORT: 'Increase the shot duration to at least 1 second.',
    DIALOGUE_TOO_LONG: 'Shorten the dialogue or lengthen the shot.',
    NO_CONTINUITY_REFERENCE: 'Add a continuity reference to the shot.',
    CHARACTER_NO_REFERENCE: 'Add a reference image for the character.',
    CHARACTER_NO_VOICE: 'Assign a voice profile.',
    UNKNOWN_CHARACTER: 'Remove unknown characters from the shot.',
    SHOTS_NOT_GENERATED: 'Generate the missing shots.',
    NO_AUDIO_PLAN: 'Build the audio plan.',
  };
  return map[code] ?? 'Review the issue and adjust the plan.';
}

export default { directorReview, DirectorReviewEngine };