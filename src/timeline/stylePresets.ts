/**
 * Editing style presets. Each preset is a concrete change to the timeline:
 * colour values, transitions and framing. Presets never invent footage.
 */

import type { Clip, Project } from './model.js';
import { allClips } from './model.js';
import { round } from './math.js';
import { addEffect, closeGaps, setAspectPreset, setColor, setTransition } from './ops.js';

export interface PresetResult {
  preset: string;
  affected: string[];
  projectWidth: number;
  projectHeight: number;
  notes: string[];
}

const CINEMATIC_GRADE = {
  contrast: 0.18,
  saturation: -0.12,
  temperature: 0.06,
  brightness: -0.03,
  gamma: 0.96,
};

export function applyCinematicPreset(
  project: Project,
  options: { intensity?: number; letterbox?: boolean } = {},
): PresetResult {
  const intensity = options.intensity ?? 0.8;
  const notes: string[] = [];
  const affected: string[] = [];
  const clips = allClips(project);
  if (clips.length === 0) notes.push('The timeline is empty, so only project settings changed.');

  for (const clip of clips) {
    setColor(project, clip.id, scaleGrade(CINEMATIC_GRADE, intensity));
    addEffect(project, clip.id, 'vignette', { strength: round(0.25 * intensity, 3) });
    addEffect(project, clip.id, 'film-grain', { amount: round(0.12 * intensity, 3) });
    addTransition(project, clip, 'in', 'crossfade', 0.6 * intensity);
    addTransition(project, clip, 'out', 'crossfade', 0.6 * intensity);
    affected.push(clip.id);
  }

  if (options.letterbox) {
    for (const clip of clips) {
      addEffect(project, clip.id, 'letterbox', { ratio: '2.39:1', color: '#000000' });
    }
    notes.push('Added a 2.39:1 letterbox overlay.');
  }

  project.settings.fps = 24;
  project.appliedPresets.push('cinematic');
  notes.push('Set the project to 24 fps and a teal-orange style grade.');
  return {
    preset: 'cinematic',
    affected,
    projectWidth: project.settings.width,
    projectHeight: project.settings.height,
    notes,
  };
}

export function applySocialPreset(
  project: Project,
  platform: 'tiktok' | 'reels' | 'shorts' | 'square',
): PresetResult {
  const config = {
    tiktok: { aspect: '9:16' as const, maxDuration: 180, fontSize: 46 },
    reels: { aspect: '9:16' as const, maxDuration: 90, fontSize: 44 },
    shorts: { aspect: '9:16' as const, maxDuration: 60, fontSize: 44 },
    square: { aspect: '1:1' as const, maxDuration: 60, fontSize: 40 },
  }[platform];

  setAspectPreset(project, config.aspect);
  const affected: string[] = [];
  for (const clip of allClips(project)) {
    addEffect(project, clip.id, 'safe-area', { platform, bottom: 0.18, top: 0.08 });
    affected.push(clip.id);
  }
  // Keep captions readable inside the vertical safe area.
  for (const cue of project.subtitles.cues) {
    cue.style = {
      ...cue.style,
      fontSize: config.fontSize,
      position: 'center',
      animation: cue.style.animation ?? { type: 'pop', duration: 0.25 },
    };
  }
  project.settings.width = project.settings.width;
  project.appliedPresets.push(platform);
  return {
    preset: platform,
    affected,
    projectWidth: project.settings.width,
    projectHeight: project.settings.height,
    notes: [
      `Set the frame to ${config.aspect}.`,
      `Recommended maximum length: ${config.maxDuration}s.`,
      'Added platform safe-area guides and caption sizing.',
    ],
  };
}

/** Trim every clip so the whole timeline fits inside `maxDuration`. */
export function fitToDuration(project: Project, maxDuration: number): { before: number; after: number; clips: number } {
  const total = allClips(project).reduce((max, clip) => Math.max(max, clip.start + clip.duration), 0);
  const before = round(total);
  if (total <= maxDuration) {
    return { before, after: before, clips: 0 };
  }
  const factor = maxDuration / total;
  let touched = 0;
  for (const track of project.tracks) {
    for (const clip of track.clips) {
      clip.start = round(clip.start * factor);
      clip.duration = round(clip.duration * factor);
      touched += 1;
    }
  }
  closeGaps(project);
  return { before, after: round(maxDuration), clips: touched };
}

function scaleGrade(grade: Record<string, number>, intensity: number): Record<string, number> {
  return Object.fromEntries(
    Object.entries(grade).map(([key, value]) => [key, round(value * intensity, 3)]),
  );
}

function addTransition(project: Project, clip: Clip, edge: 'in' | 'out', type: string, duration: number): void {
  const safeDuration = round(Math.min(duration, Math.max(0.1, clip.duration / 3)));
  try {
    setTransition(project, clip.id, edge, { type, duration: safeDuration, easing: 'ease-in-out' });
  } catch {
    // A very short clip cannot hold a transition; the grade is enough.
  }
}
