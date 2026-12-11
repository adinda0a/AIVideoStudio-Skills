import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeManager, twoClipProject, videoClip } from './helpers.js';
import { clickTrack } from '../src/skills/audio.js';
import { detectBeats } from '../src/audio/beats.js';
import { createClip, type Project } from '../src/timeline/model.js';
import { SkillError } from '../src/core/errors.js';

test('beat detection finds a 120 BPM click track', () => {
  const samples = clickTrack(120, 8);
  const result = detectBeats(samples, 44100);
  assert.ok(result.beats.length >= 12, `found ${result.beats.length} beats`);
  assert.ok(Math.abs(result.bpm - 120) <= 5, `bpm was ${result.bpm}`);
  assert.ok(result.beats.every((beat, index) => index === 0 || beat.time > result.beats[index - 1]!.time));
});

test('beat detection refuses audio that is too short', () => {
  assert.throws(() => detectBeats([0, 0.1, -0.1], 44100), (error: unknown) => {
    return error instanceof SkillError && (error.code === 'MEDIA_REQUIRED' || error.code === 'INVALID_PARAMETERS');
  });
});

test('beat detection and beat sync run through the engine', async () => {
  const { manager, cleanup } = await makeManager({ project: twoClipProject() });
  try {
    const samples = clickTrack(100, 12);
    const detected = await manager.executeSkill('audio.beat_detect', { samples, sampleRate: 44100 });
    assert.equal(detected.status, 'success', detected.error?.message);
    assert.ok(manager.project().beats.length > 5);
    const synced = await manager.executeSkill('audio.beat_sync', { maxShift: 0.4 });
    assert.equal(synced.status, 'success', synced.error?.message);
  } finally {
    await cleanup();
  }
});

test('volume, fades and voice enhancement change the clip', async () => {
  const { manager, cleanup } = await makeManager();
  try {
    const clipId = manager.project().tracks.find((track) => track.kind === 'audio')!.clips[0]!.id;
    const volume = await manager.executeSkill('audio.volume', { clipId, volume: 0.4 });
    assert.equal(volume.status, 'success', volume.error?.message);
    assert.equal(manager.project().tracks.find((track) => track.kind === 'audio')!.clips[0]!.volume, 0.4);

    const fade = await manager.executeSkill('audio.fade_in', { clipId, duration: 2 });
    assert.equal(fade.status, 'success', fade.error?.message);
    const clip = manager.project().tracks.find((track) => track.kind === 'audio')!.clips[0]!;
    assert.equal(clip.keyframes.filter((frame) => frame.property === 'volume').length, 2);
    assert.ok(clip.effects.some((effect) => effect.type === 'audio-fade-in'));

    const noise = await manager.executeSkill('audio.noise_reduction', { clipId, reductionDb: 15 });
    assert.equal(noise.status, 'success', noise.error?.message);
    const voice = await manager.executeSkill('audio.voice_enhance', { clipId, strength: 0.8 });
    assert.equal(voice.status, 'success', voice.error?.message);
  } finally {
    await cleanup();
  }
});

test('music ducking writes volume keyframes during speech', async () => {
  const project: Project = twoClipProject();
  const audioTrack = project.tracks.find((track) => track.kind === 'audio')!;
  const music = audioTrack.clips[0]!;
  project.assets.push({ id: 'voice', uri: 'content://voice', kind: 'audio', duration: 5, hasAudio: true });
  const voice = createClip('voice', 2, 3, 'Voice');
  audioTrack.clips.push(voice);

  const { manager, cleanup } = await makeManager({ project });
  try {
    const record = await manager.executeSkill('audio.duck_music', { musicClipId: music.id, voiceClipId: voice.id });
    assert.equal(record.status, 'success', record.error?.message);
    const updated = manager.project().tracks.find((track) => track.kind === 'audio')!.clips.find((clip) => clip.id === music.id)!;
    assert.ok(updated.keyframes.filter((frame) => frame.property === 'volume').length >= 3);
    assert.equal(updated.volume, 1);
  } finally {
    await cleanup();
  }
});

test('audio analysis reports real facts', async () => {
  const { manager, cleanup } = await makeManager();
  try {
    const record = await manager.executeSkill('audio.audio_analysis', {});
    assert.equal(record.status, 'success', record.error?.message);
    assert.equal(record.data?.audioClipCount, 1);
    assert.equal(typeof record.data?.averageVolume, 'number');
    assert.ok(videoClip(manager.project()).duration > 0);
  } finally {
    await cleanup();
  }
});
