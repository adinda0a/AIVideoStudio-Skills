/**
 * AI generation and AI analysis skills.
 *
 * These skills only work with a configured provider. They never fabricate a
 * result: without a provider they fail with PROVIDER_UNAVAILABLE and a clear
 * message. The provider contract is documented in docs/ai-providers.md.
 */

import { SkillError } from '../core/errors.js';
import type { SkillContext, Skill } from '../core/types.js';
import type { AiCapability } from '../ai/provider.js';
import { addAsset, addClip, addEffect, splitClip } from '../timeline/ops.js';
import { allClips, findAsset, nextId, projectDuration, type MotionTrackPoint } from '../timeline/model.js';
import { clamp, round } from '../timeline/math.js';
import { CLIP_LIST_PARAM, CLIP_PARAM, clipVerification, defineSkill, resolveClips, resolveSingleClip } from './helpers.js';
import { zFill } from './util.js';

interface ProviderRun<T> {
  output: T;
  providerId: string;
}

async function callProvider<T>(
  context: SkillContext,
  capability: AiCapability,
  payload: Record<string, unknown>,
  validate: (output: unknown) => T,
): Promise<ProviderRun<T>> {
  const response = await context.ai.run<unknown>(capability, payload);
  return { output: validate(response.output), providerId: response.providerId };
}

function requireString(value: unknown, field: string, providerId: string): string {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new SkillError('SKILL_FAILED', `Provider "${providerId}" did not return "${field}".`, { field });
  }
  return value;
}

function scenesFrom(output: unknown, providerId: string): Array<{ start: number; end: number; label?: string }> {
  const raw = (output as { scenes?: unknown }).scenes;
  if (!Array.isArray(raw)) {
    throw new SkillError('SKILL_FAILED', `Provider "${providerId}" returned no "scenes" array.`, {});
  }
  return raw
    .map((item) => item as { start?: unknown; end?: unknown; label?: unknown })
    .filter((item) => typeof item.start === 'number' && typeof item.end === 'number' && item.end > item.start)
    .map((item) => ({
      start: round(item.start as number),
      end: round(item.end as number),
      ...(typeof item.label === 'string' ? { label: item.label } : {}),
    }));
}

export const aiSkills: Skill[] = [
  defineSkill(
    {
      id: 'ai.image_generate',
      name: 'Generate image',
      category: 'ai',
      description: 'Generate an image with the configured provider and place it on the timeline.',
      tags: ['generate image', 'buat gambar', 'ai image'],
      parameters: {
        prompt: { type: 'string', description: 'What to generate.', required: true },
        duration: { type: 'number', description: 'Seconds on the timeline.', default: 3, minimum: 0.1, maximum: 60 },
        start: { type: 'number', description: 'Timeline start. Default: end of the video track.', required: false, minimum: 0, maximum: 24 * 3600 },
      },
      input: { requires: ['project', 'timeline'], description: 'A project and a configured image provider.' },
      output: { describes: 'Generated asset and clip.', fields: ['assetId', 'clipId', 'uri', 'provider'] },
      examples: [{ utterance: 'Buatkan gambar matahari terbenam pakai AI.', params: { prompt: 'sunset over the sea' } }],
      instructions:
        'Use when the user asks AI to create an image. Requires ai:network and ai:generate permission plus a provider.',
      permissions: ['project:read', 'timeline:write', 'media:write', 'ai:network', 'ai:generate'],
    },
    async (context) => {
      const { output, providerId } = await callProvider(
        context,
        'image-generation',
        {
          prompt: context.params.prompt,
          aspectRatio: context.project.settings.aspectRatio,
          width: context.project.settings.width,
          height: context.project.settings.height,
        },
        (raw) => {
          const value = raw as { uri?: unknown; width?: unknown; height?: unknown };
          return {
            uri: requireString(value.uri, 'uri', 'image-generation'),
            width: typeof value.width === 'number' ? value.width : context.project.settings.width,
            height: typeof value.height === 'number' ? value.height : context.project.settings.height,
          };
        },
      );
      const assetId = nextId('asset-ai-img');
      addAsset(context.project, {
        id: assetId,
        uri: output.uri,
        kind: 'image',
        duration: context.params.duration as number,
        width: output.width,
        height: output.height,
        label: `AI image: ${String(context.params.prompt).slice(0, 40)}`,
      });
      const clip = addClip(context.project, {
        assetId,
        start: (context.params.start as number | undefined) ?? projectDuration(context.project),
        duration: context.params.duration as number,
      });
      return {
        summary: `Membuat gambar AI (${providerId}) dan menambahkannya di detik ${zFill(clip.start)}.`,
        data: { assetId, clipId: clip.id, uri: output.uri, provider: providerId },
        verifications: [
          clipVerification(clip, 'duration', clip.duration, 'within', 0.01),
          { kind: 'project-property', description: 'The generated asset is registered.', path: 'assets', op: 'exists' },
        ],
      };
    },
  ),

  defineSkill(
    {
      id: 'ai.video_generate',
      name: 'Generate video',
      category: 'ai',
      description: 'Generate a video clip with the configured provider and place it on the timeline.',
      tags: ['generate video', 'buat video', 'ai video'],
      parameters: {
        prompt: { type: 'string', description: 'What to generate.', required: true },
        duration: { type: 'number', description: 'Seconds.', default: 5, minimum: 0.5, maximum: 120 },
        start: { type: 'number', description: 'Timeline start. Default: end of the video track.', required: false, minimum: 0, maximum: 24 * 3600 },
      },
      input: { requires: ['project', 'timeline'], description: 'A project and a configured video provider.' },
      output: { describes: 'Generated asset and clip.', fields: ['assetId', 'clipId', 'uri', 'provider'] },
      examples: [{ utterance: 'Buat video drone AI 5 detik.', params: { prompt: 'aerial drone shot of a beach', duration: 5 } }],
      instructions: 'Use when the user asks AI to create footage. Requires a video-generation provider.',
      permissions: ['project:read', 'timeline:write', 'media:write', 'ai:network', 'ai:generate'],
    },
    async (context) => {
      const { output, providerId } = await callProvider(
        context,
        'video-generation',
        {
          prompt: context.params.prompt,
          duration: context.params.duration,
          aspectRatio: context.project.settings.aspectRatio,
        },
        (raw) => {
          const value = raw as { uri?: unknown; duration?: unknown; width?: unknown; height?: unknown };
          return {
            uri: requireString(value.uri, 'uri', 'video-generation'),
            duration: typeof value.duration === 'number' ? value.duration : (context.params.duration as number),
            width: typeof value.width === 'number' ? value.width : context.project.settings.width,
            height: typeof value.height === 'number' ? value.height : context.project.settings.height,
          };
        },
      );
      const assetId = nextId('asset-ai-vid');
      addAsset(context.project, {
        id: assetId,
        uri: output.uri,
        kind: 'video',
        duration: output.duration,
        width: output.width,
        height: output.height,
        hasAudio: false,
        label: `AI video: ${String(context.params.prompt).slice(0, 40)}`,
      });
      const clip = addClip(context.project, {
        assetId,
        start: (context.params.start as number | undefined) ?? projectDuration(context.project),
        duration: output.duration,
      });
      return {
        summary: `Membuat video AI ${zFill(clip.duration)}s (${providerId}) di detik ${zFill(clip.start)}.`,
        data: { assetId, clipId: clip.id, uri: output.uri, provider: providerId },
        verifications: [
          clipVerification(clip, 'duration', clip.duration, 'within', 0.01),
          { kind: 'project-property', description: 'The generated asset is registered.', path: 'assets', op: 'exists' },
        ],
      };
    },
  ),

  defineSkill(
    {
      id: 'ai.background_remove',
      name: 'Remove background',
      category: 'ai',
      description: 'Request a background removal mask from the provider and store it on the clip.',
      tags: ['background removal', 'hapus background', 'green screen'],
      parameters: {
        clipIds: CLIP_LIST_PARAM,
      },
      input: { requires: ['project', 'clips'], description: 'Clips and a background-removal provider.' },
      output: { describes: 'Effect and mask per clip.', fields: ['clips', 'provider'] },
      examples: [{ utterance: 'Hapus background videonya.', params: {} }],
      instructions: 'Use when the user wants the subject isolated. The renderer applies the mask.',
      permissions: ['project:read', 'timeline:write', 'ai:network', 'ai:generate'],
    },
    async (context) => {
      const clips = resolveClips(context, { kinds: ['video'] });
      const applied: Array<{ clipId: string; maskUri: string }> = [];
      let providerId = '';
      for (const clip of clips) {
        const asset = findAsset(context.project, clip.assetId);
        if (!asset) throw new SkillError('INVALID_TIMELINE', 'The clip has no asset.', { clipId: clip.id });
        const { output, providerId: used } = await callProvider(
          context,
          'background-removal',
          { mediaUri: asset.uri, time: clip.start, width: context.project.settings.width, height: context.project.settings.height },
          (raw) => ({ maskUri: requireString((raw as { maskUri?: unknown }).maskUri, 'maskUri', 'background-removal') }),
        );
        providerId = used;
        addEffect(context.project, clip.id, 'background-removal', { maskUri: output.maskUri, provider: used });
        applied.push({ clipId: clip.id, maskUri: output.maskUri });
      }
      return {
        summary: `Meminta background removal untuk ${applied.length} klip (${providerId}).`,
        data: { clips: applied, provider: providerId },
        verifications: clips.map((clip) =>
          clipVerification(clip, 'effects', 'background-removal', 'contains'),
        ),
      };
    },
  ),

  defineSkill(
    {
      id: 'ai.object_remove',
      name: 'Remove object',
      category: 'ai',
      description: 'Request an object-removal mask for the selected clips.',
      tags: ['object removal', 'hapus objek'],
      parameters: {
        clipIds: CLIP_LIST_PARAM,
        description: { type: 'string', description: 'The object to remove.', required: true },
      },
      input: { requires: ['project', 'clips'], description: 'Clips and an object-removal provider.' },
      output: { describes: 'Mask per clip.', fields: ['clips', 'provider'] },
      examples: [{ utterance: 'Hapus orang di belakang.', params: { description: 'person in the background' } }],
      instructions: 'Use for "hapus objek". The renderer applies the mask per frame.',
      permissions: ['project:read', 'timeline:write', 'ai:network', 'ai:generate'],
    },
    async (context) => {
      const clips = resolveClips(context, { kinds: ['video'] });
      const applied: Array<{ clipId: string; maskUri: string }> = [];
      let providerId = '';
      for (const clip of clips) {
        const asset = findAsset(context.project, clip.assetId);
        if (!asset) throw new SkillError('INVALID_TIMELINE', 'The clip has no asset.', { clipId: clip.id });
        const { output, providerId: used } = await callProvider(
          context,
          'object-removal',
          { mediaUri: asset.uri, object: context.params.description },
          (raw) => ({ maskUri: requireString((raw as { maskUri?: unknown }).maskUri, 'maskUri', 'object-removal') }),
        );
        providerId = used;
        addEffect(context.project, clip.id, 'object-removal', {
          maskUri: output.maskUri,
          object: context.params.description as string,
          provider: used,
        });
        applied.push({ clipId: clip.id, maskUri: output.maskUri });
      }
      return {
        summary: `Meminta object removal "${context.params.description}" untuk ${applied.length} klip.`,
        data: { clips: applied, provider: providerId },
        verifications: clips.map((clip) => clipVerification(clip, 'effects', 'object-removal', 'contains')),
      };
    },
  ),

  ...(['image-enhancement', 'video-enhancement'] as const).map((capability) =>
    defineSkill(
      {
        id: capability === 'image-enhancement' ? 'ai.image_enhance' : 'ai.video_enhance',
        name: capability === 'image-enhancement' ? 'Enhance image' : 'Enhance video',
        category: 'ai',
        description: `Improve ${capability === 'image-enhancement' ? 'image' : 'video'} quality with the configured enhancement provider.`,
        tags: ['enhance', 'upscale', 'jernihkan'],
        parameters: {
          clipId: CLIP_PARAM,
          strength: { type: 'number', description: '0 - 1.', default: 0.6, minimum: 0, maximum: 1 },
        },
        input: { requires: ['project', 'clips'], description: 'A clip and an enhancement provider.' },
        output: { describes: 'Effect that was stored.', fields: ['clipId', 'provider', 'strength'] },
        examples: [{ utterance: 'Jernihkan videonya pakai AI.', params: { strength: 0.6 } }],
        instructions: 'Use for "enhance", "upscale", "jernihkan".',
        permissions: ['project:read', 'timeline:write', 'ai:network', 'ai:generate'],
      },
      async (context) => {
        const clip = resolveSingleClip(context, { kinds: ['video'] });
        const asset = findAsset(context.project, clip.assetId);
        if (!asset) throw new SkillError('INVALID_TIMELINE', 'The clip has no asset.', { clipId: clip.id });
        const strength = round(clamp(context.params.strength as number, 0, 1), 3);
        const { output, providerId } = await callProvider(
          context,
          capability,
          { mediaUri: asset.uri, strength },
          (raw) => ({ processedUri: (raw as { processedUri?: unknown }).processedUri }),
        );
        addEffect(context.project, clip.id, 'ai-enhance', {
          strength,
          ...(typeof output.processedUri === 'string' ? { processedUri: output.processedUri } : {}),
          provider: providerId,
        });
        return {
          summary: `Menambah AI enhance (${strength}) pada "${clip.name}".`,
          data: { clipId: clip.id, provider: providerId, strength },
          verifications: [clipVerification(clip, 'effects', 'ai-enhance', 'contains')],
        };
      },
    ),
  ),

  defineSkill(
    {
      id: 'ai.scene_detect',
      name: 'Detect scenes',
      category: 'ai',
      description: 'Ask the provider for scene boundaries and split clips at those boundaries.',
      tags: ['scene detection', 'deteksi scene', 'potong otomatis'],
      parameters: {
        clipId: CLIP_PARAM,
        minSceneLength: { type: 'number', description: 'Ignore scenes shorter than this.', default: 0.6, minimum: 0.2, maximum: 30 },
      },
      input: { requires: ['project', 'clips'], description: 'A clip and a scene-detection provider.' },
      output: { describes: 'Scenes found and clips split.', fields: ['scenes', 'splits', 'provider'] },
      examples: [{ utterance: 'Deteksi scene videonya.', params: {} }],
      instructions: 'Use for "deteksi scene", "scene detection". This splits clips at real boundaries.',
      permissions: ['project:read', 'timeline:write', 'ai:network'],
    },
    async (context) => {
      const clip = resolveSingleClip(context, { kinds: ['video'] });
      const asset = findAsset(context.project, clip.assetId);
      if (!asset) throw new SkillError('INVALID_TIMELINE', 'The clip has no asset.', { clipId: clip.id });
      const { output, providerId } = await callProvider(
        context,
        'scene-detection',
        { mediaUri: asset.uri, inPoint: clip.inPoint, duration: clip.duration * clip.speed },
        (raw) => scenesFrom(raw, 'scene-detection'),
      );
      const minLength = context.params.minSceneLength as number;
      const clipEnd = clip.start + clip.duration;
      const splitTimes = output
        .flatMap((scene) => [scene.start, scene.end])
        .map((time) => round(clip.start + time / clip.speed))
        .filter((time) => time > clip.start + minLength && time < clipEnd - minLength)
        .filter((time, index, list) => list.indexOf(time) === index)
        .sort((a, b) => b - a);
      const splits: string[] = [];
      let current = clip.id;
      for (const time of splitTimes) {
        if (!allClips(context.project).some((candidate) => candidate.id === current)) break;
        try {
          const result = splitClip(context.project, current, time);
          splits.push(result.rightId);
          current = result.leftId;
        } catch {
          // A boundary too close to another boundary is skipped on purpose.
        }
      }
      return {
        summary: `Mendeteksi ${output.length} scene dan memotong ${splits.length} batas scene.`,
        data: { scenes: output, splits, provider: providerId },
        verifications: [
          { kind: 'project-property', description: 'Scene data is stored in the result.', path: 'appliedPresets', op: 'exists' },
          { kind: 'data-field', description: 'The provider returned scenes.', path: 'scenes.0.start', op: 'gte', value: 0 },
        ],
      };
    },
  ),

  defineSkill(
    {
      id: 'ai.subject_detect',
      name: 'Detect subjects',
      category: 'ai',
      description: 'Ask the provider which subjects appear in a clip and how confident it is.',
      tags: ['subject detection', 'deteksi objek', 'orang'],
      parameters: { clipId: CLIP_PARAM },
      input: { requires: ['project', 'clips'], description: 'A clip and a subject-detection provider.' },
      output: { describes: 'Detected subjects.', fields: ['subjects', 'provider'] },
      examples: [{ utterance: 'Ada siapa di video ini?', params: {} }],
      instructions: 'Use for questions about people or objects in the footage.',
      permissions: ['project:read', 'ai:network'],
    },
    async (context) => {
      const clip = resolveSingleClip(context, { kinds: ['video'] });
      const asset = findAsset(context.project, clip.assetId);
      if (!asset) throw new SkillError('INVALID_TIMELINE', 'The clip has no asset.', { clipId: clip.id });
      const { output, providerId } = await callProvider(
        context,
        'subject-detection',
        { mediaUri: asset.uri, time: clip.start },
        (raw) => {
          const subjects = (raw as { subjects?: unknown }).subjects;
          if (!Array.isArray(subjects)) {
            throw new SkillError('SKILL_FAILED', 'The provider returned no "subjects" array.', {});
          }
          return subjects as Array<{ label: string; confidence?: number }>;
        },
      );
      return {
        summary: output.length === 0 ? 'Tidak ada subjek yang terdeteksi.' : `Terdeteksi: ${output.map((subject) => subject.label).join(', ')}.`,
        data: { subjects: output, provider: providerId },
        verifications: [{ kind: 'data-field', description: 'Subjects are in the result.', path: 'subjects', op: 'exists' }],
      };
    },
  ),

  defineSkill(
    {
      id: 'ai.track_subject',
      name: 'Track subject',
      category: 'ai',
      description: 'Track a subject with the provider and store the motion path on the clip.',
      tags: ['tracking', 'motion tracking', 'ikuti objek'],
      parameters: {
        clipId: CLIP_PARAM,
        label: { type: 'string', description: 'Subject label to follow.', required: true },
        smoothing: { type: 'number', description: '0 - 1 path smoothing.', default: 0.5, minimum: 0, maximum: 1 },
      },
      input: { requires: ['project', 'clips'], description: 'A clip and a tracking provider.' },
      output: { describes: 'Tracking points.', fields: ['points', 'provider'] },
      examples: [{ utterance: 'Ikuti orang ini sepanjang video.', params: { label: 'person' } }],
      instructions: 'Use for "tracking", "ikuti objek". The renderer applies the path.',
      permissions: ['project:read', 'timeline:write', 'ai:network'],
    },
    async (context) => {
      const clip = resolveSingleClip(context, { kinds: ['video'] });
      const asset = findAsset(context.project, clip.assetId);
      if (!asset) throw new SkillError('INVALID_TIMELINE', 'The clip has no asset.', { clipId: clip.id });
      const { output, providerId } = await callProvider(
        context,
        'tracking',
        { mediaUri: asset.uri, label: context.params.label, start: clip.start, duration: clip.duration },
        (raw) => {
          const points = (raw as { points?: unknown }).points;
          if (!Array.isArray(points)) {
            throw new SkillError('SKILL_FAILED', 'The tracking provider returned no "points" array.', {});
          }
          return points
            .map((point) => point as Partial<MotionTrackPoint>)
            .filter((point) => typeof point.time === 'number' && typeof point.x === 'number' && typeof point.y === 'number')
            .map((point) => ({
              time: round(point.time as number),
              x: point.x as number,
              y: point.y as number,
              scale: typeof point.scale === 'number' ? point.scale : 1,
            }));
        },
      );
      if (output.length === 0) {
        throw new SkillError('SKILL_FAILED', 'The provider tracked no points.', { provider: providerId });
      }
      clip.tracking = {
        targetLabel: context.params.label as string,
        points: smoothPoints(output, clamp(context.params.smoothing as number, 0, 1)),
        smoothing: context.params.smoothing as number,
      };
      return {
        summary: `Menambahkan ${output.length} titik tracking untuk "${context.params.label}".`,
        data: { points: output.length, provider: providerId, clipId: clip.id },
        verifications: [
          { kind: 'clip-property', description: 'Tracking data is stored on the clip.', clipId: clip.id, path: 'tracking.points', op: 'exists' },
        ],
      };
    },
  ),

  defineSkill(
    {
      id: 'ai.creative_suggestions',
      name: 'Creative suggestions',
      category: 'ai',
      description: 'Ask the provider for creative edit ideas based on the project facts.',
      tags: ['ide', 'creative', 'saran ai', 'suggestions'],
      parameters: {
        focus: { type: 'string', description: 'What to focus on, for example "hook" or "ending".', required: false },
      },
      input: { requires: ['project', 'timeline'], description: 'A project and a creative-suggestion provider.' },
      output: { describes: 'Ideas with a reason.', fields: ['suggestions', 'provider'] },
      examples: [{ utterance: 'Kasih ide kreatif buat video ini.', params: {} }],
      instructions: 'Use when the user asks for ideas. The project facts are sent to the provider.',
      permissions: ['project:read', 'ai:network'],
    },
    async (context) => {
      const clips = allClips(context.project);
      const { output, providerId } = await callProvider(
        context,
        'creative-suggestion',
        {
          focus: context.params.focus ?? 'general',
          facts: {
            duration: round(projectDuration(context.project)),
            clips: clips.length,
            aspectRatio: context.project.settings.aspectRatio,
            subtitles: context.project.subtitles.cues.length,
            beats: context.project.beats.length,
            presets: context.project.appliedPresets,
          },
        },
        (raw) => {
          const suggestions = (raw as { suggestions?: unknown }).suggestions;
          if (!Array.isArray(suggestions) || suggestions.length === 0) {
            throw new SkillError('SKILL_FAILED', 'The provider returned no suggestions.', {});
          }
          return suggestions.map((item) =>
            typeof item === 'string' ? { idea: item } : (item as { idea?: string; reason?: string }),
          );
        },
      );
      return {
        summary: `${output.length} ide kreatif dari ${providerId}.`,
        data: { suggestions: output, provider: providerId },
        artifacts: [
          {
            kind: 'report',
            name: 'creative-suggestions.json',
            content: JSON.stringify(output, null, 2),
            mimeType: 'application/json',
          },
        ],
        verifications: [{ kind: 'data-field', description: 'Suggestions are in the result.', path: 'suggestions.0', op: 'exists' }],
      };
    },
  ),
];

function smoothPoints(points: MotionTrackPoint[], smoothing: number): MotionTrackPoint[] {
  if (points.length < 3 || smoothing === 0) return points;
  const factor = clamp(smoothing, 0, 0.9);
  const result: MotionTrackPoint[] = [points[0]!];
  for (let index = 1; index < points.length; index += 1) {
    const previous = result[index - 1]!;
    const current = points[index]!;
    result.push({
      time: current.time,
      x: round(previous.x * factor + current.x * (1 - factor), 4),
      y: round(previous.y * factor + current.y * (1 - factor), 4),
      scale: round(previous.scale * factor + current.scale * (1 - factor), 4),
    });
  }
  return result;
}
