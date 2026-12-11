import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createClip, createProject, findClip, projectDuration, type Project } from '../src/timeline/model.js';
import {
  addClip,
  addEffect,
  addKeyframe,
  closeGaps,
  cropClip,
  findGaps,
  mergeClips,
  moveClip,
  removeClip,
  setColor,
  setSpeed,
  setTransition,
  snapCutsToBeats,
  splitClip,
  trimClip,
} from '../src/timeline/ops.js';
import { applyCinematicPreset, applySocialPreset, fitToDuration } from '../src/timeline/stylePresets.js';
import { SkillError } from '../src/core/errors.js';

function project(): Project {
  const base = createProject('Timeline test');
  base.assets = [
    { id: 'a', uri: 'content://a', kind: 'video', duration: 20 },
    { id: 'b', uri: 'content://b', kind: 'video', duration: 20 },
    { id: 'm', uri: 'content://m', kind: 'audio', duration: 40 },
  ];
  base.tracks[0]!.clips = [createClip('a', 0, 10, 'One')];
  return base;
}

test('trimClip removes from the start and moves the in point', () => {
  const draft = project();
  const clip = draft.tracks[0]!.clips[0]!;
  const result = trimClip(draft, clip.id, 'start', 2);
  assert.equal(result.duration, 8);
  assert.equal(result.start, 2);
  assert.equal(result.inPoint, 2);
});

test('trimClip refuses to empty a clip', () => {
  const draft = project();
  const clip = draft.tracks[0]!.clips[0]!;
  assert.throws(() => trimClip(draft, clip.id, 'end', 10), SkillError);
});

test('splitClip keeps both halves and their source ranges', () => {
  const draft = project();
  const clip = draft.tracks[0]!.clips[0]!;
  const result = splitClip(draft, clip.id, 4);
  assert.equal(result.leftDuration, 4);
  assert.equal(result.rightDuration, 6);
  const right = findClip(draft, result.rightId)!.clip;
  assert.equal(right.inPoint, 4);
  assert.equal(right.start, 4);
  assert.equal(draft.tracks[0]!.clips.length, 2);
});

test('mergeClips joins touching clips from the same asset', () => {
  const draft = project();
  const clip = draft.tracks[0]!.clips[0]!;
  const split = splitClip(draft, clip.id, 5);
  const merged = mergeClips(draft, split.leftId, split.rightId);
  assert.equal(merged.duration, 10);
  assert.equal(draft.tracks[0]!.clips.length, 1);
  assert.throws(() => mergeClips(draft, merged.clipId, 'missing'), SkillError);
});

test('setSpeed changes duration and keeps the source range', () => {
  const draft = project();
  const clip = draft.tracks[0]!.clips[0]!;
  const result = setSpeed(draft, clip.id, 0.5);
  assert.equal(result.speed, 0.5);
  assert.equal(result.duration, 20);
  assert.equal(clip.duration * clip.speed, 10);
});

test('colour, crop, transition and keyframes are stored', () => {
  const draft = project();
  const clip = draft.tracks[0]!.clips[0]!;
  const colour = setColor(draft, clip.id, { brightness: 0.5, saturation: -2 });
  assert.equal(colour.color.brightness, 0.5);
  assert.equal(colour.color.saturation, -1);
  cropClip(draft, clip.id, { top: 0.2 });
  assert.equal(clip.transform.crop.top, 0.2);
  setTransition(draft, clip.id, 'in', { type: 'crossfade', duration: 1, easing: 'linear' });
  assert.equal(clip.transitionIn?.duration, 1);
  const frame = addKeyframe(draft, clip.id, { time: 2, property: 'scale', value: 1.2 });
  assert.equal(frame.count, 1);
  addEffect(draft, clip.id, 'vignette', { intensity: 0.4 });
  assert.equal(clip.effects[0]?.type, 'vignette');
});

test('gap helpers find and close holes', () => {
  const draft = project();
  const clip = draft.tracks[0]!.clips[0]!;
  moveClip(draft, clip.id, 3);
  const gaps = findGaps(draft).filter((gap) => gap.trackId === draft.tracks[0]!.id);
  assert.equal(gaps.length, 1);
  assert.equal(gaps[0]!.duration, 3);
  closeGaps(draft, draft.tracks[0]!.id);
  assert.equal(draft.tracks[0]!.clips[0]!.start, 0);
});

test('snapCutsToBeats moves a cut onto the nearest beat', () => {
  const draft = project();
  const clip = draft.tracks[0]!.clips[0]!;
  const second = addClip(draft, { assetId: 'b', start: 10.2 });
  draft.beats = [
    { time: 0, strength: 1 },
    { time: 10, strength: 1 },
    { time: 20, strength: 1 },
  ];
  const result = snapCutsToBeats(draft, 0.5);
  assert.equal(result.snapped.length, 1);
  const snapped = findClip(draft, second.id)!.clip;
  assert.equal(snapped.start, 10);
  assert.ok(clip.duration > 0);
});

test('presets change real project settings', () => {
  const draft = project();
  const cinematic = applyCinematicPreset(draft, { intensity: 0.9, letterbox: true });
  assert.equal(draft.settings.fps, 24);
  assert.equal(cinematic.affected.length, 1);
  const clip = draft.tracks[0]!.clips[0]!;
  assert.ok(clip.color.contrast > 0);
  assert.ok(clip.effects.some((effect) => effect.type === 'letterbox'));
  const social = applySocialPreset(draft, 'tiktok');
  assert.equal(draft.settings.aspectRatio, '9:16');
  assert.equal(social.projectWidth, 1080);
  const fit = fitToDuration(draft, 5);
  assert.ok(fit.after <= 5.001);
  assert.ok(projectDuration(draft) <= 5.001);
});

test('removeClip deletes only the timeline clip', () => {
  const draft = project();
  const clip = draft.tracks[0]!.clips[0]!;
  const result = removeClip(draft, clip.id);
  assert.equal(result.trackId, draft.tracks[0]!.id);
  assert.equal(draft.assets.length, 3);
  assert.equal(draft.tracks[0]!.clips.length, 0);
});
