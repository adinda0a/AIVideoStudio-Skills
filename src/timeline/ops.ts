/**
 * Real timeline operations.
 *
 * Every function mutates the project draft it receives and returns facts about
 * what changed. These facts feed the verifier, so a skill cannot claim success
 * without a matching change in the timeline.
 */

import { SkillError } from '../core/errors.js';
import {
  allClips,
  createClip,
  findAsset,
  findClip,
  nextId,
  type Clip,
  type CropRect,
  type ColorAdjustments,
  type EasingKind,
  type EffectInstance,
  type Keyframe,
  type MaskSpec,
  type Project,
  type Track,
  type TransitionSpec,
} from './model.js';
import { EPSILON, assertFinite, clamp, deleteOptional, round } from './math.js';

export const MIN_CLIP_DURATION = 0.05;

export function getTrack(project: Project, trackId: string): Track {
  const track = project.tracks.find((candidate) => candidate.id === trackId);
  if (!track) {
    throw new SkillError('TRACK_NOT_FOUND', `Track "${trackId}" does not exist.`, { trackId });
  }
  return track;
}

export function getClip(project: Project, clipId: string): Clip {
  const found = findClip(project, clipId);
  if (!found) {
    throw new SkillError('CLIP_NOT_FOUND', `Clip "${clipId}" does not exist.`, { clipId });
  }
  return found.clip;
}

export function getClipTrack(project: Project, clipId: string): Track {
  const found = findClip(project, clipId);
  if (!found) {
    throw new SkillError('CLIP_NOT_FOUND', `Clip "${clipId}" does not exist.`, { clipId });
  }
  return found.track;
}

function assertTrackWritable(track: Track): void {
  if (track.locked) {
    throw new SkillError('INVALID_TIMELINE', `Track "${track.name}" is locked.`, { trackId: track.id });
  }
}

export interface AddClipOptions {
  assetId: string;
  trackId?: string;
  start?: number;
  duration?: number;
  inPoint?: number;
  name?: string;
}

export function addAsset(project: Project, asset: Project['assets'][number]): void {
  if (project.assets.some((candidate) => candidate.id === asset.id)) {
    throw new SkillError('INVALID_PROJECT', `Asset "${asset.id}" already exists.`, { assetId: asset.id });
  }
  project.assets.push(asset);
}

export function addClip(project: Project, options: AddClipOptions): Clip {
  const asset = findAsset(project, options.assetId);
  if (!asset) {
    throw new SkillError('INVALID_PARAMETERS', `Asset "${options.assetId}" is not in the project.`, {
      assetId: options.assetId,
    });
  }
  const defaultTrackKind = asset.kind === 'audio' ? 'audio' : 'video';
  const track =
    options.trackId !== undefined
      ? getTrack(project, options.trackId)
      : (project.tracks.find((candidate) => candidate.kind === defaultTrackKind) ?? project.tracks[0]);
  if (!track) {
    throw new SkillError('INVALID_TIMELINE', 'The project has no track.', {});
  }
  assertTrackWritable(track);

  const inPoint = round(options.inPoint ?? 0);
  const available = Math.max(0, asset.duration - inPoint);
  const duration = round(options.duration !== undefined ? options.duration : available);
  if (duration < MIN_CLIP_DURATION) {
    throw new SkillError('INVALID_PARAMETERS', `Clip duration must be at least ${MIN_CLIP_DURATION}s.`, {
      duration,
    });
  }
  if (duration > available + EPSILON) {
    throw new SkillError(
      'INVALID_PARAMETERS',
      `Clip is longer than the remaining media (${round(available)}s left).`,
      { duration, available },
    );
  }
  const start = round(options.start ?? track.clips.reduce((m, c) => Math.max(m, c.start + c.duration), 0));
  if (start < 0) {
    throw new SkillError('INVALID_PARAMETERS', 'Clip start must be zero or more.', { start });
  }
  const clip = createClip(asset.id, start, duration, options.name ?? asset.label ?? 'Clip');
  clip.inPoint = inPoint;
  track.clips.push(clip);
  sortClips(track);
  return clip;
}

export function removeClip(project: Project, clipId: string): { trackId: string; name: string } {
  const track = getClipTrack(project, clipId);
  assertTrackWritable(track);
  const index = track.clips.findIndex((clip) => clip.id === clipId);
  const clip = track.clips[index]!;
  track.clips.splice(index, 1);
  return { trackId: track.id, name: clip.name };
}

export function duplicateClip(project: Project, clipId: string, offset = 0): Clip {
  const track = getClipTrack(project, clipId);
  assertTrackWritable(track);
  const source = getClip(project, clipId);
  const copy: Clip = structuredClone(source);
  copy.id = nextId('clip');
  copy.name = `${source.name} copy`;
  copy.start = round(source.start + source.duration + offset);
  track.clips.push(copy);
  sortClips(track);
  return copy;
}

export type TrimEdge = 'start' | 'end';

export interface TrimResult {
  clipId: string;
  edge: TrimEdge;
  trimmed: number;
  start: number;
  duration: number;
  inPoint: number;
}

/**
 * Trim a clip from one edge.
 * `mode: "delta"` moves the edge inward by `amount` seconds.
 * `mode: "set"` sets the edge to the absolute timeline time `amount`.
 */
export function trimClip(
  project: Project,
  clipId: string,
  edge: TrimEdge,
  amount: number,
  mode: 'delta' | 'set' = 'delta',
): TrimResult {
  const clip = getClip(project, clipId);
  assertTrackWritable(getClipTrack(project, clipId));
  const value = assertFinite('amount', amount);
  const clipEnd = clip.start + clip.duration;

  let remove: number;
  if (mode === 'set') {
    remove = edge === 'start' ? value - clip.start : clipEnd - value;
  } else {
    remove = value;
  }
  if (remove < 0) {
    throw new SkillError(
      'INVALID_PARAMETERS',
      edge === 'start'
        ? 'A negative trim would extend the clip before its start.'
        : 'A negative trim would extend the clip past its end.',
      { edge, remove },
    );
  }
  if (remove > clip.duration - MIN_CLIP_DURATION + EPSILON) {
    throw new SkillError('INVALID_PARAMETERS', 'The trim is too large; a clip must stay at least 0.05s.', {
      edge,
      remove,
      duration: clip.duration,
    });
  }

  if (edge === 'start') {
    clip.start = round(clip.start + remove);
    clip.duration = round(clip.duration - remove);
    clip.inPoint = round(clip.inPoint + remove * clip.speed);
    shiftKeyframes(clip, -remove);
  } else {
    clip.duration = round(clip.duration - remove);
  }

  return {
    clipId: clip.id,
    edge,
    trimmed: round(remove),
    start: clip.start,
    duration: clip.duration,
    inPoint: clip.inPoint,
  };
}

export interface SplitResult {
  leftId: string;
  rightId: string;
  at: number;
  leftDuration: number;
  rightDuration: number;
}

/** Split a clip at an absolute timeline time. */
export function splitClip(project: Project, clipId: string, at: number): SplitResult {
  const clip = getClip(project, clipId);
  const track = getClipTrack(project, clipId);
  assertTrackWritable(track);
  const time = assertFinite('at', at);
  if (time <= clip.start + MIN_CLIP_DURATION || time >= clip.start + clip.duration - MIN_CLIP_DURATION) {
    throw new SkillError(
      'INVALID_PARAMETERS',
      'The split point must be inside the clip and away from its edges.',
      { clipStart: clip.start, clipEnd: clip.start + clip.duration, at: time },
    );
  }
  const leftDuration = round(time - clip.start);
  const rightDuration = round(clip.duration - leftDuration);
  const right: Clip = structuredClone(clip);
  right.id = nextId('clip');
  right.name = `${clip.name} (2)`;
  right.start = round(time);
  right.duration = rightDuration;
  right.inPoint = round(clip.inPoint + leftDuration * clip.speed);
  deleteOptional(right, 'transitionIn');
  right.transitionIn = clip.transitionOut ? structuredClone(clip.transitionOut) : undefined;
  // Keep keyframes on the side of the split where they belong.
  right.keyframes = clip.keyframes
    .filter((frame) => frame.time >= leftDuration)
    .map((frame) => ({ ...frame, time: round(frame.time - leftDuration) }));
  clip.keyframes = clip.keyframes.filter((frame) => frame.time < leftDuration);
  clip.duration = leftDuration;

  track.clips.push(right);
  sortClips(track);
  return { leftId: clip.id, rightId: right.id, at: round(time), leftDuration, rightDuration };
}

export interface MergeResult {
  clipId: string;
  mergedIds: string[];
  duration: number;
}

/** Merge two adjacent clips that share the same asset and speed. */
export function mergeClips(project: Project, firstId: string, secondId: string): MergeResult {
  const first = getClip(project, firstId);
  const second = getClip(project, secondId);
  const track = getClipTrack(project, firstId);
  if (track.id !== getClipTrack(project, secondId).id) {
    throw new SkillError('INVALID_TIMELINE', 'Clips must be on the same track to merge.', { firstId, secondId });
  }
  assertTrackWritable(track);
  if (first.assetId !== second.assetId || first.speed !== second.speed) {
    throw new SkillError('INVALID_TIMELINE', 'Clips must use the same asset and speed to merge.', {
      firstAsset: first.assetId,
      secondAsset: second.assetId,
      firstSpeed: first.speed,
      secondSpeed: second.speed,
    });
  }
  const gap = second.start - (first.start + first.duration);
  if (Math.abs(gap) > EPSILON) {
    throw new SkillError('INVALID_TIMELINE', 'Clips must touch before they can merge.', { gap: round(gap) });
  }
  const asset = findAsset(project, first.assetId);
  if (asset) {
    const total = first.duration + second.duration;
    const needed = first.inPoint + total * first.speed;
    if (needed > asset.duration + EPSILON) {
      throw new SkillError('INVALID_TIMELINE', 'The merged clip would run past the end of the media.', {
        needed: round(needed),
        available: asset.duration,
      });
    }
  }
  first.duration = round(first.duration + second.duration);
  first.keyframes.push(
    ...second.keyframes.map((frame) => ({ ...frame, time: round(frame.time + first.duration) })),
  );
  if (second.transitionOut) first.transitionOut = structuredClone(second.transitionOut);
  track.clips = track.clips.filter((clip) => clip.id !== secondId);
  sortClips(track);
  return { clipId: first.id, mergedIds: [firstId, secondId], duration: first.duration };
}

export function moveClip(project: Project, clipId: string, start: number): { clipId: string; start: number } {
  const clip = getClip(project, clipId);
  const track = getClipTrack(project, clipId);
  assertTrackWritable(track);
  const value = assertFinite('start', start);
  if (value < 0) throw new SkillError('INVALID_PARAMETERS', 'Clip start must be zero or more.', { start: value });
  clip.start = round(value);
  sortClips(track);
  return { clipId: clip.id, start: clip.start };
}

export function resizeProject(project: Project, width: number, height: number): { aspectRatio: string } {
  const w = Math.round(assertFinite('width', width));
  const h = Math.round(assertFinite('height', height));
  if (w < 240 || h < 240 || w > 7680 || h > 7680) {
    throw new SkillError('INVALID_PARAMETERS', 'Project size must be between 240 and 7680 pixels.', {
      width: w,
      height: h,
    });
  }
  project.settings.width = w;
  project.settings.height = h;
  project.settings.aspectRatio = simplifiedRatio(w, h);
  return { aspectRatio: project.settings.aspectRatio };
}

export function simplifiedRatio(width: number, height: number): string {
  const divisor = gcd(Math.round(width), Math.round(height));
  if (divisor === 0) return `${width}:${height}`;
  return `${Math.round(width / divisor)}:${Math.round(height / divisor)}`;
}

function gcd(a: number, b: number): number {
  return b === 0 ? a : gcd(b, a % b);
}

export function cropClip(project: Project, clipId: string, crop: Partial<CropRect>): { crop: CropRect } {
  const clip = getClip(project, clipId);
  assertTrackWritable(getClipTrack(project, clipId));
  const next: CropRect = { ...clip.transform.crop };
  for (const key of ['top', 'right', 'bottom', 'left'] as const) {
    const value = crop[key];
    if (value === undefined) continue;
    next[key] = clamp(assertFinite(`crop.${key}`, value), 0, 0.45);
  }
  if (next.top + next.bottom >= 0.9 || next.left + next.right >= 0.9) {
    throw new SkillError('INVALID_PARAMETERS', 'The crop leaves no visible area.', { crop: next });
  }
  clip.transform.crop = next;
  return { crop: next };
}

export function rotateClip(project: Project, clipId: string, degrees: number): { rotation: number } {
  const clip = getClip(project, clipId);
  assertTrackWritable(getClipTrack(project, clipId));
  const value = assertFinite('degrees', degrees);
  clip.transform.rotation = round(((clip.transform.rotation + value) % 360 + 360) % 360);
  return { rotation: clip.transform.rotation };
}

export function flipClip(
  project: Project,
  clipId: string,
  axis: 'horizontal' | 'vertical',
): { flipH: boolean; flipV: boolean } {
  const clip = getClip(project, clipId);
  assertTrackWritable(getClipTrack(project, clipId));
  if (axis === 'horizontal') clip.transform.flipH = !clip.transform.flipH;
  else clip.transform.flipV = !clip.transform.flipV;
  return { flipH: clip.transform.flipH, flipV: clip.transform.flipV };
}

export function setScale(project: Project, clipId: string, scale: number): { scaleX: number; scaleY: number } {
  const clip = getClip(project, clipId);
  assertTrackWritable(getClipTrack(project, clipId));
  const value = clamp(assertFinite('scale', scale), 0.05, 8);
  clip.transform.scaleX = round(value);
  clip.transform.scaleY = round(value);
  return { scaleX: clip.transform.scaleX, scaleY: clip.transform.scaleY };
}

export function setAspectPreset(
  project: Project,
  preset: '9:16' | '16:9' | '1:1' | '4:5',
): { width: number; height: number; aspectRatio: string } {
  const sizes: Record<typeof preset, [number, number]> = {
    '9:16': [1080, 1920],
    '16:9': [1920, 1080],
    '1:1': [1080, 1080],
    '4:5': [1080, 1350],
  };
  const [width, height] = sizes[preset];
  resizeProject(project, width, height);
  return { width, height, aspectRatio: preset };
}

export interface SpeedResult {
  clipId: string;
  speed: number;
  previousSpeed: number;
  duration: number;
  previousDuration: number;
}

/** Change playback speed. The clip keeps its start and its source range. */
export function setSpeed(project: Project, clipId: string, speed: number): SpeedResult {
  const clip = getClip(project, clipId);
  assertTrackWritable(getClipTrack(project, clipId));
  const value = round(assertFinite('speed', speed), 3);
  assertSpeed(value);
  const previousSpeed = clip.speed;
  const previousDuration = clip.duration;
  const newDuration = round(clip.duration * (previousSpeed / value));
  if (newDuration < MIN_CLIP_DURATION) {
    throw new SkillError('INVALID_PARAMETERS', 'The result would be shorter than 0.05s.', {
      newDuration,
    });
  }
  clip.speed = value;
  clip.duration = newDuration;
  clip.keyframes = clip.keyframes.map((frame) => ({
    ...frame,
    time: round((frame.time / previousDuration) * newDuration),
  }));
  return {
    clipId: clip.id,
    speed: value,
    previousSpeed,
    duration: clip.duration,
    previousDuration,
  };
}

export function assertSpeed(speed: number): void {
  if (speed < 0.1 || speed > 8) {
    throw new SkillError('INVALID_PARAMETERS', '"speed" must be between 0.1 and 8.', { speed });
  }
}

export function reverseClip(project: Project, clipId: string): { reversed: boolean } {
  const clip = getClip(project, clipId);
  assertTrackWritable(getClipTrack(project, clipId));
  clip.reversed = !clip.reversed;
  if (clip.keyframes.length > 0) {
    clip.keyframes = clip.keyframes.map((frame) => ({
      ...frame,
      time: round(clip.duration - frame.time),
    }));
  }
  return { reversed: clip.reversed };
}

export function setColor(
  project: Project,
  clipId: string,
  adjustments: Partial<ColorAdjustments>,
): { color: ColorAdjustments } {
  const clip = getClip(project, clipId);
  assertTrackWritable(getClipTrack(project, clipId));
  const next = { ...clip.color };
  for (const key of ['brightness', 'contrast', 'saturation', 'temperature', 'exposure'] as const) {
    const value = adjustments[key];
    if (value === undefined) continue;
    next[key] = round(clamp(assertFinite(key, value), -1, 1), 3);
  }
  if (adjustments.gamma !== undefined) {
    next.gamma = round(clamp(assertFinite('gamma', adjustments.gamma), 0.5, 3), 3);
  }
  clip.color = next;
  return { color: { ...next } };
}

export function addEffect(
  project: Project,
  clipId: string,
  type: string,
  params: Record<string, number | string | boolean> = {},
): { effect: EffectInstance; replaced: boolean } {
  const clip = getClip(project, clipId);
  assertTrackWritable(getClipTrack(project, clipId));
  const existing = clip.effects.find((effect) => effect.type === type);
  if (existing) {
    existing.params = { ...existing.params, ...params };
    existing.enabled = true;
    return { effect: { ...existing }, replaced: true };
  }
  const effect: EffectInstance = { id: nextId('fx'), type, params: { ...params }, enabled: true };
  clip.effects.push(effect);
  return { effect: { ...effect }, replaced: false };
}

export function removeEffect(project: Project, clipId: string, type: string): { removed: boolean } {
  const clip = getClip(project, clipId);
  assertTrackWritable(getClipTrack(project, clipId));
  const before = clip.effects.length;
  clip.effects = clip.effects.filter((effect) => effect.type !== type);
  return { removed: clip.effects.length !== before };
}

export function setTransition(
  project: Project,
  clipId: string,
  edge: 'in' | 'out',
  spec: TransitionSpec,
): { edge: 'in' | 'out'; transition: TransitionSpec } {
  const clip = getClip(project, clipId);
  assertTrackWritable(getClipTrack(project, clipId));
  if (spec.duration <= 0 || spec.duration > Math.min(clip.duration, 5)) {
    throw new SkillError('INVALID_PARAMETERS', 'Transition duration must fit inside the clip (max 5s).', {
      duration: spec.duration,
      clipDuration: clip.duration,
    });
  }
  const transition: TransitionSpec = {
    type: spec.type,
    duration: round(spec.duration),
    easing: spec.easing ?? 'ease-in-out',
  };
  if (edge === 'in') clip.transitionIn = transition;
  else clip.transitionOut = transition;
  return { edge, transition: { ...transition } };
}

export function addKeyframe(
  project: Project,
  clipId: string,
  keyframe: Omit<Keyframe, 'easing'> & { easing?: EasingKind },
): { keyframe: Keyframe; count: number } {
  const clip = getClip(project, clipId);
  assertTrackWritable(getClipTrack(project, clipId));
  const time = round(assertFinite('time', keyframe.time));
  if (time < 0 || time > clip.duration + EPSILON) {
    throw new SkillError('INVALID_PARAMETERS', 'Keyframe time must be inside the clip.', {
      time,
      duration: clip.duration,
    });
  }
  const next: Keyframe = {
    time,
    property: keyframe.property,
    value: assertFinite('value', keyframe.value),
    easing: keyframe.easing ?? 'ease-in-out',
  };
  clip.keyframes = clip.keyframes.filter(
    (frame) => !(frame.property === next.property && Math.abs(frame.time - next.time) < EPSILON),
  );
  clip.keyframes.push(next);
  clip.keyframes.sort((a, b) => a.time - b.time);
  return { keyframe: next, count: clip.keyframes.length };
}

export function removeKeyframes(project: Project, clipId: string): { removed: number } {
  const clip = getClip(project, clipId);
  assertTrackWritable(getClipTrack(project, clipId));
  const removed = clip.keyframes.length;
  clip.keyframes = [];
  return { removed };
}

export function setMask(project: Project, clipId: string, mask: MaskSpec): { mask: MaskSpec } {
  const clip = getClip(project, clipId);
  assertTrackWritable(getClipTrack(project, clipId));
  clip.mask = structuredClone(mask);
  return { mask: structuredClone(mask) };
}

export function removeMask(project: Project, clipId: string): { removed: boolean } {
  const clip = getClip(project, clipId);
  assertTrackWritable(getClipTrack(project, clipId));
  const removed = clip.mask !== undefined;
  delete clip.mask;
  return { removed };
}

export function setVolume(project: Project, clipId: string, volume: number): { volume: number } {
  const clip = getClip(project, clipId);
  assertTrackWritable(getClipTrack(project, clipId));
  clip.volume = round(clamp(assertFinite('volume', volume), 0, 2), 3);
  return { volume: clip.volume };
}

export function setClipOpacity(project: Project, clipId: string, opacity: number): { opacity: number } {
  const clip = getClip(project, clipId);
  assertTrackWritable(getClipTrack(project, clipId));
  clip.opacity = round(clamp(assertFinite('opacity', opacity), 0, 1), 3);
  return { opacity: clip.opacity };
}

function shiftKeyframes(clip: Clip, offset: number): void {
  clip.keyframes = clip.keyframes
    .map((frame) => ({ ...frame, time: round(frame.time + offset) }))
    .filter((frame) => frame.time >= 0);
}

export function sortClips(track: Track): void {
  track.clips.sort((a, b) => a.start - b.start);
}

export interface Gap {
  trackId: string;
  start: number;
  end: number;
  duration: number;
}

/** Find holes between clips on a track. */
export function findGaps(project: Project): Gap[] {
  const gaps: Gap[] = [];
  for (const track of project.tracks) {
    const clips = [...track.clips].sort((a, b) => a.start - b.start);
    let cursor = 0;
    for (const clip of clips) {
      if (clip.start - cursor > EPSILON) {
        gaps.push({
          trackId: track.id,
          start: round(cursor),
          end: round(clip.start),
          duration: round(clip.start - cursor),
        });
      }
      cursor = Math.max(cursor, clip.start + clip.duration);
    }
  }
  return gaps;
}

/** Close all holes on a track, keeping clip order. Returns the shift per clip. */
export function closeGaps(project: Project, trackId?: string): { shifts: Array<{ clipId: string; from: number; to: number }> } {
  const tracks = trackId ? [getTrack(project, trackId)] : project.tracks;
  const shifts: Array<{ clipId: string; from: number; to: number }> = [];
  for (const track of tracks) {
    if (track.locked) continue;
    sortClips(track);
    let cursor = 0;
    for (const clip of track.clips) {
      if (Math.abs(clip.start - cursor) > EPSILON) {
        shifts.push({ clipId: clip.id, from: clip.start, to: round(cursor) });
        clip.start = round(cursor);
      }
      cursor = clip.start + clip.duration;
    }
  }
  return { shifts };
}

/** Move clip starts onto the nearest beat, without breaking neighbour spacing. */
export function snapCutsToBeats(
  project: Project,
  maxShift = 0.35,
): { snapped: Array<{ clipId: string; from: number; to: number; beat: number }>; skipped: number } {
  const snapped: Array<{ clipId: string; from: number; to: number; beat: number }> = [];
  let skipped = 0;
  if (project.beats.length === 0) {
    throw new SkillError('INVALID_TIMELINE', 'No beats detected yet. Run audio.beat_detect first.', {});
  }
  for (const track of project.tracks) {
    if (track.locked) continue;
    sortClips(track);
    for (const clip of track.clips) {
      if (clip.start < EPSILON) {
        skipped += 1;
        continue;
      }
      const beat = nearestBeat(project, clip.start);
      if (!beat || Math.abs(beat.time - clip.start) > maxShift) {
        skipped += 1;
        continue;
      }
      const previous = track.clips.filter((other) => other.id !== clip.id && other.start < clip.start).pop();
      const next = track.clips.find((other) => other.id !== clip.id && other.start > clip.start);
      const minStart = previous ? previous.start + previous.duration : 0;
      const maxStart = next ? next.start - clip.duration : Number.POSITIVE_INFINITY;
      if (beat.time < minStart - EPSILON || beat.time > maxStart + EPSILON) {
        skipped += 1;
        continue;
      }
      snapped.push({ clipId: clip.id, from: clip.start, to: round(beat.time), beat: round(beat.time) });
      clip.start = round(beat.time);
    }
    sortClips(track);
  }
  return { snapped, skipped };
}

export function nearestBeat(project: Project, time: number): { time: number; strength: number } | undefined {
  let best: { time: number; strength: number } | undefined;
  for (const beat of project.beats) {
    if (!best || Math.abs(beat.time - time) < Math.abs(best.time - time)) best = beat;
  }
  return best;
}

/** Total number of clips in the project. */
export function countClips(project: Project): number {
  return allClips(project).length;
}
