/**
 * Capability discovery and matching.
 *
 * The bridge never guesses. If no adapter can run a command, it says why, and
 * names the adapter that came close and the exact missing part.
 */

import type { BridgeError } from './errors.js';
import { BridgeError as BridgeErrorClass } from './errors.js';
import type {
  AdapterManifest,
  BridgeAdapter,
  CapabilityGap,
  MediaOutputKind,
  UniversalCommand,
  UniversalCommandKind,
} from './types.js';

/** The output kind a command must produce. */
export const EXPECTED_OUTPUT: Record<UniversalCommandKind, MediaOutputKind> = {
  'text-to-video': 'video',
  'image-to-video': 'video',
  'video-to-video': 'video',
  'text-to-image': 'image',
  'image-edit': 'image',
  'character-generation': 'image',
  'scene-generation': 'video',
  'camera-movement': 'video',
  animation: 'video',
  dialogue: 'audio',
  'voice-generation': 'audio',
  'voice-conversion': 'audio',
  'lip-sync': 'video',
  'music-generation': 'audio',
  'sound-effects': 'audio',
  'speech-to-text': 'text',
  'background-removal': 'image',
  'image-enhancement': 'image',
  'video-enhancement': 'video',
  'video-editing': 'video',
  'subtitle-generation': 'subtitle',
  export: 'video',
};

/** Local editor commands are handled by the host, not by a network vendor. */
export const HOST_COMMANDS: UniversalCommandKind[] = [
  'video-editing',
  'subtitle-generation',
  'export',
  'speech-to-text',
];

export function supportsCommand(adapter: BridgeAdapter | AdapterManifest, kind: UniversalCommandKind): boolean {
  const capabilities = 'manifest' in adapter ? adapter.manifest.capabilities : adapter.capabilities;
  return capabilities.commands.includes(kind);
}

/** Check that the command carries everything its kind needs. */
export function validateCommand(command: UniversalCommand): string[] {
  const issues: string[] = [];
  if (!command || typeof command !== 'object') return ['The command must be an object.'];
  if (!command.kind) return ['The command needs a "kind".'];

  const prompt = trimmed(command.prompt);
  const text = trimmed(command.text);
  switch (command.kind) {
    case 'text-to-video':
    case 'text-to-image':
    case 'character-generation':
    case 'scene-generation':
    case 'camera-movement':
    case 'animation':
    case 'music-generation':
    case 'sound-effects':
      if (!prompt) issues.push(`"${command.kind}" needs a prompt.`);
      break;
    case 'image-to-video':
    case 'image-edit':
      if (!command.imageUri) issues.push(`"${command.kind}" needs an imageUri.`);
      if (command.kind === 'image-edit' && !prompt) issues.push('"image-edit" needs a prompt.');
      break;
    case 'video-to-video':
      if (!command.videoUri) issues.push('"video-to-video" needs a videoUri.');
      if (!prompt) issues.push('"video-to-video" needs a prompt.');
      break;
    case 'video-editing':
    case 'export':
      if (!command.extras || typeof command.extras !== 'object') {
        issues.push(`"${command.kind}" needs the project in "extras".`);
      }
      break;
    case 'speech-to-text':
      if (!command.audioUri && !command.videoUri) issues.push('"speech-to-text" needs an audioUri or videoUri.');
      break;
    case 'voice-generation':
    case 'dialogue':
      if (!text && !prompt) issues.push(`"${command.kind}" needs text to speak.`);
      break;
    case 'voice-conversion':
      if (!command.audioUri) issues.push('"voice-conversion" needs an audioUri.');
      break;
    case 'lip-sync':
      if (!command.videoUri) issues.push('"lip-sync" needs a videoUri.');
      if (!command.audioUri) issues.push('"lip-sync" needs an audioUri.');
      break;
    case 'background-removal':
      if (!command.imageUri && !command.videoUri) issues.push('"background-removal" needs an imageUri or videoUri.');
      break;
    case 'image-enhancement':
      if (!command.imageUri) issues.push('"image-enhancement" needs an imageUri.');
      break;
    case 'video-enhancement':
      if (!command.videoUri) issues.push('"video-enhancement" needs a videoUri.');
      break;
    case 'subtitle-generation':
      if (!command.audioUri && !command.videoUri) issues.push('"subtitle-generation" needs media.');
      break;
  }

  if (command.durationSeconds !== undefined) {
    if (!Number.isFinite(command.durationSeconds) || command.durationSeconds <= 0) {
      issues.push('durationSeconds must be a positive number.');
    }
  }
  if (command.seed !== undefined && !Number.isInteger(command.seed)) {
    issues.push('seed must be an integer.');
  }
  if (command.resolution) {
    const { width, height } = command.resolution;
    if (!Number.isInteger(width) || !Number.isInteger(height) || width < 16 || height < 16) {
      issues.push('resolution must have integer width and height of at least 16.');
    }
  }
  if (command.aspectRatio && !/^\d{1,2}:\d{1,2}$/.test(command.aspectRatio)) {
    issues.push('aspectRatio must look like "16:9".');
  }
  return issues;
}

export function assertValidCommand(command: UniversalCommand): void {
  const issues = validateCommand(command);
  if (issues.length > 0) {
    throw new BridgeErrorClass('INVALID_COMMAND', issues.join(' '), { issues });
  }
}

/** Count how many of the requested features the adapter supports. */
export function featureGaps(command: UniversalCommand, manifest: AdapterManifest): string[] {
  const gaps: string[] = [];
  const has = (feature: string) => manifest.capabilities.features.includes(feature as never);
  if (command.camera && (command.camera.movement || command.camera.shotSize) && !has('camera-control')) {
    gaps.push('camera-control');
  }
  if (command.characterId && !has('character-reference')) gaps.push('character-reference');
  if (command.style && !has('style-reference')) gaps.push('style-reference');
  if (command.negativePrompt && !has('negative-prompt')) gaps.push('negative-prompt');
  if (command.seed !== undefined && !has('seed-control')) gaps.push('seed-control');
  if (command.kind === 'dialogue' && !has('lip-sync')) gaps.push('lip-sync');
  return gaps;
}

/** Limits that the command would break. */
export function limitIssues(command: UniversalCommand, manifest: AdapterManifest): string[] {
  const issues: string[] = [];
  const limits = manifest.capabilities.limits;
  if (
    command.durationSeconds !== undefined &&
    limits.maxDurationSeconds !== undefined &&
    command.durationSeconds > limits.maxDurationSeconds
  ) {
    issues.push(`duration ${command.durationSeconds}s is longer than the ${limits.maxDurationSeconds}s limit`);
  }
  if (
    command.durationSeconds !== undefined &&
    limits.minDurationSeconds !== undefined &&
    command.durationSeconds < limits.minDurationSeconds
  ) {
    issues.push(`duration ${command.durationSeconds}s is shorter than the ${limits.minDurationSeconds}s minimum`);
  }
  if (command.resolution) {
    if (limits.maxWidth !== undefined && command.resolution.width > limits.maxWidth) {
      issues.push(`width ${command.resolution.width}px is more than ${limits.maxWidth}px`);
    }
    if (limits.maxHeight !== undefined && command.resolution.height > limits.maxHeight) {
      issues.push(`height ${command.resolution.height}px is more than ${limits.maxHeight}px`);
    }
  }
  if (command.aspectRatio && limits.aspectRatios && !limits.aspectRatios.includes(command.aspectRatio)) {
    issues.push(`aspect ratio ${command.aspectRatio} is not supported (${limits.aspectRatios.join(', ')})`);
  }
  return issues;
}

export interface RankedAdapter {
  adapter: BridgeAdapter;
  score: number;
  reasons: string[];
  gaps: string[];
  limitIssues: string[];
  configured: boolean;
}

/**
 * Rank adapters for a command. A configured adapter wins over an
 * unconfigured one; fewer feature gaps and no limit break win next.
 */
export function rankAdapters(adapters: BridgeAdapter[], command: UniversalCommand): RankedAdapter[] {
  return adapters
    .filter((adapter) => supportsCommand(adapter, command.kind))
    .map((adapter) => {
      const gaps = featureGaps(command, adapter.manifest);
      const limits = limitIssues(command, adapter.manifest);
      const configured = adapter.status().configured;
      const reasons: string[] = [];
      if (configured) reasons.push('configured');
      if (gaps.length === 0) reasons.push('all requested features');
      const score =
        (configured ? 100 : 0) +
        adapter.manifest.capabilities.features.length +
        (gaps.length === 0 ? 20 : -5 * gaps.length) +
        (limits.length === 0 ? 10 : -20 * limits.length);
      return { adapter, score, reasons, gaps, limitIssues: limits, configured };
    })
    .sort((a, b) => b.score - a.score || a.adapter.manifest.id.localeCompare(b.adapter.manifest.id));
}

/** Best adapter that can run the command without breaking a hard limit. */
export function bestAdapter(adapters: BridgeAdapter[], command: UniversalCommand): RankedAdapter | undefined {
  const ranked = rankAdapters(adapters, command);
  return ranked.find((entry) => entry.limitIssues.length === 0) ?? ranked[0];
}

/** A clear report for a command that no adapter can run. */
export function explainCapabilityGap(adapters: BridgeAdapter[], kind: UniversalCommandKind): CapabilityGap {
  const entries = adapters.map((adapter) => {
    if (!supportsCommand(adapter, kind)) {
      return { adapterId: adapter.manifest.id, reason: `does not support ${kind}` };
    }
    const status = adapter.status();
    return {
      adapterId: adapter.manifest.id,
      reason: status.configured
        ? `supports ${kind} but was excluded by its limits`
        : `supports ${kind} but is not configured${status.missing.length ? `: missing ${status.missing.join(', ')}` : ''}`,
    };
  });
  return {
    command: kind,
    reason: entries.length === 0 ? 'No adapter is registered.' : `No registered adapter can run "${kind}".`,
    adapters: entries,
  };
}

/** Short list of every command any adapter supports. */
export function supportedCommands(adapters: BridgeAdapter[]): UniversalCommandKind[] {
  const set = new Set<UniversalCommandKind>();
  for (const adapter of adapters) {
    for (const command of adapter.manifest.capabilities.commands) set.add(command);
  }
  return [...set].sort();
}

export function ensureConfigured(adapter: BridgeAdapter): void {
  const status = adapter.status();
  if (!status.configured) {
    throw new BridgeErrorClass(
      'PROVIDER_NOT_CONFIGURED',
      `Adapter "${adapter.manifest.id}" is not configured${status.missing.length ? `: set ${status.missing.join(', ')}` : ''}.`,
      { adapterId: adapter.manifest.id, missing: status.missing, reason: status.reason },
    );
  }
}

export function isBridgeErrorLike(error: unknown): error is BridgeError {
  return error instanceof BridgeErrorClass;
}

function trimmed(value: string | undefined): string {
  return (value ?? '').trim();
}
