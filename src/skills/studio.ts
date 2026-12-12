/**
 * Studio skills: real provider generation that lands in the project timeline.
 *
 * The skill creates a persistent job, follows the provider, downloads the
 * media into the asset library and adds a real asset and clip to the draft.
 * When the provider is not configured, the skill fails: it never inserts a
 * placeholder.
 */

import { SkillError } from '../core/errors.js';
import type { Skill, SkillContext } from '../core/types.js';
import { UNIVERSAL_COMMAND_KINDS, type UniversalCommand } from '../bridge/index.js';
import { addAsset, addClip } from '../timeline/ops.js';
import { defineSkill, oneDecimal } from './helpers.js';

function requireServices(context: SkillContext) {
  const bridge = context.bridge;
  const studio = context.studio;
  if (!bridge) throw new SkillError('PROVIDER_UNAVAILABLE', 'The universal bridge is not attached.', {});
  if (!studio) throw new SkillError('PROVIDER_UNAVAILABLE', 'The studio job runner is not attached.', {});
  return { bridge, studio };
}

function buildCommand(context: SkillContext): UniversalCommand {
  const kind = (context.params.kind as UniversalCommand['kind']) ?? 'text-to-video';
  const prompt = String(context.params.prompt ?? '').trim();
  return {
    kind,
    prompt,
    ...(context.params.durationSeconds !== undefined
      ? { durationSeconds: context.params.durationSeconds as number }
      : {}),
    ...(context.params.aspectRatio ? { aspectRatio: context.params.aspectRatio as string } : {}),
    ...(context.params.text ? { text: context.params.text as string } : {}),
    ...(context.params.negativePrompt ? { negativePrompt: context.params.negativePrompt as string } : {}),
  };
}

async function produce(context: SkillContext, command: UniversalCommand, insertInto: 'auto' | 'audio' | 'video') {
  const { bridge, studio } = requireServices(context);
  const adapterId = context.params.adapterId as string | undefined;
  const matches = bridge.match(command);
  const chosen = adapterId
    ? matches.find((match) => match.adapterId === adapterId)
    : matches.find((match) => match.configured && match.limits.length === 0);
  if (!chosen) {
    const gap = bridge.explain(command.kind);
    throw new SkillError(
      'NO_CAPABLE_ADAPTER' as never,
      [
        `No configured provider can run ${command.kind}.`,
        ...gap.adapters.map((entry) => `${entry.adapterId}: ${entry.reason}`),
      ].join(' '),
      { command: command.kind, adapters: gap.adapters, matches },
    );
  }
  if (chosen.limits.length > 0) {
    throw new SkillError(
      'UNSUPPORTED_PARAMETERS' as never,
      `${chosen.adapterId} cannot honor the request: ${chosen.limits.join('; ')}.`,
      { adapterId: chosen.adapterId, limits: chosen.limits },
    );
  }

  const job = await studio.jobs.create(command, {
    ...(adapterId ? { adapterId } : {}),
  });
  if (context.params.detach === true) {
    const submitted = await studio.jobs.submit(job.id, { ...(adapterId ? { adapterId } : {}) });
    return {
      summary: `Job ${submitted.id} dibuat untuk ${command.kind}. Status: ${submitted.status}.`,
      data: {
        jobId: submitted.id,
        status: submitted.status,
        adapterId: submitted.adapterId ?? chosen.adapterId,
        providerJobId: submitted.providerJobId ?? null,
      },
      verifications: [
        { kind: 'data-field' as const, description: 'The job has an id.', path: 'jobId', op: 'exists' as const },
      ],
      warnings: ['The job runs in the background. Check /api/jobs/{id} for the result.'],
    };
  }

  const finished = await studio.jobs.run(job.id, {
    ...(adapterId ? {} : {}),
  });
  if (finished.status !== 'COMPLETED' && finished.status !== 'DOWNLOADING') {
    throw new SkillError(
      (finished.error?.code as never) ?? 'PROVIDER_REJECTED',
      finished.error?.message ?? `The provider job ended as ${finished.status}.`,
      { jobId: finished.id, status: finished.status, events: finished.events.slice(-5) },
    );
  }
  const uri = finished.result?.uri;
  if (!uri) {
    throw new SkillError('INVALID_PROVIDER_RESPONSE' as never, 'The provider job finished without an asset.', {
      jobId: finished.id,
    });
  }

  await studio.jobs.markDownloading(finished.id);
  const asset = await studio.assets.download(uri, {
    label: String(context.params.prompt ?? command.kind).slice(0, 80),
    ...(finished.result?.mimeType ? { mimeType: finished.result.mimeType } : {}),
    source: {
      ...(finished.adapterId ? { adapterId: finished.adapterId } : {}),
      jobId: finished.id,
      prompt: command.prompt ?? '',
      ...(finished.adapterId ? { provider: bridge.registry.get(finished.adapterId)?.manifest.vendor } : {}),
    },
    tags: ['ai-generated', command.kind],
  });
  await studio.jobs.attachAsset(finished.id, asset.id, asset.path);

  const mediaKind = asset.kind === 'audio' ? 'audio' : asset.kind === 'image' ? 'image' : 'video';
  const wantsInsert = context.params.insert !== false && (insertInto !== 'audio' || mediaKind === 'audio') && mediaKind !== 'image';
  let clipId: string | undefined;
  if (wantsInsert) {
    const duration =
      asset.durationSeconds && asset.durationSeconds > 0
        ? asset.durationSeconds
        : Number(context.params.durationSeconds ?? 5);
    const projectAssetId = `media-${asset.id}`;
    addAsset(context.project, {
      id: projectAssetId,
      uri: asset.path,
      kind: mediaKind,
      duration,
      ...(asset.width !== undefined ? { width: asset.width } : {}),
      ...(asset.height !== undefined ? { height: asset.height } : {}),
      label: asset.label,
    });
    const trackId =
      insertInto === 'audio' || mediaKind === 'audio'
        ? context.project.tracks.find((track) => track.kind === 'audio')?.id
        : undefined;
    const clip = addClip(context.project, {
      assetId: projectAssetId,
      duration,
      name: asset.label,
      ...(trackId ? { trackId } : {}),
    });
    clipId = clip.id;
  }

  return {
    summary: clipId
      ? `${chosen.adapterId} menghasilkan ${asset.kind} ${asset.width ?? '?'}x${asset.height ?? '?'} dan menambahkannya ke timeline (${oneDecimal(asset.durationSeconds ?? 0)}s).`
      : `${chosen.adapterId} menghasilkan ${asset.kind} ${asset.width ?? '?'}x${asset.height ?? '?'} dan menyimpannya sebagai aset ${asset.id}.`,
    data: {
      jobId: finished.id,
      status: 'COMPLETED',
      adapterId: finished.adapterId ?? chosen.adapterId,
      asset: {
        id: asset.id,
        kind: asset.kind,
        path: asset.path,
        bytes: asset.bytes,
        sha256: asset.sha256,
        ...(asset.width !== undefined ? { width: asset.width } : {}),
        ...(asset.height !== undefined ? { height: asset.height } : {}),
        ...(asset.durationSeconds !== undefined ? { durationSeconds: asset.durationSeconds } : {}),
      },
      ...(clipId ? { clipId } : {}),
    },
    verifications: [
      { kind: 'data-field' as const, description: 'The job completed.', path: 'status', op: 'eq' as const, value: 'COMPLETED' },
      { kind: 'data-field' as const, description: 'The provider asset was saved.', path: 'asset.path', op: 'exists' as const },
      ...(clipId
        ? [{ kind: 'data-field' as const, description: 'A clip was added.', path: 'clipId', op: 'exists' as const }]
        : []),
    ],
    warnings: [],
  };
}

export const studioSkills: Skill[] = [
  defineSkill(
    {
      id: 'studio.produce',
      name: 'Generate media and add it to the timeline',
      category: 'ai',
      description:
        'Choose a configured provider by capability, run a real generation job, save the media as an asset and add a real clip. Fails when no provider can do it.',
      tags: ['generate', 'video', 'provider', 'timeline', 'ai'],
      parameters: {
        prompt: { type: 'string', description: 'What to generate.', required: true },
        kind: {
          type: 'enum',
          description: 'Universal command kind.',
          required: false,
          values: [...UNIVERSAL_COMMAND_KINDS],
          default: 'text-to-video',
        },
        durationSeconds: { type: 'number', description: 'Requested duration.', required: false, minimum: 0.5, maximum: 600 },
        aspectRatio: { type: 'string', description: 'For example 16:9.', required: false },
        adapterId: { type: 'string', description: 'Force one adapter.', required: false },
        insert: { type: 'boolean', description: 'Add the result to the timeline.', required: false, default: true },
        detach: { type: 'boolean', description: 'Return the job without waiting.', required: false, default: false },
      },
      input: { requires: ['project'], description: 'A configured provider and a project.' },
      output: { describes: 'Completed job, saved asset and optional clip.', fields: ['jobId', 'status', 'asset', 'clipId'] },
      examples: [
        {
          utterance: 'Buat video anime seorang pendekar berjalan di tengah hujan malam, durasi 10 detik.',
          params: { prompt: 'anime warrior walking in the rain at night', durationSeconds: 10 },
        },
      ],
      instructions:
        'Use for a real generation request. Needs ai:network, ai:generate, media:write. Fails with NO_CAPABLE_ADAPTER when no provider is configured.',
      permissions: ['project:read', 'timeline:write', 'media:write', 'ai:network', 'ai:generate'],
    },
    async (context) => produce(context, buildCommand(context), 'auto'),
  ),

  defineSkill(
    {
      id: 'studio.music',
      name: 'Generate music and add it to the audio track',
      category: 'audio',
      description: 'Run a music generation job with a configured provider, save the audio asset and add it to the audio track.',
      tags: ['musik', 'music', 'audio', 'generate'],
      parameters: {
        prompt: { type: 'string', description: 'Music description.', required: true },
        durationSeconds: { type: 'number', description: 'Requested duration.', required: false, minimum: 1, maximum: 600 },
        adapterId: { type: 'string', description: 'Force one adapter.', required: false },
      },
      input: { requires: ['project'], description: 'A configured music provider.' },
      output: { describes: 'Saved audio asset and clip.', fields: ['jobId', 'asset', 'clipId'] },
      examples: [{ utterance: 'Tambahkan musik yang cocok.', params: { prompt: 'calm cinematic piano' } }],
      instructions: 'Use when the user asks for background music. Needs a provider that supports music-generation.',
      permissions: ['project:read', 'timeline:write', 'audio:write', 'media:write', 'ai:network', 'ai:generate'],
    },
    async (context) =>
      produce(
        context,
        { kind: 'music-generation', prompt: String(context.params.prompt ?? 'cinematic background music') },
        'audio',
      ),
  ),
];
