/**
 * Universal command and adapter contracts.
 *
 * A universal command says what the user wants in a platform-neutral way. An
 * adapter says what a platform can do and how to talk to it. Nothing here
 * assumes that two platforms share an API.
 */

/** Things a user can ask a media platform to produce or do. */
export type UniversalCommandKind =
  | 'text-to-video'
  | 'image-to-video'
  | 'video-to-video'
  | 'text-to-image'
  | 'image-edit'
  | 'character-generation'
  | 'scene-generation'
  | 'camera-movement'
  | 'animation'
  | 'dialogue'
  | 'voice-generation'
  | 'music-generation'
  | 'sound-effects'
  | 'speech-to-text'
  | 'video-editing'
  | 'subtitle-generation'
  | 'export';

export const UNIVERSAL_COMMAND_KINDS: UniversalCommandKind[] = [
  'text-to-video',
  'image-to-video',
  'video-to-video',
  'text-to-image',
  'image-edit',
  'character-generation',
  'scene-generation',
  'camera-movement',
  'animation',
  'dialogue',
  'voice-generation',
  'music-generation',
  'sound-effects',
  'speech-to-text',
  'video-editing',
  'subtitle-generation',
  'export',
];

/** What a command needs as input. */
export type CommandInputKind = 'text' | 'image' | 'video' | 'audio' | 'project';

export const COMMAND_REQUIRES: Record<UniversalCommandKind, CommandInputKind[]> = {
  'text-to-video': ['text'],
  'image-to-video': ['image'],
  'video-to-video': ['video'],
  'text-to-image': ['text'],
  'image-edit': ['image', 'text'],
  'character-generation': ['text'],
  'scene-generation': ['text'],
  'camera-movement': ['text'],
  animation: ['text'],
  dialogue: ['text'],
  'voice-generation': ['text'],
  'music-generation': ['text'],
  'sound-effects': ['text'],
  'speech-to-text': ['audio'],
  'video-editing': ['project'],
  'subtitle-generation': ['audio', 'video'],
  export: ['project'],
};

export type MediaOutputKind = 'video' | 'image' | 'audio' | 'text' | 'subtitle' | 'job';

export interface CameraIntent {
  shotSize?: string;
  movement?: string;
  lensMm?: number;
  angle?: string;
  /** Why the camera does this. Cinematography is not random. */
  motivation?: string;
}

export interface VoiceIntent {
  voiceId?: string;
  gender?: 'female' | 'male' | 'neutral';
  age?: 'child' | 'young' | 'adult' | 'elder';
  emotion?: string;
  language?: string;
  speed?: number;
}

export interface ExportTarget {
  format?: 'mp4' | 'mov' | 'webm' | 'mkv' | 'wav' | 'mp3' | 'png' | 'jpg';
  codec?: string;
  width?: number;
  height?: number;
  fps?: number;
  bitrateKbps?: number;
}

/**
 * One platform-neutral request. Only the fields that matter for the command
 * kind are read; unknown fields are kept in `extras`.
 */
export interface UniversalCommand {
  kind: UniversalCommandKind;
  /** Main instruction or prompt. */
  prompt?: string;
  negativePrompt?: string;
  /** Image reference for image-to-video and image-edit. */
  imageUri?: string;
  /** Source video for video-to-video. */
  videoUri?: string;
  /** Source audio for speech-to-text or dubbing. */
  audioUri?: string;
  /** Text to speak for voice generation. */
  text?: string;
  language?: string;
  durationSeconds?: number;
  aspectRatio?: string;
  resolution?: { width: number; height: number };
  seed?: number;
  fps?: number;
  characterId?: string;
  sceneId?: string;
  shotId?: string;
  camera?: CameraIntent;
  style?: string;
  voice?: VoiceIntent;
  target?: ExportTarget;
  /**
   * Provider-specific options. They are sent to the chosen adapter only, and
   * an adapter may reject them.
   */
  extras?: Record<string, unknown>;
}

export type BridgeFeature =
  | 'character-reference'
  | 'style-reference'
  | 'camera-control'
  | 'negative-prompt'
  | 'seed-control'
  | 'lip-sync'
  | 'voice-cloning'
  | 'async-job'
  | 'webhook'
  | 'batch'
  | 'streaming'
  | 'local-only';

export interface AdapterLimits {
  maxDurationSeconds?: number;
  minDurationSeconds?: number;
  maxWidth?: number;
  maxHeight?: number;
  aspectRatios?: string[];
  maxBatchSize?: number;
  /** Cost hint, in US dollars per second or per item. Not a quote. */
  approximateCostUsd?: number;
}

export interface AdapterCapabilities {
  commands: UniversalCommandKind[];
  features: BridgeFeature[];
  limits: AdapterLimits;
  /** Output kinds the adapter can produce. */
  outputs: MediaOutputKind[];
}

export type AdapterTransport = 'http' | 'host' | 'custom';

export type AdapterAuthScheme =
  | { type: 'none' }
  | { type: 'bearer'; envVar: string }
  | { type: 'header'; headerName: string; envVar: string }
  | { type: 'query'; paramName: string; envVar: string };

export interface AdapterManifest {
  /** Stable id, for example "http-video-provider". */
  id: string;
  name: string;
  version: string;
  vendor: string;
  transport: AdapterTransport;
  capabilities: AdapterCapabilities;
  auth: AdapterAuthScheme;
  /** Official documentation, when it exists. Never a private endpoint. */
  docsUrl?: string;
  /** True when the adapter needs no network and runs in the host process. */
  local?: boolean;
  notes?: string;
}

export interface AdapterConfigStatus {
  configured: boolean;
  /** Names of environment variables or settings that are still missing. */
  missing: string[];
  reason?: string;
}

export interface NormalizedMedia {
  kind: MediaOutputKind;
  uri?: string;
  mimeType?: string;
  width?: number;
  height?: number;
  durationSeconds?: number;
  text?: string;
  /** Provider job id for asynchronous generation. */
  jobId?: string;
  /** True when the provider will deliver the final asset later. */
  pending?: boolean;
}

export interface UniversalResult {
  adapterId: string;
  command: UniversalCommandKind;
  media: NormalizedMedia;
  /** Provider model or engine name, when the provider reports one. */
  model?: string;
  /** Fields the adapter could not map, kept for debugging. */
  unmapped?: Record<string, unknown>;
  usage?: { latencyMs?: number; costUsd?: number; units?: number };
}

export interface AdapterCallHttp {
  transport: 'http';
  url: string;
  method: 'POST' | 'GET' | 'PUT' | 'PATCH' | 'DELETE';
  headers: Record<string, string>;
  body?: unknown;
  timeoutMs: number;
}

export interface AdapterCallHost {
  transport: 'host';
  command: UniversalCommand;
  timeoutMs: number;
}

export type AdapterCall = AdapterCallHttp | AdapterCallHost;

export interface HostResponse {
  status: number;
  body: unknown;
  headers?: Record<string, string>;
}

export interface AdapterContext {
  /** Environment used for credentials. Defaults to process.env. */
  env: NodeJS.ProcessEnv;
  /** Per-request timeout in milliseconds. */
  timeoutMs: number;
}

export interface BridgeAdapter {
  readonly manifest: AdapterManifest;
  /** Can the adapter run right now (credentials present, host attached)? */
  status(): AdapterConfigStatus;
  /** Build the request for this command. Throws UNSUPPORTED_COMMAND. */
  translate(command: UniversalCommand, context: AdapterContext): AdapterCall;
  /** Turn the provider payload into the universal shape. */
  normalize(raw: unknown, command: UniversalCommand): UniversalResult;
  /** Optional health probe. */
  health?(): Promise<{ ok: boolean; detail?: string }>;
}

export interface BridgeExecutionVerification {
  description: string;
  passed: boolean;
  detail?: string;
}

export interface BridgeExecution {
  executionId: string;
  adapterId: string;
  adapterName: string;
  command: UniversalCommandKind;
  status: 'success' | 'pending' | 'dry_run' | 'failed';
  result?: UniversalResult;
  /** The request that would be (or was) sent. Secrets are redacted. */
  request?: Omit<AdapterCallHttp, 'headers'> & { headers: Record<string, string> };
  verifications: BridgeExecutionVerification[];
  attempts: number;
  durationMs: number;
  warnings: string[];
  error?: { code: string; message: string; details?: unknown };
}

export interface CapabilityGap {
  command: UniversalCommandKind;
  reason: string;
  /** Adapters that exist but cannot do it, with the reason. */
  adapters: Array<{ adapterId: string; reason: string }>;
}
