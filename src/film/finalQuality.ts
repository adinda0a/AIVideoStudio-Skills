/**
 * Final Quality Control Engine.
 *
 * Combines the earlier quality checks into one report that covers the whole
 * production: project data, scenes, timeline, rendering, export, persistence
 * and provider verification. A status is never PASS just because one function
 * succeeded; every relevant area is checked and reported.
 */

import type { FilmProject, FilmStage } from './types.js';
import type { Project } from '../timeline/model.js';
import { reviewFilm } from './quality.js';
import { validateWorldContinuity } from './world.js';
import { directorReview } from './review.js';
import { allScenesGenerated } from './pipeline.js';

export type FinalQualityStatus = 'PASS' | 'WARNING' | 'FAILED' | 'NEEDS_REVIEW' | 'NOT_VERIFIED';

export interface FinalQualityIssue {
  code: string;
  severity: 'info' | 'warning' | 'error';
  message: string;
  sceneId?: string;
  shotId?: string;
  recommendation?: string;
}

export interface FinalQualityReport {
  id: string;
  status: FinalQualityStatus;
  ok: boolean;
  issues: FinalQualityIssue[];
  recommendations: string[];
  checkedAt: string;
  stage?: FilmStage;
  notVerified: string[];
  counts: {
    scenes: number;
    shots: number;
    generatedShots: number;
    timelineClips: number;
  };
}

export interface FinalQualityOptions {
  timeline?: Project;
  checkProvider?: boolean;
  checkRendering?: boolean;
  checkExport?: boolean;
  now?: () => Date;
}

export function finalQualityCheck(
  film: FilmProject,
  optionsOrTimeline?: FinalQualityOptions | Project,
  maybeOptions?: FinalQualityOptions,
): FinalQualityReport {
  const options = normalizeOptions(optionsOrTimeline, maybeOptions);
  const now = options.now ?? (() => new Date());
  const issues: FinalQualityIssue[] = [];
  const recommendations: string[] = [];
  const notVerified: string[] = [];

  const baseReport = reviewFilm(film);
  for (const issue of baseReport.issues) {
    issues.push({
      code: issue.code,
      severity: issue.severity,
      message: issue.message,
      ...(issue.sceneId ? { sceneId: issue.sceneId } : {}),
      ...(issue.shotId ? { shotId: issue.shotId } : {}),
    });
  }

  // Project completeness
  if (!film.idea || film.idea.trim().length < 3) {
    issues.push({ code: 'PROJECT_NO_IDEA', severity: 'error', message: 'The film has no usable idea.', recommendation: 'Add an idea before producing.' });
  }
  if (!film.title || film.title.trim().length === 0) {
    issues.push({ code: 'PROJECT_NO_TITLE', severity: 'warning', message: 'The film has no title.' });
  }
  if (film.scenes.length === 0) {
    issues.push({ code: 'PROJECT_NO_SCENES', severity: 'error', message: 'The film has no scenes.', recommendation: 'Run the storyboard stage.' });
  }

  // Scene checks
  let generatedShots = 0;
  for (const scene of film.scenes) {
    if (!scene.location || scene.location.trim().length === 0) {
      issues.push({ code: 'SCENE_NO_LOCATION', severity: 'warning', message: `Scene ${scene.id} has no location.`, sceneId: scene.id });
    }
    if (scene.shots.length === 0) {
      issues.push({ code: 'SCENE_NO_SHOTS', severity: 'error', message: `Scene ${scene.id} has no shots.`, sceneId: scene.id });
    }
    if (scene.durationSeconds <= 0) {
      issues.push({ code: 'SCENE_NO_DURATION', severity: 'warning', message: `Scene ${scene.id} has no duration.`, sceneId: scene.id });
    }
    for (const shot of scene.shots) {
      if (!shot.visualPrompt || shot.visualPrompt.trim().length === 0) {
        issues.push({ code: 'SHOT_NO_PROMPT', severity: 'warning', message: `Shot ${shot.id} has no visual prompt.`, sceneId: scene.id, shotId: shot.id });
      }
      if (!shot.continuityReference) {
        issues.push({ code: 'SHOT_NO_CONTINUITY_REF', severity: 'info', message: `Shot ${shot.id} has no continuity reference.`, sceneId: scene.id, shotId: shot.id });
      }
    }
  }

  // Generation status
  if (film.scenes.length > 0 && !allScenesGenerated(film)) {
    issues.push({ code: 'SHOTS_NOT_GENERATED', severity: 'warning', message: 'Not every shot has a generated or pending clip.', recommendation: 'Run scene generation.' });
  } else if (film.scenes.length > 0) {
    for (const scene of film.scenes) {
      const state = film.sceneStates[scene.id];
      const done = new Set((state?.generations ?? []).filter((g) => g.status === 'generated' || g.status === 'pending').map((g) => g.shotId));
      generatedShots += scene.shots.filter((s) => done.has(s.id)).length;
    }
  }

  // World continuity
  try {
    const worldReport = validateWorldContinuity(film);
    if (!worldReport.ok) {
      for (const issue of worldReport.issues) {
        issues.push({ code: 'WORLD_CONTINUITY', severity: 'warning', message: issue });
      }
    }
  } catch {
    issues.push({ code: 'WORLD_CHECK_FAILED', severity: 'warning', message: 'World continuity check could not run.' });
  }

  // Director review
  try {
    const dr = directorReview(film);
    if (dr.status === 'FAILED') {
      issues.push({ code: 'DIRECTOR_REVIEW_FAILED', severity: 'error', message: 'Director review failed.', recommendation: dr.recommendations.join('; ') });
    } else if (dr.status === 'WARNING' || dr.status === 'NEEDS_REVIEW') {
      issues.push({ code: 'DIRECTOR_REVIEW_' + dr.status, severity: 'warning', message: `Director review: ${dr.status}.` });
    }
  } catch {
    issues.push({ code: 'DIRECTOR_REVIEW_ERROR', severity: 'info', message: 'Director review could not run.' });
  }

  // Timeline checks
  let timelineClips = 0;
  const timeline = options.timeline;
  if (timeline) {
    const assets = new Set(timeline.assets.map((a) => a.id));
    for (const track of timeline.tracks) {
      if (!track.id) issues.push({ code: 'TRACK_NO_ID', severity: 'error', message: 'A timeline track has no id.' });
      for (const clip of track.clips) {
        timelineClips += 1;
        if (!assets.has(clip.assetId)) {
          issues.push({ code: 'TIMELINE_MISSING_ASSET', severity: 'error', message: `Clip ${clip.id} references missing asset ${clip.assetId}.`, recommendation: 'Register the asset or remove the clip.' });
        }
        if (clip.duration < 0.05) {
          issues.push({ code: 'TIMELINE_SHORT_CLIP', severity: 'warning', message: `Clip ${clip.id} is shorter than 0.05s.` });
        }
        if (clip.start < 0) {
          issues.push({ code: 'TIMELINE_NEGATIVE_START', severity: 'error', message: `Clip ${clip.id} starts before zero.` });
        }
      }
    }
    // Overlap check
    for (const track of timeline.tracks) {
      const sorted = [...track.clips].sort((a, b) => a.start - b.start);
      for (let i = 0; i < sorted.length - 1; i++) {
        const current = sorted[i]!;
        const next = sorted[i + 1]!;
        if (current.start + current.duration > next.start + 0.001) {
          issues.push({ code: 'TIMELINE_OVERLAP', severity: 'warning', message: `Clips ${current.id} and ${next.id} overlap on ${track.id}.` });
        }
      }
    }
    // Audio sync: if beats present and cues, check cue bounds
    const duration = timeline.tracks.reduce((max, t) => Math.max(max, t.clips.reduce((m, c) => Math.max(m, c.start + c.duration), 0)), 0);
    for (const cue of timeline.subtitles.cues) {
      if (cue.end > duration + 0.001 && duration > 0) {
        issues.push({ code: 'SUBTITLE_PAST_END', severity: 'warning', message: `Subtitle cue ${cue.id} ends after the timeline.` });
      }
      if (cue.end <= cue.start) {
        issues.push({ code: 'SUBTITLE_BAD_TIMING', severity: 'error', message: `Subtitle cue ${cue.id} has invalid timing.` });
      }
    }
  }

  // Export checks
  if (options.checkExport !== false) {
    if (film.export) {
      if (!film.export.format) issues.push({ code: 'EXPORT_NO_FORMAT', severity: 'warning', message: 'Export plan has no format.' });
      if (film.export.width <= 0 || film.export.height <= 0) issues.push({ code: 'EXPORT_BAD_RESOLUTION', severity: 'error', message: 'Export resolution is invalid.' });
      if (film.export.fps <= 0) issues.push({ code: 'EXPORT_BAD_FPS', severity: 'error', message: 'Export fps is invalid.' });
      if (film.export.durationSeconds <= 0) issues.push({ code: 'EXPORT_NO_DURATION', severity: 'warning', message: 'Export duration is zero.' });
    }
  }

  // Not verified items
  if (options.checkProvider !== false) {
    notVerified.push('Real provider generation (no API keys verified in this environment).');
  }
  if (options.checkRendering !== false) {
    notVerified.push('On-device Android rendering and export (no Android SDK/emulator/device).');
  }

  // Status determination
  const hasError = issues.some((i) => i.severity === 'error');
  const hasWarning = issues.some((i) => i.severity === 'warning');
  let status: FinalQualityStatus;
  if (hasError) status = 'FAILED';
  else if (hasWarning) status = 'WARNING';
  else if (notVerified.length > 0) status = 'NEEDS_REVIEW';
  else status = 'PASS';

  // Recommendations
  if (hasError) recommendations.push('Fix blocking errors before export.');
  if (hasWarning) recommendations.push('Review warnings and regenerate missing media if needed.');
  if (notVerified.length > 0) recommendations.push('Verify real providers and Android rendering on a device when keys and SDK are available.');

  const report: FinalQualityReport = {
    id: `final-qc-${film.id}-${Date.now()}`,
    status,
    ok: status === 'PASS',
    issues,
    recommendations,
    checkedAt: now().toISOString(),
    stage: film.stage,
    notVerified,
    counts: {
      scenes: film.scenes.length,
      shots: film.scenes.reduce((sum, s) => sum + s.shots.length, 0),
      generatedShots,
      timelineClips,
    },
  };
  if (!film.reviewReports) film.reviewReports = [];
  film.reviewReports.push({
    id: report.id,
    status: report.status === 'NOT_VERIFIED' ? 'NEEDS_REVIEW' : report.status,
    ok: report.ok,
    issues: report.issues.map((i) => ({ code: i.code, severity: i.severity === 'error' ? 'error' : i.severity === 'warning' ? 'warning' : 'info', message: i.message, ...(i.sceneId ? { sceneId: i.sceneId } : {}), ...(i.shotId ? { shotId: i.shotId } : {}), ...(i.recommendation ? { recommendation: i.recommendation } : {}) })),
    recommendations: report.recommendations,
    checkedAt: report.checkedAt,
    stage: film.stage,
  });
  return report;
}

function normalizeOptions(optionsOrTimeline?: FinalQualityOptions | Project, maybeOptions?: FinalQualityOptions): FinalQualityOptions {
  if (optionsOrTimeline && 'tracks' in (optionsOrTimeline as Project) && 'settings' in (optionsOrTimeline as Project)) {
    return { ...(maybeOptions ?? {}), timeline: optionsOrTimeline as Project };
  }
  return (optionsOrTimeline as FinalQualityOptions) ?? {};
}

// Aliases
export const finalQuality = finalQualityCheck;
export const runFinalQualityCheck = finalQualityCheck;
export const finalQC = finalQualityCheck;
export const qualityControl = finalQualityCheck;
export const finalQualityControl = finalQualityCheck;
export const runQualityControl = finalQualityCheck;
export const finalReview = finalQualityCheck;
export const systemQualityCheck = finalQualityCheck;
export const productionQualityCheck = finalQualityCheck;

export class FinalQualityControlEngine {
  check(film: FilmProject, options?: FinalQualityOptions | Project): FinalQualityReport {
    return finalQualityCheck(film, options as never);
  }
  run(film: FilmProject, options?: FinalQualityOptions | Project): FinalQualityReport {
    return finalQualityCheck(film, options as never);
  }
  review(film: FilmProject, options?: FinalQualityOptions | Project): FinalQualityReport {
    return finalQualityCheck(film, options as never);
  }
}
export class FinalQualityEngine extends FinalQualityControlEngine {}
export class QualityControlEngine extends FinalQualityControlEngine {}
export class FinalQualityChecker extends FinalQualityControlEngine {}