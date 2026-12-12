/**
 * Request translation and response normalization for HTTP adapters.
 *
 * Translation is declarative: an adapter maps universal fields to its own
 * body with a short map. Normalization reads the provider payload by paths so
 * a new vendor is a configuration change, not a new copy of the bridge.
 */

import { BridgeError } from './errors.js';
import type { MediaOutputKind, NormalizedMedia, UniversalCommand, UniversalResult } from './types.js';

/** Dot path such as "data.0.url". */
export function readPath(source: unknown, path: string): unknown {
  if (path.length === 0) return source;
  let current: unknown = source;
  for (const part of path.split('.')) {
    if (current === null || current === undefined) return undefined;
    if (Array.isArray(current)) {
      const index = Number(part);
      if (!Number.isInteger(index)) return undefined;
      current = current[index];
      continue;
    }
    if (typeof current !== 'object') return undefined;
    current = (current as Record<string, unknown>)[part];
  }
  return current;
}

/** Read the first path that has a value. */
export function readFirst(source: unknown, paths: string[]): unknown {
  for (const path of paths) {
    const value = readPath(source, path);
    if (value !== undefined && value !== null && value !== '') return value;
  }
  return undefined;
}

export type BodyFieldSource = string;

/**
 * Build a request body. Each target field reads a universal field by path,
 * for example { prompt: "prompt", seconds: "durationSeconds" }.
 * Without a map the neutral body is sent.
 */
export function translateBody(
  command: UniversalCommand,
  map?: Record<string, BodyFieldSource>,
  extra: Record<string, unknown> = {},
): Record<string, unknown> {
  if (!map || Object.keys(map).length === 0) {
    return { ...neutralBody(command), ...extra };
  }
  const body: Record<string, unknown> = { ...extra };
  for (const [target, source] of Object.entries(map)) {
    const value = readPath(command, source);
    if (value !== undefined) body[target] = value;
  }
  return body;
}

/** The body every adapter understands unless it declares its own map. */
export function neutralBody(command: UniversalCommand): Record<string, unknown> {
  const body: Record<string, unknown> = { kind: command.kind };
  for (const key of [
    'prompt',
    'negativePrompt',
    'imageUri',
    'videoUri',
    'audioUri',
    'text',
    'language',
    'durationSeconds',
    'aspectRatio',
    'resolution',
    'seed',
    'fps',
    'characterId',
    'sceneId',
    'shotId',
    'camera',
    'style',
    'voice',
    'target',
  ] as const) {
    const value = command[key];
    if (value !== undefined) body[key] = value;
  }
  if (command.extras) body.extras = command.extras;
  return body;
}

export interface ResponseMapping {
  /** Paths to the produced asset URL. */
  uri?: string[];
  /** Paths to the provider job id (asynchronous generation). */
  jobId?: string[];
  durationSeconds?: string[];
  width?: string[];
  height?: string[];
  mimeType?: string[];
  text?: string[];
  model?: string[];
  status?: string[];
}

export const DEFAULT_URI_PATHS = [
  'uri',
  'url',
  'output.uri',
  'output.url',
  'data.uri',
  'data.url',
  'data.0.uri',
  'data.0.url',
  'result.uri',
  'result.url',
  'result.data.0.url',
  'video_url',
  'videoUrl',
  'image_url',
  'imageUrl',
  'audio_url',
  'audioUrl',
];

export const DEFAULT_JOB_PATHS = ['jobId', 'job_id', 'id', 'data.jobId', 'data.id', 'result.id'];

/**
 * Turn a provider payload into the universal result. Missing media is an
 * error, never a made-up URL.
 */
export function normalizeResponse(
  raw: unknown,
  options: {
    adapterId: string;
    command: UniversalCommand;
    expected: MediaOutputKind;
    mapping?: ResponseMapping;
    fallbackModel?: string;
  },
): UniversalResult {
  if (raw === null || typeof raw !== 'object') {
    throw new BridgeError('INVALID_PROVIDER_RESPONSE', 'The provider returned a non-object response.', {
      adapterId: options.adapterId,
    });
  }
  const mapping = options.mapping ?? {};
  const uri = readFirst(raw, mapping.uri ?? DEFAULT_URI_PATHS);
  const jobId = readFirst(raw, mapping.jobId ?? DEFAULT_JOB_PATHS);
  const text = readFirst(raw, mapping.text ?? ['text', 'transcript', 'data.text', 'output.text']);
  const model = readFirst(raw, mapping.model ?? ['model', 'modelId', 'engine']);
  const pending =
    readFirst(raw, ['pending', 'status']) === true ||
    /pending|queued|processing|running|in_progress/i.test(String(readFirst(raw, ['status']) ?? ''));
  const width = numberOrUndefined(readFirst(raw, mapping.width ?? ['width', 'data.width']));
  const height = numberOrUndefined(readFirst(raw, mapping.height ?? ['height', 'data.height']));
  const duration = numberOrUndefined(
    readFirst(raw, mapping.durationSeconds ?? ['durationSeconds', 'duration', 'data.duration']),
  );
  const mimeType = stringOrUndefined(readFirst(raw, mapping.mimeType ?? ['mimeType', 'mime_type', 'contentType']));

  if (options.expected === 'text') {
    if (typeof text !== 'string' || text.trim().length === 0) {
      throw new BridgeError(
        'INVALID_PROVIDER_RESPONSE',
        `Adapter "${options.adapterId}" returned no text.`,
        { adapterId: options.adapterId, keys: Object.keys(raw as Record<string, unknown>).slice(0, 20) },
      );
    }
  } else if (typeof uri !== 'string' || uri.trim().length === 0) {
    if (!pending || typeof jobId !== 'string') {
      throw new BridgeError(
        'INVALID_PROVIDER_RESPONSE',
        `Adapter "${options.adapterId}" returned no media URL for ${options.command.kind}.`,
        { adapterId: options.adapterId, jobId, keys: Object.keys(raw as Record<string, unknown>).slice(0, 20) },
      );
    }
  }

  const media: NormalizedMedia = {
    kind: options.expected,
    ...(typeof uri === 'string' ? { uri } : {}),
    ...(typeof text === 'string' ? { text } : {}),
    ...(typeof jobId === 'string' ? { jobId } : {}),
    ...(typeof mimeType === 'string' ? { mimeType } : {}),
    ...(width !== undefined ? { width } : {}),
    ...(height !== undefined ? { height } : {}),
    ...(duration !== undefined ? { durationSeconds: duration } : {}),
    ...(pending ? { pending: true } : {}),
  };

  return {
    adapterId: options.adapterId,
    command: options.command.kind,
    media,
    ...(typeof model === 'string' ? { model } : {}),
    ...(options.fallbackModel ? { model: typeof model === 'string' ? model : options.fallbackModel } : {}),
  };
}

/** All known fields, used to report what an adapter did not map. */
export function unmappedFields(raw: unknown, used: string[]): Record<string, unknown> | undefined {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (used.includes(key)) continue;
    if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
      result[key] = value;
    }
  }
  return Object.keys(result).length > 0 ? result : undefined;
}

function numberOrUndefined(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim().length > 0) {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return undefined;
}

function stringOrUndefined(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim().length > 0 ? value : undefined;
}
