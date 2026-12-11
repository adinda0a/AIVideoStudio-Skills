/**
 * Built-in video editing skills. Every skill changes the real timeline model.
 */

import { SkillError } from '../core/errors.js';
import { zFill } from './util.js';
import {
  addClip,
  addEffect,
  addKeyframe,
  closeGaps,
  cropClip,
  duplicateClip,
  flipClip,
  getClip,
  mergeClips,
  moveClip,
  removeClip,
  rotateClip,
  setAspectPreset,
  setColor,
  setMask,
  setSpeed,
  setTransition,
  splitClip,
  trimClip,
  reverseClip,
} from '../timeline/ops.js';
import { allClips, type Clip, type MaskSpec } from '../timeline/model.js';
import { applyCinematicPreset } from '../timeline/stylePresets.js';
import { clamp, round } from '../timeline/math.js';
import {
  CLIP_LIST_PARAM,
  CLIP_PARAM,
  clipVerification,
  defineSkill,
  projectVerification,
  resolveClips,
  resolveSingleClip,
} from './helpers.js';
import type { Skill } from '../core/types.js';

const COLOR_VALUES = ['brightness', 'contrast', 'saturation', 'temperature', 'exposure'] as const;

export const videoSkills: Skill[] = [
  defineSkill(
    {
      id: 'video.trim',
      name: 'Trim clip',
      category: 'video',
      description: 'Shorten a clip from its start or its end by a number of seconds, or set the edge to an absolute time.',
      tags: ['potong', 'trim', 'cut', 'awal', 'akhir'],
      parameters: {
        clipId: CLIP_PARAM,
        edge: {
          type: 'enum',
          values: ['start', 'end'],
          description: 'Which edge to trim. "start" removes the beginning, "end" removes the tail.',
          required: true,
        },
        amount: {
          type: 'number',
          description: 'Seconds to remove (delta mode) or absolute timeline time (set mode).',
          required: true,
          minimum: 0,
          maximum: 3600,
          unit: 'seconds',
        },
        mode: {
          type: 'enum',
          values: ['delta', 'set'],
          description: 'delta: amount is relative, set: amount is the new edge time.',
          default: 'delta',
        },
      },
      output: { describes: 'The trimmed clip and its new timing.', fields: ['clipId', 'trimmed', 'start', 'duration'] },
      examples: [
        { utterance: 'Potong bagian awal sedikit.', params: { edge: 'start', amount: 0.5 } },
        { utterance: 'Trim the end by 2 seconds', params: { edge: 'end', amount: 2 } },
      ],
      instructions:
        'Use for "potong awal/akhir", "trim", "shorten". A clip must stay at least 0.05 seconds long.',
      permissions: ['project:read', 'timeline:write'],
    },
    async (context) => {
      const clip = resolveSingleClip(context, { kinds: ['video'] });
      const result = trimClip(
        context.project,
        clip.id,
        context.params.edge as 'start' | 'end',
        context.params.amount as number,
        (context.params.mode as 'delta' | 'set') ?? 'delta',
      );
      return {
        summary: `Memotong ${zFill(result.trimmed)}s dari ${result.edge === 'start' ? 'awal' : 'akhir'} klip "${clip.name}".`,
        data: { ...result },
        verifications: [
          clipVerification(clip, 'duration', result.duration, 'within', 0.002),
          clipVerification(clip, 'start', result.start, 'within', 0.002),
        ],
      };
    },
  ),

  defineSkill(
    {
      id: 'video.split',
      name: 'Split clip',
      category: 'video',
      description: 'Split one clip into two clips at an absolute timeline time.',
      tags: ['split', 'potong jadi dua', 'belah'],
      parameters: {
        clipId: CLIP_PARAM,
        at: {
          type: 'number',
          description: 'Absolute timeline time for the cut, in seconds.',
          required: true,
          minimum: 0,
          maximum: 24 * 3600,
          unit: 'seconds',
        },
      },
      output: { describes: 'Both new clips and their durations.', fields: ['leftId', 'rightId', 'at'] },
      examples: [{ utterance: 'Potong di detik 5.', params: { at: 5 } }],
      instructions: 'Use when the user wants one clip cut into two at a time point.',
    },
    async (context) => {
      const clip = resolveSingleClip(context, { kinds: ['video'] });
      const result = splitClip(context.project, clip.id, context.params.at as number);
      return {
        summary: `Membagi "${clip.name}" di detik ${zFill(result.at)} menjadi dua klip.`,
        data: { ...result },
        verifications: [
          { kind: 'clip-count', description: 'The split added one clip.', op: 'gte', value: 2 },
          {
            kind: 'clip-property',
            description: 'The right half lasts the expected time.',
            clipId: result.rightId,
            path: 'duration',
            op: 'within',
            value: result.rightDuration,
            tolerance: 0.002,
          },
        ],
      };
    },
  ),

  defineSkill(
    {
      id: 'video.merge',
      name: 'Merge clips',
      category: 'video',
      description: 'Merge two touching clips that use the same asset and speed into one clip.',
      tags: ['merge', 'gabung', 'sambung'],
      parameters: {
        firstClipId: { type: 'clipRef', description: 'The earlier clip.', required: true },
        secondClipId: { type: 'clipRef', description: 'The later clip, touching the first.', required: true },
      },
      output: { describes: 'The merged clip and its duration.', fields: ['clipId', 'duration'] },
      examples: [{ utterance: 'Gabungkan dua klip ini.', params: {} }],
      instructions: 'Only works when the clips touch each other and share the same asset and speed.',
    },
    async (context) => {
      const first = getClip(context.project, context.params.firstClipId as string);
      const second = getClip(context.project, context.params.secondClipId as string);
      const result = mergeClips(context.project, first.id, second.id);
      return {
        summary: `Menggabungkan "${first.name}" dan "${second.name}" menjadi satu klip ${zFill(result.duration)}s.`,
        data: { ...result },
        verifications: [clipVerification(first, 'duration', result.duration, 'within', 0.002)],
      };
    },
  ),

  defineSkill(
    {
      id: 'video.crop',
      name: 'Crop clip',
      category: 'video',
      description: 'Crop the visible area of a clip. Fractions are relative to the frame (0 - 0.45).',
      tags: ['crop', 'potong frame', 'bingkai'],
      parameters: {
        clipId: CLIP_PARAM,
        top: { type: 'number', description: 'Crop from the top, 0 - 0.45.', default: 0, minimum: 0, maximum: 0.45 },
        right: { type: 'number', description: 'Crop from the right, 0 - 0.45.', default: 0, minimum: 0, maximum: 0.45 },
        bottom: { type: 'number', description: 'Crop from the bottom, 0 - 0.45.', default: 0, minimum: 0, maximum: 0.45 },
        left: { type: 'number', description: 'Crop from the left, 0 - 0.45.', default: 0, minimum: 0, maximum: 0.45 },
      },
      output: { describes: 'The new crop rectangle.', fields: ['crop'] },
      examples: [{ utterance: 'Crop sedikit bagian atas.', params: { top: 0.1 } }],
      instructions: 'Use for "crop", "pangkas bingkai". Values are fractions of the frame, not pixels.',
    },
    async (context) => {
      const clip = resolveSingleClip(context, { kinds: ['video'] });
      const result = cropClip(context.project, clip.id, {
        top: context.params.top as number | undefined,
        right: context.params.right as number | undefined,
        bottom: context.params.bottom as number | undefined,
        left: context.params.left as number | undefined,
      } as Partial<Parameters<typeof cropClip>[2]>);
      return {
        summary: `Memotong bingkai "${clip.name}" (atas ${result.crop.top}, bawah ${result.crop.bottom}, kiri ${result.crop.left}, kanan ${result.crop.right}).`,
        data: { crop: result.crop },
        verifications: [
          clipVerification(clip, 'transform.crop.top', result.crop.top, 'within', 0.001),
          clipVerification(clip, 'transform.crop.bottom', result.crop.bottom, 'within', 0.001),
        ],
      };
    },
  ),

  defineSkill(
    {
      id: 'video.resize',
      name: 'Resize frame',
      category: 'video',
      description: 'Change the project frame size and aspect ratio with a standard preset.',
      tags: ['resize', 'ukuran', '9:16', '1:1', 'tiktok'],
      parameters: {
        preset: {
          type: 'enum',
          values: ['9:16', '16:9', '1:1', '4:5'],
          description: 'Frame preset.',
          required: true,
        },
      },
      output: { describes: 'The new frame size.', fields: ['width', 'height', 'aspectRatio'] },
      examples: [{ utterance: 'Ubah ke ukuran TikTok.', params: { preset: '9:16' } }],
      permissions: ['project:read', 'timeline:write'],
      instructions: 'Use for "ubah ukuran", "resize", "buat vertikal".',
    },
    async (context) => {
      const result = setAspectPreset(context.project, context.params.preset as '9:16' | '16:9' | '1:1' | '4:5');
      return {
        summary: `Mengubah ukuran frame ke ${result.width}x${result.height} (${result.aspectRatio}).`,
        data: { ...result },
        verifications: [
          projectVerification('settings.width', result.width),
          projectVerification('settings.height', result.height),
          projectVerification('settings.aspectRatio', result.aspectRatio),
        ],
      };
    },
  ),

  defineSkill(
    {
      id: 'video.rotate',
      name: 'Rotate clip',
      category: 'video',
      description: 'Rotate a clip clockwise by a number of degrees.',
      tags: ['rotate', 'putar'],
      parameters: {
        clipId: CLIP_PARAM,
        degrees: { type: 'number', description: 'Degrees to add, clockwise.', required: true, minimum: -360, maximum: 360 },
      },
      output: { describes: 'The new absolute rotation.', fields: ['rotation'] },
      examples: [{ utterance: 'Putar 90 derajat.', params: { degrees: 90 } }],
      instructions: 'Use for "putar", "rotate". Positive values rotate clockwise.',
    },
    async (context) => {
      const clip = resolveSingleClip(context, { kinds: ['video'] });
      const result = rotateClip(context.project, clip.id, context.params.degrees as number);
      return {
        summary: `Memutar "${clip.name}" ke ${result.rotation}°.`,
        data: { rotation: result.rotation },
        verifications: [clipVerification(clip, 'transform.rotation', result.rotation, 'within', 0.01)],
      };
    },
  ),

  defineSkill(
    {
      id: 'video.flip',
      name: 'Flip clip',
      category: 'video',
      description: 'Mirror a clip horizontally or vertically.',
      tags: ['flip', 'mirror', 'cermin'],
      parameters: {
        clipId: CLIP_PARAM,
        axis: { type: 'enum', values: ['horizontal', 'vertical'], description: 'Mirror axis.', default: 'horizontal' },
      },
      output: { describes: 'The flip state.', fields: ['flipH', 'flipV'] },
      examples: [{ utterance: 'Mirror videonya.', params: { axis: 'horizontal' } }],
      instructions: 'Use for "mirror", "flip", "cermin".',
    },
    async (context) => {
      const clip = resolveSingleClip(context, { kinds: ['video'] });
      const result = flipClip(context.project, clip.id, context.params.axis as 'horizontal' | 'vertical');
      return {
        summary: `Mencerminkan "${clip.name}" secara ${context.params.axis === 'vertical' ? 'vertikal' : 'horizontal'}.`,
        data: { ...result },
        verifications: [
          clipVerification(clip, context.params.axis === 'vertical' ? 'transform.flipV' : 'transform.flipH', true, 'eq'),
        ],
      };
    },
  ),

  defineSkill(
    {
      id: 'video.speed',
      name: 'Change clip speed',
      category: 'video',
      description: 'Set playback speed from 0.1x to 8x. The clip keeps its start and source range.',
      tags: ['speed', 'cepat', 'lambat', 'slowmo', 'timelapse'],
      parameters: {
        clipId: CLIP_PARAM,
        speed: { type: 'number', description: 'Playback rate, 0.1 - 8.', required: true, minimum: 0.1, maximum: 8, unit: 'x' },
      },
      output: { describes: 'New speed and duration.', fields: ['speed', 'duration', 'previousDuration'] },
      examples: [{ utterance: 'Percepat dua kali.', params: { speed: 2 } }],
      instructions: 'Use for "percepat", "perlambat", "speed". Pitch is preserved by default.',
    },
    async (context) => {
      const clip = resolveSingleClip(context, { kinds: ['video'] });
      const result = setSpeed(context.project, clip.id, context.params.speed as number);
      return {
        summary: `Mengubah kecepatan "${clip.name}" menjadi ${result.speed}x (durasi ${zFill(result.duration)}s).`,
        data: { ...result },
        verifications: [
          clipVerification(clip, 'speed', result.speed, 'within', 0.001),
          clipVerification(clip, 'duration', result.duration, 'within', 0.01),
        ],
      };
    },
  ),

  defineSkill(
    {
      id: 'video.slow_motion',
      name: 'Slow motion',
      category: 'video',
      description: 'Slow a clip down and keep the audio pitch natural.',
      tags: ['slowmo', 'slow motion', 'lambat', 'efek lambat'],
      parameters: {
        clipId: CLIP_PARAM,
        speed: { type: 'number', description: 'Target speed, 0.1 - 0.9.', default: 0.5, minimum: 0.1, maximum: 0.9 },
        preservePitch: { type: 'boolean', description: 'Keep the audio pitch natural.', default: true },
      },
      output: { describes: 'Slow motion result.', fields: ['clipId', 'speed', 'duration'] },
      examples: [{ utterance: 'Kasih efek slowmo di bagian ini.', params: { speed: 0.5 } }],
      instructions: 'Use for "slowmo", "slomo", "perlambat". Values above 0.9 are not slow motion; use video.speed instead.',
    },
    async (context) => {
      const clip = resolveSingleClip(context, { kinds: ['video'] });
      clip.preservePitch = context.params.preservePitch !== false;
      const result = setSpeed(context.project, clip.id, context.params.speed as number);
      return {
        summary: `Membuat "${clip.name}" menjadi slow motion ${result.speed}x (durasi ${zFill(result.duration)}s).`,
        data: { clipId: clip.id, speed: result.speed, duration: result.duration, previousDuration: result.previousDuration },
        verifications: [
          clipVerification(clip, 'speed', result.speed, 'within', 0.001),
          clipVerification(clip, 'duration', result.duration, 'within', 0.01),
          clipVerification(clip, 'speed', 0.9, 'lte'),
        ],
      };
    },
  ),

  defineSkill(
    {
      id: 'video.reverse',
      name: 'Reverse clip',
      category: 'video',
      description: 'Play a clip backwards.',
      tags: ['reverse', 'balik', 'mundur'],
      parameters: { clipId: CLIP_PARAM },
      output: { describes: 'Reverse state.', fields: ['reversed'] },
      examples: [{ utterance: 'Balik videonya.', params: {} }],
      instructions: 'Use for "reverse", "balik arah", "putar mundur".',
    },
    async (context) => {
      const clip = resolveSingleClip(context, { kinds: ['video'] });
      const result = reverseClip(context.project, clip.id);
      return {
        summary: result.reversed ? `Membalik "${clip.name}" agar diputar mundur.` : `Mengembalikan arah normal "${clip.name}".`,
        data: { ...result },
        verifications: [clipVerification(clip, 'reversed', result.reversed, 'eq')],
      };
    },
  ),

  defineSkill(
    {
      id: 'video.keyframe',
      name: 'Add keyframe',
      category: 'video',
      description: 'Add an animation keyframe for a property at a time inside the clip.',
      tags: ['keyframe', 'animasi', 'zoom', 'fade'],
      parameters: {
        clipId: CLIP_PARAM,
        property: {
          type: 'enum',
          values: ['opacity', 'scale', 'positionX', 'positionY', 'rotation', 'volume', 'brightness'],
          description: 'Animated property.',
          required: true,
        },
        time: { type: 'number', description: 'Seconds from the clip start.', required: true, minimum: 0, maximum: 3600 },
        value: { type: 'number', description: 'Target value.', required: true, minimum: -100, maximum: 100 },
        easing: { type: 'enum', values: ['linear', 'ease-in', 'ease-out', 'ease-in-out'], description: 'Interpolation.', default: 'ease-in-out' },
      },
      output: { describes: 'The stored keyframe.', fields: ['keyframe', 'count'] },
      examples: [{ utterance: 'Zoom in perlahan.', params: { property: 'scale', time: 2, value: 1.2 } }],
      instructions: 'Use for "animasikan", "zoom", "fade", "gerakkan". Time is relative to the clip.',
    },
    async (context) => {
      const clip = resolveSingleClip(context, { kinds: ['video'] });
      const result = addKeyframe(context.project, clip.id, {
        time: context.params.time as number,
        property: context.params.property as 'opacity',
        value: context.params.value as number,
        easing: context.params.easing as 'linear',
      });
      return {
        summary: `Menambah keyframe ${result.keyframe.property} = ${result.keyframe.value} di ${zFill(result.keyframe.time)}s pada "${clip.name}".`,
        data: { ...result },
        verifications: [
          { kind: 'clip-property', description: 'The clip has a keyframe list.', clipId: clip.id, path: 'keyframes.0', op: 'exists' },
        ],
      };
    },
  ),

  defineSkill(
    {
      id: 'video.mask',
      name: 'Mask clip',
      category: 'video',
      description: 'Add a shape mask to a clip for selective effects.',
      tags: ['mask', 'masking', 'seleksi area'],
      parameters: {
        clipId: CLIP_PARAM,
        type: { type: 'enum', values: ['rectangle', 'ellipse', 'linear'], description: 'Mask shape.', default: 'rectangle' },
        feather: { type: 'number', description: 'Edge softness, 0 - 1.', default: 0.1, minimum: 0, maximum: 1 },
        inverted: { type: 'boolean', description: 'Invert the mask.', default: false },
        x: { type: 'number', description: 'Left, 0 - 1.', default: 0.1, minimum: 0, maximum: 1 },
        y: { type: 'number', description: 'Top, 0 - 1.', default: 0.1, minimum: 0, maximum: 1 },
        width: { type: 'number', description: 'Width, 0 - 1.', default: 0.8, minimum: 0.01, maximum: 1 },
        height: { type: 'number', description: 'Height, 0 - 1.', default: 0.8, minimum: 0.01, maximum: 1 },
      },
      output: { describes: 'The mask that was stored.', fields: ['mask'] },
      examples: [{ utterance: 'Buat mask oval di tengah.', params: { type: 'ellipse', x: 0.2, y: 0.2, width: 0.6, height: 0.6 } }],
      instructions: 'Use for "mask", "masking". The renderer applies the mask.',
    },
    async (context) => {
      const clip = resolveSingleClip(context, { kinds: ['video'] });
      const mask: MaskSpec = {
        type: context.params.type as MaskSpec['type'],
        feather: round(clamp(context.params.feather as number, 0, 1), 3),
        inverted: context.params.inverted === true,
        bounds: {
          x: context.params.x as number,
          y: context.params.y as number,
          width: context.params.width as number,
          height: context.params.height as number,
        },
      };
      const result = setMask(context.project, clip.id, mask);
      return {
        summary: `Menambah mask ${result.mask.type} pada "${clip.name}".`,
        data: { mask: result.mask },
        verifications: [
          { kind: 'clip-property', description: 'The mask is stored on the clip.', clipId: clip.id, path: 'mask.type', op: 'eq', value: mask.type },
        ],
      };
    },
  ),

  defineSkill(
    {
      id: 'video.color_grade',
      name: 'Color grade',
      category: 'video',
      description: 'Adjust brightness, contrast, saturation, temperature, exposure and gamma, or apply a style preset.',
      tags: ['color', 'grade', 'warna', 'cinematic', 'vintage', 'teal orange'],
      parameters: {
        clipIds: CLIP_LIST_PARAM,
        preset: {
          type: 'enum',
          values: ['teal-orange', 'warm', 'cool', 'vintage', 'bw', 'reset'],
          description: 'Optional style preset, applied before the manual values.',
        },
        brightness: { type: 'number', description: '-1 to 1.', minimum: -1, maximum: 1 },
        contrast: { type: 'number', description: '-1 to 1.', minimum: -1, maximum: 1 },
        saturation: { type: 'number', description: '-1 to 1.', minimum: -1, maximum: 1 },
        temperature: { type: 'number', description: '-1 (cool) to 1 (warm).', minimum: -1, maximum: 1 },
        exposure: { type: 'number', description: '-1 to 1.', minimum: -1, maximum: 1 },
        gamma: { type: 'number', description: '0.5 to 3.', minimum: 0.5, maximum: 3 },
      },
      output: { describes: 'The colour values per clip.', fields: ['clips', 'preset'] },
      examples: [{ utterance: 'Buat warnanya lebih cinematic.', params: { preset: 'teal-orange' } }],
      instructions: 'Use for colour questions. "reset" returns the grade to neutral.',
      permissions: ['project:read', 'timeline:write'],
    },
    async (context) => {
      const clips = resolveClips(context, { allWhenMissing: true, kinds: ['video'] });
      const preset = context.params.preset as string | undefined;
      const presetValues: Record<string, Record<string, number>> = {
        'teal-orange': { temperature: 0.12, contrast: 0.15, saturation: -0.05, brightness: -0.02 },
        warm: { temperature: 0.25, saturation: 0.08 },
        cool: { temperature: -0.25, saturation: -0.05 },
        vintage: { saturation: -0.3, contrast: -0.1, temperature: 0.15, gamma: 0.95 },
        bw: { saturation: -1, contrast: 0.12 },
        reset: { brightness: 0, contrast: 0, saturation: 0, temperature: 0, exposure: 0, gamma: 1 },
      };
      const manual: Record<string, number | undefined> = {};
      for (const key of [...COLOR_VALUES, 'gamma'] as const) {
        const value = context.params[key];
        if (typeof value === 'number') manual[key] = value;
      }
      if (preset && !presetValues[preset]) {
        throw new SkillError('INVALID_PARAMETERS', `Unknown preset "${preset}".`, { preset });
      }
      const changes = { ...(preset ? presetValues[preset] : {}), ...manual };
      const applied: Array<{ clipId: string; color: Record<string, number> }> = [];
      for (const clip of clips) {
        const result = setColor(context.project, clip.id, changes);
        applied.push({ clipId: clip.id, color: result.color as unknown as Record<string, number> });
      }
      return {
        summary: `Mengatur warna ${clips.length} klip${preset ? ` (preset ${preset})` : ''}.`,
        data: { clips: applied, preset: preset ?? 'manual' },
        verifications: clips.map((clip) =>
          clipVerification(
            clip,
            'color.saturation',
            (applied.find((entry) => entry.clipId === clip.id)!.color.saturation ?? 0) as number,
            'within',
            0.005,
          ),
        ),
      };
    },
  ),

  ...(['brightness', 'contrast', 'saturation'] as const).map((property) =>
    defineSkill(
      {
        id: `video.${property}`,
        name: `Adjust ${property}`,
        category: 'video',
        description: `Change the ${property} of a clip. Mode "delta" adds to the current value, mode "set" replaces it.`,
        tags: [property, 'terang', 'kontras', 'warna', 'naikin', 'turunin'],
        parameters: {
          clipIds: CLIP_LIST_PARAM,
          value: {
            type: 'number',
            description: 'Delta or absolute value in -1 .. 1.',
            required: true,
            minimum: -2,
            maximum: 2,
          },
          mode: { type: 'enum', values: ['delta', 'set'], description: 'delta (default) or set.', default: 'delta' },
          limit: {
            type: 'number',
            description: 'Maximum absolute value after the change. Default 1.',
            default: 1,
            minimum: 0.05,
            maximum: 2,
          },
        },
        output: { describes: 'Previous and new values per clip.', fields: ['clips', 'property'] },
        examples: [
          { utterance: `Naikin ${property} tapi jangan terlalu ${property === 'brightness' ? 'terang' : 'banyak'}.`, params: { value: 0.1, limit: 0.35 } },
        ],
        instructions: `Use for "${property}" requests, including "naikin/turunin". Respect the user's limit.`,
      },
      async (context) => {
        const clips = resolveClips(context, { allWhenMissing: true, kinds: ['video'] });
        const delta = context.params.value as number;
        const mode = (context.params.mode as string) ?? 'delta';
        const limit = clamp((context.params.limit as number) ?? 1, 0.05, 2);
        const applied: Array<{ clipId: string; before: number; after: number }> = [];
        for (const clip of clips) {
          const before = clip.color[property];
          const target = clamp(mode === 'set' ? delta : before + delta, -limit, limit);
          const result = setColor(context.project, clip.id, { [property]: target });
          applied.push({ clipId: clip.id, before, after: result.color[property] });
        }
        const last = applied[applied.length - 1]!;
        return {
          summary: `Mengubah ${property} ${applied.length} klip dari ${round(last.before, 3)} ke ${round(last.after, 3)}.`,
          data: { clips: applied, property },
          verifications: clips.map((clip) => {
            const entry = applied.find((item) => item.clipId === clip.id)!;
            return clipVerification(clip, `color.${property}`, entry.after, 'within', 0.005);
          }),
        };
      },
    ),
  ),

  defineSkill(
    {
      id: 'video.blur',
      name: 'Blur clip',
      category: 'video',
      description: 'Apply a gaussian blur to a clip. Radius is in pixels relative to a 1080p frame.',
      tags: ['blur', 'buram', 'background blur'],
      parameters: {
        clipId: CLIP_PARAM,
        radius: { type: 'number', description: 'Blur radius, 1 - 100.', default: 12, minimum: 1, maximum: 100, unit: 'px' },
      },
      output: { describes: 'The blur effect.', fields: ['effect'] },
      examples: [{ utterance: 'Blur backgroundnya.', params: { radius: 20 } }],
      instructions: 'Use for "blur", "buram".',
    },
    async (context) => {
      const clip = resolveSingleClip(context, { kinds: ['video'] });
      const radius = round(context.params.radius as number);
      addEffect(context.project, clip.id, 'gaussian-blur', { radius });
      return {
        summary: `Menambah blur ${radius}px pada "${clip.name}".`,
        data: { clipId: clip.id, radius, effect: 'gaussian-blur' },
        verifications: [
          { kind: 'clip-property', description: 'The blur effect is on the clip.', clipId: clip.id, path: 'effects', op: 'contains', value: 'gaussian-blur' },
        ],
      };
    },
  ),

  defineSkill(
    {
      id: 'video.sharpen',
      name: 'Sharpen clip',
      category: 'video',
      description: 'Sharpen a soft clip.',
      tags: ['sharpen', 'tajam'],
      parameters: {
        clipId: CLIP_PARAM,
        amount: { type: 'number', description: 'Sharpen strength, 0 - 1.', default: 0.4, minimum: 0, maximum: 1 },
      },
      output: { describes: 'The sharpen effect.', fields: ['effect', 'amount'] },
      examples: [{ utterance: 'Bikin lebih tajam.', params: { amount: 0.5 } }],
      instructions: 'Use for "tajam", "sharpen", "nambah detail".',
    },
    async (context) => {
      const clip = resolveSingleClip(context, { kinds: ['video'] });
      const amount = round(clamp(context.params.amount as number, 0, 1), 3);
      addEffect(context.project, clip.id, 'unsharp-mask', { amount, radius: 1.5 });
      return {
        summary: `Menambah ketajaman ${amount} pada "${clip.name}".`,
        data: { clipId: clip.id, effect: 'unsharp-mask', amount },
        verifications: [
          { kind: 'clip-property', description: 'The sharpen effect is on the clip.', clipId: clip.id, path: 'effects', op: 'contains', value: 'unsharp-mask' },
        ],
      };
    },
  ),

  defineSkill(
    {
      id: 'video.effect',
      name: 'Add video effect',
      category: 'video',
      description: 'Add a named visual effect (vignette, film grain, glitch, VHS, glow, light leak, shake, letterbox).',
      tags: ['effect', 'efek', 'glitch', 'vhs', 'glow', 'vignette'],
      parameters: {
        clipId: CLIP_PARAM,
        type: {
          type: 'enum',
          values: ['vignette', 'film-grain', 'glitch', 'vhs', 'glow', 'light-leak', 'shake', 'letterbox', 'chromatic-aberration'],
          description: 'Effect name.',
          required: true,
        },
        intensity: { type: 'number', description: '0 - 1.', default: 0.5, minimum: 0, maximum: 1 },
      },
      output: { describes: 'The effect that was added.', fields: ['type', 'intensity'] },
      examples: [{ utterance: 'Kasih efek VHS.', params: { type: 'vhs', intensity: 0.6 } }],
      instructions: 'Use when the user names a visual effect. The renderer implements each effect.',
    },
    async (context) => {
      const clip = resolveSingleClip(context, { kinds: ['video'] });
      const type = context.params.type as string;
      const intensity = round(clamp(context.params.intensity as number, 0, 1), 3);
      addEffect(context.project, clip.id, type, { intensity });
      return {
        summary: `Menambah efek ${type} (${intensity}) pada "${clip.name}".`,
        data: { clipId: clip.id, type, intensity },
        verifications: [
          { kind: 'clip-property', description: `Effect ${type} is on the clip.`, clipId: clip.id, path: 'effects', op: 'contains', value: type },
        ],
      };
    },
  ),

  defineSkill(
    {
      id: 'video.transition',
      name: 'Set transition',
      category: 'video',
      description: 'Set the incoming or outgoing transition of a clip.',
      tags: ['transition', 'transisi', 'crossfade', 'halus', 'smooth'],
      parameters: {
        clipId: CLIP_PARAM,
        edge: { type: 'enum', values: ['in', 'out'], description: 'Which side of the clip.', default: 'in' },
        type: {
          type: 'enum',
          values: ['crossfade', 'fade-to-black', 'dip-to-white', 'wipe-left', 'wipe-right', 'zoom', 'slide-up', 'dissolve'],
          description: 'Transition style.',
          required: true,
        },
        duration: { type: 'number', description: 'Seconds, max 5 and max one third of the clip.', required: true, minimum: 0.1, maximum: 5 },
        easing: { type: 'enum', values: ['linear', 'ease-in', 'ease-out', 'ease-in-out'], description: 'Curve.', default: 'ease-in-out' },
      },
      output: { describes: 'The stored transition.', fields: ['edge', 'transition'] },
      examples: [{ utterance: 'Bikin transisinya lebih halus.', params: { type: 'crossfade', duration: 1 } }],
      instructions: 'Use for "transisi", "transition". Longer duration and crossfade read as smoother.',
    },
    async (context) => {
      const clip = resolveSingleClip(context, { kinds: ['video'] });
      const result = setTransition(
        context.project,
        clip.id,
        context.params.edge as 'in' | 'out',
        {
          type: context.params.type as string,
          duration: context.params.duration as number,
          easing: context.params.easing as 'ease-in-out',
        },
      );
      return {
        summary: `Mengatur transisi ${result.edge} "${clip.name}" ke ${result.transition.type} ${zFill(result.transition.duration)}s.`,
        data: { ...result },
        verifications: [
          clipVerification(
            clip,
            result.edge === 'in' ? 'transitionIn.duration' : 'transitionOut.duration',
            result.transition.duration,
            'within',
            0.001,
          ),
        ],
      };
    },
  ),

  defineSkill(
    {
      id: 'video.cinematic_edit',
      name: 'Cinematic edit',
      category: 'video',
      description: 'Apply a cinematic look: film grade, vignette, film grain, soft crossfades, 24 fps and optional letterbox.',
      tags: ['cinematic', 'film', 'bioskop', 'sinematik'],
      parameters: {
        intensity: { type: 'number', description: '0 - 1 strength.', default: 0.8, minimum: 0, maximum: 1 },
        letterbox: { type: 'boolean', description: 'Add a 2.39:1 letterbox overlay.', default: false },
      },
      output: { describes: 'What the preset changed.', fields: ['preset', 'affected', 'notes'] },
      examples: [{ utterance: 'Bikin video ini lebih cinematic.', params: { intensity: 0.8 } }],
      instructions: 'Use for "cinematic", "film look", "sinematik". This changes colour, effects, transitions and fps.',
    },
    async (context) => {
      const result = applyCinematicPreset(context.project, {
        intensity: context.params.intensity as number,
        letterbox: context.params.letterbox === true,
      });
      const verifications = [projectVerification('settings.fps', 24)];
      if (result.affected[0]) {
        verifications.push({
          kind: 'clip-property' as const,
          description: 'The first clip has a cinematic grade.',
          clipId: result.affected[0],
          path: 'color.contrast',
          op: 'gt' as const,
          value: 0,
        });
      }
      return {
        summary: `Menerapkan gaya cinematic pada ${result.affected.length} klip dan menetapkan 24 fps.`,
        data: { ...result },
        verifications,
      };
    },
  ),

  defineSkill(
    {
      id: 'video.close_gaps',
      name: 'Close gaps',
      category: 'video',
      description: 'Remove empty spaces between clips on one track or on all tracks.',
      tags: ['rapatkan', 'gap', 'celah', 'close gap'],
      parameters: {
        trackId: { type: 'trackRef', description: 'Track to close. Default: every track.', required: false },
      },
      output: { describes: 'How many clips moved.', fields: ['moved'] },
      examples: [{ utterance: 'Rapatkan klipnya.', params: {} }],
      instructions: 'Use for "rapatkan", "hilangkan celah".',
    },
    async (context) => {
      const result = closeGaps(context.project, context.params.trackId as string | undefined);
      const moved = result.shifts.length;
      return {
        summary: moved === 0 ? 'Tidak ada celah yang perlu ditutup.' : `Menutup ${moved} celah pada timeline.`,
        data: { moved, shifts: result.shifts },
        verifications: [
          { kind: 'data-field', description: 'The gap report is present.', path: 'moved', op: 'exists' },
        ],
      };
    },
  ),

  defineSkill(
    {
      id: 'video.move_clip',
      name: 'Move clip',
      category: 'video',
      description: 'Move a clip to a new start time on its track.',
      tags: ['pindah', 'move', 'geser', 'timeline'],
      parameters: {
        clipId: CLIP_PARAM,
        start: { type: 'number', description: 'New start in seconds.', required: true, minimum: 0, maximum: 24 * 3600 },
      },
      output: { describes: 'New clip start.', fields: ['clipId', 'start'] },
      examples: [{ utterance: 'Geser klip ke detik 10.', params: { start: 10 } }],
      instructions: 'Use for "geser", "pindah klip", "move".',
    },
    async (context) => {
      const clip = resolveSingleClip(context, { kinds: ['video'] });
      const result = moveClip(context.project, clip.id, context.params.start as number);
      return {
        summary: `Memindahkan "${clip.name}" ke detik ${zFill(result.start)}.`,
        data: { ...result },
        verifications: [clipVerification(clip, 'start', result.start, 'within', 0.002)],
      };
    },
  ),

  defineSkill(
    {
      id: 'video.duplicate_clip',
      name: 'Duplicate clip',
      category: 'video',
      description: 'Copy a clip and place the copy after it.',
      tags: ['duplikat', 'copy', 'duplicate'],
      parameters: {
        clipId: CLIP_PARAM,
        offset: { type: 'number', description: 'Gap before the copy in seconds.', default: 0, minimum: 0, maximum: 600 },
      },
      output: { describes: 'The new clip.', fields: ['id', 'start'] },
      examples: [{ utterance: 'Duplikat klip ini.', params: {} }],
      instructions: 'Use for "duplikat", "copy klip".',
    },
    async (context) => {
      const clip = resolveSingleClip(context, { kinds: ['video'] });
      const before = allClips(context.project).length;
      const copy = duplicateClip(context.project, clip.id, context.params.offset as number);
      return {
        summary: `Menduplikasi "${clip.name}" menjadi klip baru di detik ${zFill(copy.start)}.`,
        data: { id: copy.id, start: copy.start, sourceClipId: clip.id },
        verifications: [
          { kind: 'clip-count', description: 'The project gained one clip.', op: 'eq', value: before + 1 },
          {
            kind: 'clip-property',
            description: 'The copy starts where it was placed.',
            clipId: copy.id,
            path: 'start',
            op: 'within',
            value: copy.start,
            tolerance: 0.002,
          },
        ],
      };
    },
  ),

  defineSkill(
    {
      id: 'video.clip_delete',
      name: 'Delete clip',
      category: 'video',
      description: 'Delete a clip from the timeline. This needs user approval.',
      tags: ['hapus', 'delete', 'buang klip'],
      parameters: { clipId: CLIP_PARAM },
      output: { describes: 'The deleted clip.', fields: ['trackId', 'name'] },
      examples: [{ utterance: 'Hapus klip ini.', params: {} }],
      instructions: 'Use only when the user asks to delete a clip. Media files are never deleted, only the timeline clip.',
      permissions: ['project:read', 'timeline:write'],
      requiresApproval: true,
    },
    async (context) => {
      const clip = resolveSingleClip(context, { kinds: ['video'] });
      const id = clip.id;
      const before = allClips(context.project).length;
      const result = removeClip(context.project, clip.id);
      return {
        summary: `Menghapus klip "${result.name}" dari timeline. File media tetap ada.`,
        data: { ...result, deletedClipId: id },
        verifications: [
          { kind: 'clip-count', description: 'One clip was removed.', op: 'eq', value: before - 1 },
        ],
      };
    },
  ),

  defineSkill(
    {
      id: 'video.add_clip',
      name: 'Add clip from asset',
      category: 'video',
      description: 'Place a media asset on the timeline at a start time.',
      tags: ['tambah klip', 'add clip', 'insert media'],
      parameters: {
        assetId: { type: 'string', description: 'Asset id already imported in the project.', required: true },
        start: { type: 'number', description: 'Timeline start in seconds.', default: 0, minimum: 0, maximum: 24 * 3600 },
        duration: { type: 'number', description: 'Length in seconds. Default: the rest of the asset.', minimum: 0.05, maximum: 24 * 3600 },
        inPoint: { type: 'number', description: 'Offset inside the asset.', default: 0, minimum: 0, maximum: 24 * 3600 },
        trackId: { type: 'trackRef', description: 'Target track.', required: false },
      },
      output: { describes: 'The new clip.', fields: ['id', 'start', 'duration'] },
      examples: [{ utterance: 'Tambah klip ini ke timeline.', params: { assetId: 'asset-1' } }],
      instructions: 'Use when the user imports or inserts media. The asset must be registered first.',
      permissions: ['project:read', 'timeline:write', 'media:read'],
    },
    async (context) => {
      const before = allClips(context.project).length;
      const clip = addClip(context.project, {
        assetId: context.params.assetId as string,
        ...(context.params.start !== undefined ? { start: context.params.start as number } : {}),
        ...(context.params.duration !== undefined ? { duration: context.params.duration as number } : {}),
        ...(context.params.inPoint !== undefined ? { inPoint: context.params.inPoint as number } : {}),
        ...(context.params.trackId ? { trackId: context.params.trackId as string } : {}),
      });
      return {
        summary: `Menambah "${clip.name}" ke timeline di detik ${zFill(clip.start)} (${zFill(clip.duration)}s).`,
        data: { id: clip.id, start: clip.start, duration: clip.duration },
        verifications: [
          { kind: 'clip-count', description: 'One more clip is on the timeline.', op: 'eq', value: before + 1 },
          clipVerification(clip, 'duration', clip.duration, 'within', 0.002),
        ],
      };
    },
  ),
];

export type VideoSkillClip = Clip;
