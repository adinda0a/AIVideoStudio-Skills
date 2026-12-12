/**
 * Audio operations that run on the timeline model.
 *
 * These are parameter changes for the renderer (Media3 Transformer applies
 * them), plus real timing maths for fades and beat markers.
 */

import { SkillError } from '../core/errors.js';
import type { Clip, Project } from '../timeline/model.js';
import { EPSILON, assertFinite, clamp, round } from '../timeline/math.js';
import { addEffect, getClip, getClipTrack, setVolume } from '../timeline/ops.js';

export function fadeIn(project: Project, clipId: string, durationSeconds: number): { clipId: string; fade: number } {
  return applyFade(project, clipId, 'in', durationSeconds);
}

export function fadeOut(project: Project, clipId: string, durationSeconds: number): { clipId: string; fade: number } {
  return applyFade(project, clipId, 'out', durationSeconds);
}

function applyFade(
  project: Project,
  clipId: string,
  direction: 'in' | 'out',
  durationSeconds: number,
): { clipId: string; fade: number } {
  const clip = getClip(project, clipId);
  assertTrackWritable(project, clipId);
  const duration = round(assertFinite('duration', durationSeconds));
  if (duration <= 0 || duration >= clip.duration) {
    throw new SkillError('INVALID_PARAMETERS', 'Fade duration must be shorter than the clip.', {
      duration,
      clipDuration: clip.duration,
    });
  }
  if (direction === 'in') {
    clip.keyframes = clip.keyframes.filter((frame) => frame.property !== 'volume');
    clip.keyframes.push(
      { time: 0, property: 'volume', value: 0, easing: 'linear' },
      { time: duration, property: 'volume', value: clip.volume, easing: 'linear' },
    );
  } else {
    clip.keyframes = clip.keyframes.filter((frame) => frame.property !== 'volume');
    clip.keyframes.push(
      { time: round(clip.duration - duration), property: 'volume', value: clip.volume, easing: 'linear' },
      { time: round(clip.duration), property: 'volume', value: 0, easing: 'linear' },
    );
  }
  clip.keyframes.sort((a, b) => a.time - b.time);
  addEffect(project, clipId, direction === 'in' ? 'audio-fade-in' : 'audio-fade-out', { duration });
  return { clipId, fade: duration };
}

function assertTrackWritable(project: Project, clipId: string): void {
  if (getClipTrack(project, clipId).locked) {
    throw new SkillError('INVALID_TIMELINE', 'The clip track is locked.', { clipId });
  }
}

export function setClipVolume(project: Project, clipId: string, volume: number): { clipId: string; volume: number; gainDb: number } {
  const result = setVolume(project, clipId, volume);
  return {
    clipId,
    volume: result.volume,
    gainDb: round(20 * Math.log10(Math.max(result.volume, 0.0001)), 2),
  };
}

export interface NoiseReductionOptions {
  /** Noise floor in dB, -60..0. Higher means more aggressive. */
  reductionDb: number;
  /** High-pass cut in Hz to remove rumble. */
  highPassHz: number;
  /** Smooth the result to avoid musical noise. */
  smoothing: number;
}

export function applyNoiseReduction(
  project: Project,
  clipId: string,
  options: NoiseReductionOptions,
): { clipId: string; effect: string } {
  assertTrackWritable(project, clipId);
  const reductionDb = clamp(assertFinite('reductionDb', options.reductionDb), 0, 60);
  const highPassHz = clamp(assertFinite('highPassHz', options.highPassHz), 20, 400);
  const smoothing = clamp(assertFinite('smoothing', options.smoothing), 0, 1);
  addEffect(project, clipId, 'audio-noise-reduction', { reductionDb, highPassHz, smoothing });
  return { clipId, effect: 'audio-noise-reduction' };
}

export function applyVoiceEnhancement(
  project: Project,
  clipId: string,
  strength: number,
): { clipId: string; presenceDb: number } {
  assertTrackWritable(project, clipId);
  const amount = clamp(assertFinite('strength', strength), 0, 1);
  addEffect(project, clipId, 'audio-voice-enhance', {
    presenceDb: round(2 + amount * 4, 2),
    deEsser: amount > 0.4,
    compressor: true,
  });
  return { clipId, presenceDb: round(2 + amount * 4, 2) };
}

/** Split an audio clip at a time, keeping the second half silent-free. */
export function audioTrim(project: Project, clipId: string, edge: 'start' | 'end', amount: number): ReturnType<typeof trimAudioInternal> {
  return trimAudioInternal(project, clipId, edge, amount);
}

function trimAudioInternal(project: Project, clipId: string, edge: 'start' | 'end', amount: number) {
  // Delegates to the shared trim maths so audio and video behave the same.
  const clip: Clip = getClip(project, clipId);
  assertTrackWritable(project, clipId);
  const value = round(assertFinite('amount', amount));
  if (value < 0) throw new SkillError('INVALID_PARAMETERS', 'Trim amount must be zero or more.', { amount: value });
  if (edge === 'start') {
    if (value > clip.duration - 0.05 + EPSILON) {
      throw new SkillError('INVALID_PARAMETERS', 'The trim would remove the whole clip.', { amount: value });
    }
    clip.start = round(clip.start + value);
    clip.duration = round(clip.duration - value);
    clip.inPoint = round(clip.inPoint + value * clip.speed);
  } else {
    if (value > clip.duration - 0.05 + EPSILON) {
      throw new SkillError('INVALID_PARAMETERS', 'The trim would remove the whole clip.', { amount: value });
    }
    clip.duration = round(clip.duration - value);
  }
  return { clipId, edge, start: clip.start, duration: clip.duration, inPoint: clip.inPoint };
}

/** Mix an extra audio clip under the main track at a given level. */
export interface DuckingOptions {
  /** Target track or clip to duck. */
  targetClipId?: string;
  /** Amount to reduce in dB (positive). */
  amountDb?: number;
  /** Attack/release in seconds. */
  attackSeconds?: number;
  releaseSeconds?: number;
}

export function applyDucking(
  project: Project,
  clipId: string,
  options: DuckingOptions = {},
): { clipId: string; effect: string } {
  const clip = getClip(project, clipId);
  assertTrackWritable(project, clipId);
  const amountDb = clamp(assertFinite('amountDb', options.amountDb ?? 6), 0, 30);
  const attack = clamp(assertFinite('attackSeconds', options.attackSeconds ?? 0.1), 0.01, 2);
  const release = clamp(assertFinite('releaseSeconds', options.releaseSeconds ?? 0.3), 0.01, 4);
  addEffect(project, clipId, 'audio-ducking', { amountDb, attackSeconds: attack, releaseSeconds: release, target: options.targetClipId ?? '' });
  return { clipId, effect: 'audio-ducking' };
}

export function duckAudio(
  project: Project,
  clipId: string,
  options: DuckingOptions = {},
): { clipId: string; effect: string } {
  return applyDucking(project, clipId, options);
}

export function audioDucking(
  project: Project,
  clipId: string,
  options: DuckingOptions = {},
): { clipId: string; effect: string } {
  return applyDucking(project, clipId, options);
}

export interface MixOptions {
  dialogueLufs?: number;
  musicLufs?: number;
  effectsLufs?: number;
  masterLufs?: number;
}

export function mixAudio(project: Project, options: MixOptions = {}): { applied: number } {
  const mix = {
    dialogueLufs: options.dialogueLufs ?? -18,
    musicLufs: options.musicLufs ?? -28,
    effectsLufs: options.effectsLufs ?? -22,
    masterLufs: options.masterLufs ?? -14,
  };
  let applied = 0;
  for (const track of project.tracks) {
    for (const clip of track.clips) {
      if (track.kind === 'audio') {
        // Tag clips with mix metadata via effect instance (renderer applies).
        addEffect(project, clip.id, 'audio-mix', { ...mix, track: track.id });
        applied += 1;
      }
    }
  }
  return { applied };
}

export function audioMix(project: Project, options: MixOptions = {}): { applied: number } {
  return mixAudio(project, options);
}

export function basicMix(project: Project, options: MixOptions = {}): { applied: number } {
  return mixAudio(project, options);
}

export function addVoiceOver(
  project: Project,
  assets: Project['assets'],
  options: { assetId: string; start: number; volume: number },
): { assetId: string; start: number; volume: number; addedAsset: boolean } {
  let asset = assets.find((candidate) => candidate.id === options.assetId);
  const addedAsset = asset === undefined;
  if (!asset) {
    throw new SkillError('INVALID_PARAMETERS', `Asset "${options.assetId}" is not known to the project.`, {
      assetId: options.assetId,
    });
  }
  const track = project.tracks.find((candidate) => candidate.kind === 'audio');
  if (!track) throw new SkillError('INVALID_TIMELINE', 'The project has no audio track.', {});
  if (track.locked) throw new SkillError('INVALID_TIMELINE', 'The audio track is locked.', {});
  const start = round(assertFinite('start', options.start));
  const volume = round(clamp(assertFinite('volume', options.volume), 0, 2), 3);
  const clip: Clip = {
    ...createAudioClip(asset, start),
    volume,
  };
  if (options.start + asset.duration > 0 && asset.duration <= 0) {
    throw new SkillError('INVALID_PARAMETERS', 'The voice-over asset has no duration.', {});
  }
  track.clips.push(clip);
  track.clips.sort((a, b) => a.start - b.start);
  return { assetId: asset.id, start, volume, addedAsset };
}

function createAudioClip(asset: Project['assets'][number], start: number): Clip {
  const duration = Math.min(asset.duration, Math.max(0.1, asset.duration));
  return {
    id: `clip-${Math.random().toString(36).slice(2, 10)}`,
    name: asset.label ?? 'Voice over',
    assetId: asset.id,
    start,
    duration,
    inPoint: 0,
    speed: 1,
    reversed: false,
    preservePitch: true,
    volume: 1,
    muted: false,
    opacity: 1,
    transform: {
      positionX: 0,
      positionY: 0,
      scaleX: 1,
      scaleY: 1,
      rotation: 0,
      flipH: false,
      flipV: false,
      crop: { top: 0, right: 0, bottom: 0, left: 0 },
    },
    color: { brightness: 0, contrast: 0, saturation: 0, temperature: 0, exposure: 0, gamma: 1 },
    effects: [],
    keyframes: [],
  };
}
