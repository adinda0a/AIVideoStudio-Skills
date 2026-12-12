/**
 * Subtitle operations on the project model.
 */

import { SkillError } from '../core/errors.js';
import {
  DEFAULT_SUBTITLE_STYLE,
  nextId,
  type Project,
  type SubtitleCue,
  type SubtitleStyle,
} from '../timeline/model.js';
import { round } from '../timeline/math.js';

export function addCue(
  project: Project,
  cue: { start: number; end: number; text: string; language?: string; style?: Partial<SubtitleStyle> },
): SubtitleCue {
  if (cue.start < 0 || cue.end <= cue.start) {
    throw new SkillError('INVALID_PARAMETERS', 'Cue end must be after its start.', {
      start: cue.start,
      end: cue.end,
    });
  }
  const created: SubtitleCue = {
    id: nextId('cue'),
    start: round(cue.start),
    end: round(cue.end),
    text: cue.text.trim(),
    language: cue.language ?? project.subtitles.language,
    style: { ...DEFAULT_SUBTITLE_STYLE, ...cue.style },
  };
  if (created.text.length === 0) {
    throw new SkillError('INVALID_PARAMETERS', 'Cue text is empty.', {});
  }
  project.subtitles.cues.push(created);
  sortCues(project);
  return created;
}

export function replaceCues(project: Project, cues: SubtitleCue[]): { count: number } {
  if (cues.length === 0) {
    throw new SkillError('INVALID_PARAMETERS', 'No cues to add.', {});
  }
  project.subtitles.cues = cues.map((cue) => ({ ...cue, style: { ...DEFAULT_SUBTITLE_STYLE, ...cue.style } }));
  sortCues(project);
  return { count: project.subtitles.cues.length };
}

export function updateCue(
  project: Project,
  cueId: string,
  changes: { start?: number; end?: number; text?: string; style?: Partial<SubtitleStyle> },
): SubtitleCue {
  const cue = project.subtitles.cues.find((candidate) => candidate.id === cueId);
  if (!cue) throw new SkillError('INVALID_PARAMETERS', `Subtitle cue "${cueId}" does not exist.`, { cueId });
  if (changes.text !== undefined) {
    if (changes.text.trim().length === 0) {
      throw new SkillError('INVALID_PARAMETERS', 'Cue text cannot become empty.', { cueId });
    }
    cue.text = changes.text.trim();
  }
  if (changes.start !== undefined) cue.start = round(changes.start);
  if (changes.end !== undefined) cue.end = round(changes.end);
  if (cue.end <= cue.start) {
    throw new SkillError('INVALID_PARAMETERS', 'Cue end must be after its start.', {
      start: cue.start,
      end: cue.end,
    });
  }
  if (changes.style) cue.style = { ...cue.style, ...changes.style };
  sortCues(project);
  return cue;
}

export function deleteCue(project: Project, cueId: string): { removed: boolean } {
  const before = project.subtitles.cues.length;
  project.subtitles.cues = project.subtitles.cues.filter((cue) => cue.id !== cueId);
  return { removed: project.subtitles.cues.length !== before };
}

export function shiftCues(project: Project, offsetSeconds: number): { shifted: number; offset: number } {
  const offset = round(offsetSeconds);
  for (const cue of project.subtitles.cues) {
    cue.start = round(Math.max(0, cue.start + offset));
    cue.end = round(Math.max(cue.start + 0.1, cue.end + offset));
  }
  return { shifted: project.subtitles.cues.length, offset };
}

export function setCueAnimation(
  project: Project,
  cueIds: string[] | undefined,
  animation: NonNullable<SubtitleStyle['animation']>,
): { updated: number } {
  const targets =
    cueIds && cueIds.length > 0
      ? project.subtitles.cues.filter((cue) => cueIds.includes(cue.id))
      : project.subtitles.cues;
  if (targets.length === 0) {
    throw new SkillError('INVALID_PARAMETERS', 'There are no subtitle cues to animate.', {});
  }
  for (const cue of targets) cue.style = { ...cue.style, animation };
  return { updated: targets.length };
}

export function setSubtitleStyle(project: Project, style: Partial<SubtitleStyle>): { updated: number } {
  for (const cue of project.subtitles.cues) cue.style = { ...cue.style, ...style };
  return { updated: project.subtitles.cues.length };
}

export function translateCues(
  project: Project,
  translations: Map<string, string>,
  language: string,
): { translated: number } {
  let translated = 0;
  for (const cue of project.subtitles.cues) {
    const text = translations.get(cue.id);
    if (text !== undefined && text.trim().length > 0) {
      cue.text = text.trim();
      cue.language = language;
      translated += 1;
    }
  }
  project.subtitles.language = language;
  return { translated };
}

/** Clamp cues so they never run past the project duration and never overlap. */
export function normalizeCues(project: Project, duration: number): { fixed: number } {
  let fixed = 0;
  const cues = project.subtitles.cues.sort((a, b) => a.start - b.start);
  for (const [index, cue] of cues.entries()) {
    if (cue.end > duration) {
      cue.end = round(duration);
      fixed += 1;
    }
    const next = cues[index + 1];
    if (next && cue.end > next.start) {
      cue.end = round(Math.max(cue.start + 0.1, next.start - 0.01));
      fixed += 1;
    }
  }
  return { fixed };
}

export interface SubtitleValidationResult {
  valid: boolean;
  issues: string[];
  cueCount: number;
}

export function validateSubtitles(project: Project, duration?: number): SubtitleValidationResult {
  const issues: string[] = [];
  const cues = project.subtitles.cues;
  for (const cue of cues) {
    if (cue.end <= cue.start) issues.push(`Cue ${cue.id} has end <= start.`);
    if (cue.text.trim().length === 0) issues.push(`Cue ${cue.id} is empty.`);
    if (cue.start < 0) issues.push(`Cue ${cue.id} starts before zero.`);
  }
  const sorted = [...cues].sort((a, b) => a.start - b.start);
  for (let i = 0; i < sorted.length - 1; i++) {
    if (sorted[i]!.end > sorted[i + 1]!.start) {
      issues.push(`Cues ${sorted[i]!.id} and ${sorted[i + 1]!.id} overlap.`);
    }
  }
  if (duration !== undefined) {
    for (const cue of cues) {
      if (cue.end > duration + 0.001) issues.push(`Cue ${cue.id} ends after the duration.`);
    }
  }
  return { valid: issues.length === 0, issues, cueCount: cues.length };
}

export function validateSubtitle(project: Project, duration?: number): SubtitleValidationResult {
  return validateSubtitles(project, duration);
}

export function subtitleValidation(project: Project, duration?: number): SubtitleValidationResult {
  return validateSubtitles(project, duration);
}

export function checkSubtitles(project: Project, duration?: number): SubtitleValidationResult {
  return validateSubtitles(project, duration);
}

function sortCues(project: Project): void {
  project.subtitles.cues.sort((a, b) => a.start - b.start);
}
