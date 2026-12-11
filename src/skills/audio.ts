/**
 * Audio skills.
 *
 * Beat detection runs on decoded PCM samples that the Android side supplies;
 * there is no hidden audio decoder here. Timeline changes are real.
 */

import { SkillError } from '../core/errors.js';
import { detectBeats } from '../audio/beats.js';
import {
  applyNoiseReduction,
  applyVoiceEnhancement,
  fadeIn,
  fadeOut,
  setClipVolume,
  audioTrim,
} from '../audio/ops.js';
import { addAsset, addClip, getClip, getClipTrack, mergeClips, snapCutsToBeats } from '../timeline/ops.js';
import { nextId } from '../timeline/model.js';
import { clamp, round } from '../timeline/math.js';
import { CLIP_PARAM, clipVerification, defineSkill, resolveSingleClip } from './helpers.js';
import { zFill } from './util.js';
import type { Skill } from '../core/types.js';

export const audioSkills: Skill[] = [
  defineSkill(
    {
      id: 'audio.volume',
      name: 'Set audio volume',
      category: 'audio',
      description: 'Set the volume of a clip from 0 to 2 (0 = silent, 1 = original, 2 = +6 dB).',
      tags: ['volume', 'suara', 'kecilkan', 'besarkan', 'keras'],
      parameters: {
        clipId: CLIP_PARAM,
        volume: { type: 'number', description: '0 to 2.', required: true, minimum: 0, maximum: 2 },
      },
      output: { describes: 'Volume and gain.', fields: ['clipId', 'volume', 'gainDb'] },
      examples: [{ utterance: 'Kecilkan volume musiknya.', params: { volume: 0.4 } }],
      instructions: 'Use for "volume", "suara", "kecilkan", "besarkan". Keep music under 0.4 when speech is present.',
      permissions: ['project:read', 'audio:write'],
    },
    async (context) => {
      const clip = resolveSingleClip(context);
      const result = setClipVolume(context.project, clip.id, context.params.volume as number);
      return {
        summary: `Volume "${clip.name}" menjadi ${result.volume} (${result.gainDb} dB).`,
        data: { ...result },
        verifications: [clipVerification(clip, 'volume', result.volume, 'within', 0.001)],
      };
    },
  ),

  defineSkill(
    {
      id: 'audio.trim',
      name: 'Trim audio',
      category: 'audio',
      description: 'Shorten an audio clip from its start or end.',
      tags: ['potong audio', 'trim audio'],
      parameters: {
        clipId: CLIP_PARAM,
        edge: { type: 'enum', values: ['start', 'end'], description: 'Which edge.', required: true },
        amount: { type: 'number', description: 'Seconds to remove.', required: true, minimum: 0, maximum: 3600 },
      },
      output: { describes: 'New audio timing.', fields: ['clipId', 'start', 'duration'] },
      examples: [{ utterance: 'Potong musik awalnya.', params: { edge: 'start', amount: 1 } }],
      instructions: 'Use for trimming music or voice-over.',
      permissions: ['project:read', 'audio:write'],
    },
    async (context) => {
      const clip = resolveSingleClip(context);
      const result = audioTrim(
        context.project,
        clip.id,
        context.params.edge as 'start' | 'end',
        context.params.amount as number,
      );
      return {
        summary: `Memotong audio "${clip.name}" ${zFill(context.params.amount as number)}s dari ${context.params.edge}.`,
        data: { ...result },
        verifications: [clipVerification(clip, 'duration', result.duration, 'within', 0.002)],
      };
    },
  ),

  defineSkill(
    {
      id: 'audio.merge',
      name: 'Merge audio',
      category: 'audio',
      description: 'Merge two touching audio clips from the same source.',
      tags: ['gabung audio', 'merge audio'],
      parameters: {
        firstClipId: { type: 'clipRef', description: 'Earlier audio clip.', required: true },
        secondClipId: { type: 'clipRef', description: 'Later audio clip.', required: true },
      },
      output: { describes: 'The merged clip.', fields: ['clipId', 'duration'] },
      examples: [{ utterance: 'Gabungkan musik ini.', params: {} }],
      instructions: 'Use when two audio parts must become one.',
      permissions: ['project:read', 'audio:write'],
    },
    async (context) => {
      const first = getClip(context.project, context.params.firstClipId as string);
      const second = getClip(context.project, context.params.secondClipId as string);
      const result = mergeClips(context.project, first.id, second.id);
      return {
        summary: `Menggabungkan audio "${first.name}" dan "${second.name}".`,
        data: { ...result },
        verifications: [clipVerification(first, 'duration', result.duration, 'within', 0.002)],
      };
    },
  ),

  defineSkill(
    {
      id: 'audio.fade_in',
      name: 'Fade in',
      category: 'audio',
      description: 'Fade an audio clip in over a number of seconds.',
      tags: ['fade in', 'fade', 'masuk halus'],
      parameters: {
        clipId: CLIP_PARAM,
        duration: { type: 'number', description: 'Fade length in seconds.', default: 1, minimum: 0.05, maximum: 30 },
      },
      output: { describes: 'Fade length.', fields: ['clipId', 'fade'] },
      examples: [{ utterance: 'Fade in musiknya.', params: { duration: 2 } }],
      instructions: 'Use for "fade in". The fade is stored as volume keyframes plus an effect.',
      permissions: ['project:read', 'audio:write'],
    },
    async (context) => {
      const clip = resolveSingleClip(context);
      const result = fadeIn(context.project, clip.id, context.params.duration as number);
      return {
        summary: `Menambah fade in ${zFill(result.fade)}s pada "${clip.name}".`,
        data: { ...result },
        verifications: [
          { kind: 'clip-property', description: 'The fade in effect is stored.', clipId: clip.id, path: 'effects', op: 'contains', value: 'audio-fade-in' },
        ],
      };
    },
  ),

  defineSkill(
    {
      id: 'audio.fade_out',
      name: 'Fade out',
      category: 'audio',
      description: 'Fade an audio clip out over a number of seconds.',
      tags: ['fade out', 'keluar halus'],
      parameters: {
        clipId: CLIP_PARAM,
        duration: { type: 'number', description: 'Fade length in seconds.', default: 1, minimum: 0.05, maximum: 30 },
      },
      output: { describes: 'Fade length.', fields: ['clipId', 'fade'] },
      examples: [{ utterance: 'Fade out di akhir.', params: { duration: 1.5 } }],
      instructions: 'Use for "fade out".',
      permissions: ['project:read', 'audio:write'],
    },
    async (context) => {
      const clip = resolveSingleClip(context);
      const result = fadeOut(context.project, clip.id, context.params.duration as number);
      return {
        summary: `Menambah fade out ${zFill(result.fade)}s pada "${clip.name}".`,
        data: { ...result },
        verifications: [
          { kind: 'clip-property', description: 'The fade out effect is stored.', clipId: clip.id, path: 'effects', op: 'contains', value: 'audio-fade-out' },
        ],
      };
    },
  ),

  defineSkill(
    {
      id: 'audio.noise_reduction',
      name: 'Noise reduction',
      category: 'audio',
      description: 'Store noise reduction settings for the renderer: reduction floor, high-pass filter and smoothing.',
      tags: ['noise', 'bising', 'noise reduction', 'bersihkan suara'],
      parameters: {
        clipId: CLIP_PARAM,
        reductionDb: { type: 'number', description: 'Noise floor to remove, 0 - 60 dB.', default: 12, minimum: 0, maximum: 60, unit: 'dB' },
        highPassHz: { type: 'number', description: 'High-pass cut, 20 - 400 Hz.', default: 80, minimum: 20, maximum: 400, unit: 'Hz' },
        smoothing: { type: 'number', description: '0 - 1.', default: 0.5, minimum: 0, maximum: 1 },
      },
      output: { describes: 'Applied settings.', fields: ['clipId', 'effect'] },
      examples: [{ utterance: 'Kurangi noise angin.', params: { reductionDb: 15 } }],
      instructions: 'Use for "noise", "bising", "suara kotor". The Android renderer runs the filter chain.',
      permissions: ['project:read', 'audio:write'],
    },
    async (context) => {
      const clip = resolveSingleClip(context);
      const result = applyNoiseReduction(context.project, clip.id, {
        reductionDb: context.params.reductionDb as number,
        highPassHz: context.params.highPassHz as number,
        smoothing: context.params.smoothing as number,
      });
      return {
        summary: `Menambah noise reduction ${context.params.reductionDb} dB pada "${clip.name}".`,
        data: { ...result },
        verifications: [
          { kind: 'clip-property', description: 'The noise reduction effect is stored.', clipId: clip.id, path: 'effects', op: 'contains', value: 'audio-noise-reduction' },
        ],
      };
    },
  ),

  defineSkill(
    {
      id: 'audio.voice_enhance',
      name: 'Voice enhancement',
      category: 'audio',
      description: 'Store voice enhancement settings: presence boost, de-esser and compressor.',
      tags: ['voice', 'vokal', 'jernihkan suara'],
      parameters: {
        clipId: CLIP_PARAM,
        strength: { type: 'number', description: '0 - 1.', default: 0.6, minimum: 0, maximum: 1 },
      },
      output: { describes: 'Presence boost.', fields: ['clipId', 'presenceDb'] },
      examples: [{ utterance: 'Bikin suara vokalnya lebih jelas.', params: { strength: 0.7 } }],
      instructions: 'Use for "vokal", "voice", "suara lebih jelas".',
      permissions: ['project:read', 'audio:write'],
    },
    async (context) => {
      const clip = resolveSingleClip(context);
      const result = applyVoiceEnhancement(context.project, clip.id, context.params.strength as number);
      return {
        summary: `Menambah voice enhancement (+${result.presenceDb} dB presence) pada "${clip.name}".`,
        data: { ...result },
        verifications: [
          { kind: 'clip-property', description: 'The voice enhancement effect is stored.', clipId: clip.id, path: 'effects', op: 'contains', value: 'audio-voice-enhance' },
        ],
      };
    },
  ),

  defineSkill(
    {
      id: 'audio.beat_detect',
      name: 'Detect beats',
      category: 'audio',
      description:
        'Detect beats from decoded PCM samples (mono, -1..1) and store beat markers on the project. The Android app decodes audio with Media3 and sends the samples.',
      tags: ['beat', 'bpm', 'deteksi beat', 'musik'],
      parameters: {
        samples: {
          type: 'numberList',
          description: 'Mono PCM samples between -1 and 1. Get them from Media3 or MediaCodec on the device.',
          required: true,
        },
        sampleRate: { type: 'integer', description: 'Sample rate in Hz.', default: 44100, minimum: 8000, maximum: 192000 },
      },
      input: { requires: ['project', 'audio'], description: 'A project plus decoded audio samples.' },
      output: { describes: 'Tempo and beat markers.', fields: ['bpm', 'beats', 'onsetCount'] },
      examples: [{ utterance: 'Ikuti beat musiknya.', params: {} }],
      instructions:
        'Use when the user wants beat sync. Provide samples from the device decoder; a provider is not needed.',
      permissions: ['project:read', 'audio:write', 'media:read'],
    },
    async (context) => {
      const samples = context.params.samples as number[];
      const sampleRate = context.params.sampleRate as number;
      const result = detectBeats(samples, sampleRate);
      context.project.beats = result.beats;
      return {
        summary: `Mendeteksi ${result.beats.length} beat pada ${result.bpm} BPM.`,
        data: { bpm: result.bpm, beats: result.beats, onsetCount: result.onsetCount, algorithm: result.algorithm },
        verifications: [
          { kind: 'beat-count', description: 'Beat markers were stored.', op: 'gt', value: 0 },
          { kind: 'project-property', description: 'First beat is stored.', path: 'beats.0.time', op: 'gte', value: 0 },
        ],
      };
    },
  ),

  defineSkill(
    {
      id: 'audio.beat_sync',
      name: 'Sync cuts to beats',
      category: 'audio',
      description: 'Move clip starts onto the nearest detected beat without breaking neighbour order.',
      tags: ['beat sync', 'sinkron beat', 'ikuti beat'],
      parameters: {
        maxShift: { type: 'number', description: 'Largest allowed shift in seconds.', default: 0.35, minimum: 0.01, maximum: 2 },
      },
      output: { describes: 'Clips that moved.', fields: ['snapped', 'skipped'] },
      examples: [{ utterance: 'Ikuti beat musiknya.', params: { maxShift: 0.3 } }],
      instructions: 'Run audio.beat_detect first. This skill only moves existing cuts.',
      dependencies: { skills: ['audio.beat_detect'] },
      permissions: ['project:read', 'audio:write', 'timeline:write'],
    },
    async (context) => {
      if (context.project.beats.length === 0) {
        throw new SkillError('INVALID_TIMELINE', 'No beats yet. Run audio.beat_detect with samples first.', {});
      }
      const result = snapCutsToBeats(context.project, context.params.maxShift as number);
      const first = result.snapped[0];
      return {
        summary:
          result.snapped.length === 0
            ? 'Tidak ada potongan yang cukup dekat dengan beat.'
            : `${result.snapped.length} potongan digeser ke beat terdekat.`,
        data: { ...result },
        verifications:
          first !== undefined
            ? [
                {
                  kind: 'clip-property',
                  description: 'The first snapped clip sits on a beat.',
                  clipId: first.clipId,
                  path: 'start',
                  op: 'within',
                  value: first.beat,
                  tolerance: 0.002,
                },
              ]
            : [],
      };
    },
  ),

  defineSkill(
    {
      id: 'audio.voice_over',
      name: 'Add voice over',
      category: 'audio',
      description: 'Import a recorded voice-over file onto the audio track at a start time.',
      tags: ['voice over', 'vo', 'narasi', 'rekaman suara'],
      parameters: {
        uri: { type: 'string', description: 'Content URI or file path of the recording.', required: true },
        duration: { type: 'number', description: 'Length of the recording in seconds.', required: true, minimum: 0.1, maximum: 7200 },
        start: { type: 'number', description: 'Timeline start in seconds.', default: 0, minimum: 0, maximum: 24 * 3600 },
        volume: { type: 'number', description: '0 - 2.', default: 1, minimum: 0, maximum: 2 },
      },
      output: { describes: 'The voice-over clip.', fields: ['assetId', 'clipId', 'start'] },
      examples: [{ utterance: 'Tambahin voice over aku.', params: { uri: 'content://vo/1', duration: 12 } }],
      instructions: 'Use when the user records or imports narration. The file must already exist and be readable.',
      permissions: ['project:read', 'audio:write', 'media:read', 'media:write'],
    },
    async (context) => {
      const assetId = nextId('asset-vo');
      addAsset(context.project, {
        id: assetId,
        uri: context.params.uri as string,
        kind: 'audio',
        duration: context.params.duration as number,
        ...(context.params.volume !== undefined ? { hasAudio: true } : {}),
        label: 'Voice over',
      });
      const audioTrack = context.project.tracks.find((track) => track.kind === 'audio');
      const clip = addClip(context.project, {
        assetId,
        ...(audioTrack ? { trackId: audioTrack.id } : {}),
        start: context.params.start as number,
        duration: context.params.duration as number,
      });
      setClipVolume(context.project, clip.id, context.params.volume as number);
      return {
        summary: `Menambah voice over ${zFill(clip.duration)}s di detik ${zFill(clip.start)}.`,
        data: { assetId, clipId: clip.id, start: clip.start },
        verifications: [clipVerification(clip, 'duration', clip.duration, 'within', 0.01)],
      };
    },
  ),

  defineSkill(
    {
      id: 'audio.audio_analysis',
      name: 'Audio analysis',
      category: 'audio',
      description: 'Report audio clips, loudest and quietest gains, muted tracks and total audio coverage.',
      tags: ['analisa audio', 'audio summary'],
      parameters: {},
      input: { requires: ['project', 'audio'], description: 'A project with audio clips.' },
      output: { describes: 'Audio facts.', fields: ['audioClipCount', 'averageVolume', 'mutedTracks', 'coverage'] },
      examples: [{ utterance: 'Cek audionya.', params: {} }],
      instructions: 'Use when the user asks about audio levels or audio clips.',
      permissions: ['project:read'],
    },
    async (context) => {
      const audioClips = context.project.tracks
        .filter((track) => track.kind === 'audio')
        .flatMap((track) => track.clips);
      if (audioClips.length === 0) {
        throw new SkillError('INVALID_TIMELINE', 'The project has no audio clips to analyse.', {});
      }
      const volumes = audioClips.map((clip) => clip.volume);
      const average = round(volumes.reduce((sum, value) => sum + value, 0) / volumes.length, 3);
      const coverage = round(
        audioClips.reduce((sum, clip) => sum + clip.duration, 0),
      );
      const mutedTracks = context.project.tracks.filter((track) => track.muted).map((track) => track.id);
      const low = audioClips.filter((clip) => clip.volume < 0.1).map((clip) => clip.id);
      return {
        summary: `${audioClips.length} klip audio, rata-rata volume ${average}, total ${zFill(coverage)}s.`,
        data: { audioClipCount: audioClips.length, averageVolume: average, mutedTracks, coverage, nearSilentClips: low },
        warnings: mutedTracks.length > 0 ? ['Some tracks are muted.'] : undefined,
      };
    },
  ),

  defineSkill(
    {
      id: 'audio.duck_music',
      name: 'Duck music under voice',
      category: 'audio',
      description: 'Lower music volume during speech segments using volume keyframes.',
      tags: ['ducking', 'sidechain', 'musik turun saat bicara'],
      parameters: {
        musicClipId: { type: 'clipRef', description: 'Music clip to lower.', required: true },
        voiceClipId: { type: 'clipRef', description: 'Voice clip that should stay clear.', required: true },
        duckTo: { type: 'number', description: 'Music volume during speech, 0 - 1.', default: 0.25, minimum: 0, maximum: 1 },
        transition: { type: 'number', description: 'Ramp seconds.', default: 0.2, minimum: 0, maximum: 2 },
      },
      output: { describes: 'The ducking window.', fields: ['start', 'end', 'duckTo'] },
      examples: [{ utterance: 'Turunin musik saat ada suara.', params: {} }],
      instructions: 'Use when speech and music compete. The voice clip must overlap the music clip.',
      permissions: ['project:read', 'audio:write'],
    },
    async (context) => {
      const music = getClip(context.project, context.params.musicClipId as string);
      const voice = getClip(context.project, context.params.voiceClipId as string);
      const duckTo = clamp(context.params.duckTo as number, 0, 1);
      const ramp = clamp(context.params.transition as number, 0, 2);
      const start = Math.max(music.start, voice.start);
      const end = Math.min(music.start + music.duration, voice.start + voice.duration);
      if (end - start < 0.1) {
        throw new SkillError('INVALID_PARAMETERS', 'The voice clip does not overlap the music clip.', {
          music: [music.start, music.start + music.duration],
          voice: [voice.start, voice.start + voice.duration],
        });
      }
      if (getClipTrack(context.project, music.id).locked) {
        throw new SkillError('INVALID_TIMELINE', 'The music track is locked.', { clipId: music.id });
      }
      const offset = music.start;
      const points = [
        { time: Math.max(0, start - offset - ramp), property: 'volume' as const, value: music.volume, easing: 'linear' as const },
        { time: Math.max(0, start - offset), property: 'volume' as const, value: duckTo, easing: 'linear' as const },
        { time: Math.max(0, end - offset), property: 'volume' as const, value: duckTo, easing: 'linear' as const },
        { time: Math.min(music.duration, end - offset + ramp), property: 'volume' as const, value: music.volume, easing: 'linear' as const },
      ];
      for (const point of points) {
        music.keyframes = music.keyframes.filter(
          (frame) => !(frame.property === 'volume' && Math.abs(frame.time - point.time) < 0.001),
        );
        music.keyframes.push({ ...point, time: round(point.time) });
      }
      music.keyframes.sort((a, b) => a.time - b.time);
      return {
        summary: `Menurunkan musik ke ${duckTo} selama ${zFill(end - start)}s saat suara berbicara.`,
        data: { start: round(start), end: round(end), duckTo },
        verifications: [
          { kind: 'clip-property', description: 'Volume keyframes were added to the music clip.', clipId: music.id, path: 'keyframes.0', op: 'exists' },
        ],
      };
    },
  ),
];

/** Utility used by tests and the API: synthesize a click track. */
export function clickTrack(bpm: number, seconds: number, sampleRate = 44100): number[] {
  const samples = new Array<number>(Math.round(seconds * sampleRate)).fill(0);
  const period = 60 / bpm;
  for (let time = 0; time < seconds; time += period) {
    const start = Math.round(time * sampleRate);
    for (let i = 0; i < Math.round(sampleRate * 0.03); i += 1) {
      const index = start + i;
      if (index >= samples.length) break;
      samples[index] = Math.sin((i / sampleRate) * 2 * Math.PI * 880) * Math.exp(-i / (sampleRate * 0.01));
    }
  }
  return samples;
}
