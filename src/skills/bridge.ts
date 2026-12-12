/**
 * Universal bridge skills.
 *
 * These skills expose the adapter catalog, capability matching and real
 * provider calls to the Skill engine. A provider call is only reported as a
 * success when the adapter returned an asset or a job id.
 */

import { SkillError } from '../core/errors.js';
import type { Skill, SkillContext, VerificationSpec } from '../core/types.js';
import { UNIVERSAL_COMMAND_KINDS, type UniversalCommand } from '../bridge/index.js';
import { defineSkill } from './helpers.js';

function verificationsFor(status: string): VerificationSpec[] {
  const checks: VerificationSpec[] = [
    { kind: 'data-field', description: 'The execution has an adapter.', path: 'adapterId', op: 'exists' },
  ];
  if (status === 'success') {
    checks.push({
      kind: 'data-field',
      description: 'A successful run has a media result.',
      path: 'media.uri',
      op: 'exists',
    });
  }
  return checks;
}

function requireBridge(context: SkillContext) {
  const bridge = context.bridge;
  if (!bridge) {
    throw new SkillError('PROVIDER_UNAVAILABLE', 'The universal bridge is not attached to this host.', {});
  }
  return bridge;
}

export const bridgeSkills: Skill[] = [
  defineSkill(
    {
      id: 'bridge.capabilities',
      name: 'List platform capabilities',
      category: 'system',
      description: 'List every registered adapter, its commands, limits and configuration state.',
      tags: ['adapter', 'capability', 'platform', 'provider'],
      parameters: {},
      input: { requires: ['project'], description: 'The engine and its adapter registry.' },
      output: { describes: 'Adapter catalog.', fields: ['adapters', 'commands', 'configured'] },
      examples: [{ utterance: 'Platform apa saja yang tersedia?', params: {} }],
      instructions:
        'Use when the user asks which platforms or providers are connected. Unconfigured adapters are listed with the missing variable names.',
      permissions: ['project:read'],
    },
    async (context) => {
      const catalog = requireBridge(context).catalog();
      return {
        summary: `${catalog.adapters.length} adapter terdaftar, ${catalog.configured.length} siap dipakai.`,
        data: catalog as unknown as Record<string, unknown>,
        verifications: [
          { kind: 'data-field', description: 'The adapter list exists.', path: 'adapters', op: 'exists' },
        ],
      };
    },
  ),

  defineSkill(
    {
      id: 'bridge.explain',
      name: 'Explain a capability gap',
      category: 'system',
      description: 'Say which adapter can run a command, or why none can run it.',
      tags: ['capability gap', 'tidak didukung', 'adapter'],
      parameters: {
        command: {
          type: 'enum',
          description: 'Universal command kind.',
          required: true,
          values: [...UNIVERSAL_COMMAND_KINDS],
        },
      },
      input: { requires: ['project'], description: 'The engine and its adapter registry.' },
      output: { describes: 'Adapters that can or cannot run the command.', fields: ['command', 'reason', 'adapters', 'matches'] },
      examples: [{ utterance: 'Bisa text-to-video tidak?', params: { command: 'text-to-video' } }],
      instructions: 'Use before a generation request to check support and configuration.',
      permissions: ['project:read'],
    },
    async (context) => {
      const bridge = requireBridge(context);
      const command = context.params.command as UniversalCommand['kind'];
      const gap = bridge.explain(command);
      const matches = bridge.match({ kind: command, prompt: 'capability probe' });
      const capable = matches.filter((match) => match.configured && match.limits.length === 0);
      return {
        summary:
          capable.length > 0
            ? `${capable.map((match) => match.adapterId).join(', ')} bisa menjalankan ${command}.`
            : `Tidak ada adapter siap untuk ${command}: ${gap.adapters.map((entry) => `${entry.adapterId} ${entry.reason}`).join('; ') || gap.reason}`,
        data: { ...gap, matches } as unknown as Record<string, unknown>,
        verifications: [
          { kind: 'data-field', description: 'The gap report has a reason.', path: 'reason', op: 'exists' },
        ],
      };
    },
  ),

  defineSkill(
    {
      id: 'bridge.generate',
      name: 'Run a universal generation command',
      category: 'ai',
      description:
        'Send one platform-neutral command to the best configured adapter. Returns the provider asset or job id; it never invents media.',
      tags: ['generate', 'provider', 'video', 'image', 'voice'],
      parameters: {
        command: {
          type: 'enum',
          description: 'Command kind.',
          required: true,
          values: [...UNIVERSAL_COMMAND_KINDS],
        },
        prompt: { type: 'string', description: 'Main prompt for the provider.', required: false },
        text: { type: 'string', description: 'Text to speak or transcribe context.', required: false },
        imageUri: { type: 'string', description: 'Reference image for image-to-video.', required: false },
        videoUri: { type: 'string', description: 'Source video for video-to-video.', required: false },
        durationSeconds: { type: 'number', description: 'Requested duration.', required: false, minimum: 0.5, maximum: 300 },
        aspectRatio: { type: 'string', description: 'For example 16:9.', required: false },
        adapterId: { type: 'string', description: 'Force one adapter.', required: false },
        dryRun: { type: 'boolean', description: 'Build the request and do not send it.', default: false },
      },
      input: { requires: ['project'], description: 'The engine, a configured adapter and the requested inputs.' },
      output: { describes: 'Normalized provider result.', fields: ['adapterId', 'status', 'media', 'request'] },
      examples: [
        {
          utterance: 'Buat video drone 5 detik dengan provider AI.',
          params: { command: 'text-to-video', prompt: 'aerial drone shot of a beach', durationSeconds: 5 },
        },
      ],
      instructions:
        'Use for generation through one adapter. Needs ai:network and ai:generate. If no adapter is configured the skill fails with PROVIDER_NOT_CONFIGURED.',
      permissions: ['project:read', 'ai:network', 'ai:generate'],
    },
    async (context) => {
      const bridge = requireBridge(context);
      const command: UniversalCommand = {
        kind: context.params.command as UniversalCommand['kind'],
        ...(context.params.prompt !== undefined ? { prompt: context.params.prompt as string } : {}),
        ...(context.params.text !== undefined ? { text: context.params.text as string } : {}),
        ...(context.params.imageUri !== undefined ? { imageUri: context.params.imageUri as string } : {}),
        ...(context.params.videoUri !== undefined ? { videoUri: context.params.videoUri as string } : {}),
        ...(context.params.durationSeconds !== undefined
          ? { durationSeconds: context.params.durationSeconds as number }
          : {}),
        ...(context.params.aspectRatio !== undefined
          ? { aspectRatio: context.params.aspectRatio as string }
          : {}),
      };
      const execution = await bridge.execute(command, {
        ...(context.params.adapterId ? { adapterId: context.params.adapterId as string } : {}),
        ...(context.params.dryRun === true ? { dryRun: true } : {}),
      });
      if (execution.status === 'failed') {
        throw new SkillError(
          (execution.error?.code as never) ?? 'SKILL_FAILED',
          execution.error?.message ?? 'The generation request failed.',
          execution.error?.details,
        );
      }
      const media = execution.result?.media;
      return {
        summary:
          execution.status === 'dry_run'
            ? `Permintaan ${command.kind} siap dikirim ke ${execution.adapterId}; tidak ada data yang dikirim.`
            : execution.status === 'pending'
              ? `${execution.adapterId} menerima job${media?.jobId ? ` ${media.jobId}` : ''}; asetnya belum siap.`
              : `${execution.adapterId} menghasilkan ${command.kind}.`,
        data: {
          adapterId: execution.adapterId,
          status: execution.status,
          media: media ?? null,
          attempts: execution.attempts,
          durationMs: execution.durationMs,
          ...(execution.request ? { request: execution.request } : {}),
          ...(execution.error ? { error: execution.error } : {}),
        },
        verifications: verificationsFor(execution.status),
        warnings: execution.warnings,
      };
    },
  ),
];
