/**
 * Quality check for a film project.
 *
 * Reports real problems in the document: missing stages, shots without
 * motivation, dialogue that does not fit, ungenerated scenes, continuity
 * breaks. It does not watch the final video; the host app must do that.
 */

import type { Character, FilmProject, QualityIssue, QualityReport, Scene } from './types.js';
import { consistencyIssues } from './characters.js';
import { checkScriptContinuity } from './script.js';
import { dialogueFits } from './storyboard.js';
import { timingIssues } from './audio.js';
import { checkMotionContinuity } from './animation.js';
import { round } from './random.js';

export function reviewFilm(film: FilmProject): QualityReport {
  const issues: QualityIssue[] = [];
  if (!film.story) {
    issues.push({ code: 'NO_STORY', severity: 'error', message: 'The project has no story yet.' });
  }
  if (!film.script) {
    issues.push({ code: 'NO_SCRIPT', severity: 'error', message: 'The project has no script yet.' });
  }
  if (film.scenes.length === 0) {
    issues.push({ code: 'NO_SCENES', severity: 'error', message: 'The project has no scenes yet.' });
    return finish(issues);
  }

  const characterCount = film.characters.length;
  const shots = film.scenes.flatMap((scene) => scene.shots);
  if (shots.length === 0) {
    issues.push({ code: 'NO_SHOTS', severity: 'error', message: 'The storyboard has no shots.' });
  }

  for (const scene of film.scenes) {
    if (scene.characterIds.length === 0 && characterCount > 0) {
      issues.push({
        code: 'SCENE_WITHOUT_CHARACTER',
        severity: 'warning',
        message: `${scene.title} has no character. A scene without a person may be an insert.`,
        sceneId: scene.id,
      });
    }
    const shotTotal = round(scene.shots.reduce((sum, shot) => sum + shot.durationSeconds, 0), 2);
    if (Math.abs(shotTotal - scene.durationSeconds) > 0.05) {
      issues.push({
        code: 'SCENE_DURATION_MISMATCH',
        severity: 'warning',
        message: `${scene.title}: shots total ${shotTotal}s but the scene is ${scene.durationSeconds}s.`,
        sceneId: scene.id,
      });
    }
    for (const shot of scene.shots) {
      if (!shot.camera.movementReason.trim()) {
        issues.push({
          code: 'NO_CAMERA_MOTIVATION',
          severity: 'error',
          message: `Shot ${shot.id} has a camera movement without a reason.`,
          sceneId: scene.id,
          shotId: shot.id,
        });
      }
      if (shot.durationSeconds < 1) {
        issues.push({
          code: 'SHOT_TOO_SHORT',
          severity: 'warning',
          message: `Shot ${shot.id} is ${shot.durationSeconds}s. Under 1s is hard to read.`,
          sceneId: scene.id,
          shotId: shot.id,
        });
      }
      if (!dialogueFits(shot.dialogue, shot.durationSeconds)) {
        issues.push({
          code: 'DIALOGUE_TOO_LONG',
          severity: 'warning',
          message: `Dialogue in ${shot.id} is longer than the shot.`,
          sceneId: scene.id,
          shotId: shot.id,
        });
      }
      if (!shot.continuityReference) {
        issues.push({
          code: 'NO_CONTINUITY_REFERENCE',
          severity: 'warning',
          message: `Shot ${shot.id} has no continuity reference.`,
          sceneId: scene.id,
          shotId: shot.id,
        });
      }
    }
  }

  for (const issue of consistencyIssues(film.characters, film.scenes)) {
    issues.push({
      code: issue.code,
      severity: issue.code === 'UNKNOWN_CHARACTER' ? 'error' : 'warning',
      message: issue.message,
      ...(issue.sceneId ? { sceneId: issue.sceneId } : {}),
    });
  }

  if (film.script) {
    for (const issue of checkScriptContinuity(film.script, film.characters)) {
      issues.push({
        code: issue.code,
        severity: issue.severity,
        message: issue.message,
        ...(issue.sceneId ? { sceneId: issue.sceneId } : {}),
      });
    }
  }

  for (const issue of checkMotionContinuity(shots)) {
    issues.push({ code: issue.code, severity: 'warning', message: issue.message, shotId: issue.shotId });
  }

  if (film.audio) {
    for (const issue of timingIssues(film.audio, film.scenes)) {
      issues.push({ code: issue.code, severity: 'warning', message: issue.message });
    }
  } else {
    issues.push({ code: 'NO_AUDIO_PLAN', severity: 'warning', message: 'The audio plan has not been built.' });
  }

  const generatedShots = new Set(
    Object.values(film.sceneStates)
      .flatMap((state) => state.generations)
      .filter((record) => record.status === 'generated' || record.status === 'pending')
      .map((record) => record.shotId),
  );
  const missingShots = shots.filter((shot) => !generatedShots.has(shot.id));
  if (missingShots.length > 0) {
    issues.push({
      code: 'SHOTS_NOT_GENERATED',
      severity: 'warning',
      message: `${missingShots.length} of ${shots.length} shots have no generated clip yet.`,
    });
  }

  if (shots.length > 0 && generatedShots.size === shots.length) {
    issues.push({
      code: 'MEDIA_NOT_REVIEWED',
      severity: 'info',
      message: 'Every shot has a clip. The app must still play the assembled cut before export.',
    });
  }

  return finish(issues);
}

function finish(issues: QualityIssue[]): QualityReport {
  const hasError = issues.some((issue) => issue.severity === 'error');
  return { ok: !hasError, issues, checkedAt: new Date().toISOString() };
}

/** Errors block finalisation; warnings only ask for review. */
export function blockingIssues(report: QualityReport): QualityIssue[] {
  return report.issues.filter((issue) => issue.severity === 'error');
}

export function qualitySummary(report: QualityReport): string {
  const errors = report.issues.filter((issue) => issue.severity === 'error').length;
  const warnings = report.issues.filter((issue) => issue.severity === 'warning').length;
  const infos = report.issues.filter((issue) => issue.severity === 'info').length;
  return `${errors} error(s), ${warnings} warning(s), ${infos} note(s).`;
}

export function sceneQuality(film: FilmProject, sceneId: string): QualityIssue[] {
  return reviewFilm(film).issues.filter((issue) => issue.sceneId === sceneId);
}

export function characterIssues(characters: Character[], scenes: Scene[]): QualityIssue[] {
  return consistencyIssues(characters, scenes).map((issue) => ({
    code: issue.code,
    severity: 'warning' as const,
    message: issue.message,
    ...(issue.sceneId ? { sceneId: issue.sceneId } : {}),
  }));
}
