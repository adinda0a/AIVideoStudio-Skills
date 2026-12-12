/**
 * Generic HTTP adapter.
 *
 * One adapter class covers any vendor that accepts a JSON request and returns
 * a JSON object with a media URL or a job id. Vendor differences live in the
 * configuration: path, body map, response paths, auth and job polling.
 *
 * The adapter never calls a private endpoint: the base URL and the auth
 * variable are configuration, and the docs URL is for the user.
 */

import { BridgeError } from '../errors.js';
import { AuthResolver, redactHeaders } from '../auth.js';
import { adapterStatus } from '../registry.js';
import { normalizeResponse, translateBody, type ResponseMapping } from '../translator.js';
import type {
  AdapterCall,
  AdapterCapabilities,
  AdapterConfigStatus,
  AdapterContext,
  AdapterManifest,
  AdapterAuthScheme,
  AdapterPricing,
  BridgeAdapter,
  BridgeFeature,
  JobPollingSpec,
  MediaOutputKind,
  UniversalCommand,
  UniversalCommandKind,
  UniversalResult,
} from '../types.js';
import { EXPECTED_OUTPUT } from '../capabilities.js';

export interface HttpAdapterConfig {
  id: string;
  name: string;
  vendor: string;
  version?: string;
  docsUrl?: string;
  notes?: string;
  /** Base URL. Use baseUrlEnv to keep it out of the file. */
  baseUrl?: string;
  baseUrlEnv?: string;
  /** Path for the request. {kind} is replaced with the command kind. */
  path?: string;
  /**
   * Environment variable that holds the path template. Use {model} in the
   * template to read the model name. This keeps vendor model ids out of code.
   */
  pathEnv?: string;
  method?: 'POST' | 'GET' | 'PUT' | 'PATCH' | 'DELETE';
  auth: AdapterAuthScheme;
  /** Extra headers that the vendor requires, for example a version header. */
  headers?: Record<string, string>;
  /** Header values that must come from the environment. */
  headersEnv?: Record<string, string>;
  commands: UniversalCommandKind[];
  features?: BridgeFeature[];
  outputs?: MediaOutputKind[];
  capabilities?: Partial<AdapterCapabilities>;
  /** Map of provider body field to universal field path. Dots nest. */
  bodyMap?: Record<string, string>;
  /** Static body values that every request needs, for example { model: "x" }. */
  body?: Record<string, unknown>;
  /** Static body values loaded from the environment, for example a model id. */
  bodyEnv?: Record<string, string>;
  response?: ResponseMapping;
  model?: string;
  timeoutMs?: number;
  /** True when the vendor answers with a job id before the asset exists. */
  async?: boolean;
  /** Polling contract for the vendor job API. */
  poll?: JobPollingSpec;
  /** True when the vendor answers with raw bytes (audio, image). */
  binary?: boolean;
  /** MIME type of a binary answer, for example audio/mpeg. */
  binaryMime?: string;
  /** Cheap authenticated endpoint that proves the key works. */
  healthPath?: string;
  pricing?: AdapterPricing;
  jobTimeoutSeconds?: number;
}

export class HttpBridgeAdapter implements BridgeAdapter {
  readonly manifest: AdapterManifest;
  private readonly config: HttpAdapterConfig;
  private readonly env: NodeJS.ProcessEnv;

  constructor(config: HttpAdapterConfig, env: NodeJS.ProcessEnv = process.env) {
    this.config = config;
    this.env = env;
    this.manifest = {
      id: config.id,
      name: config.name,
      version: config.version ?? '1.0.0',
      vendor: config.vendor,
      transport: 'http',
      capabilities: {
        commands: [...config.commands],
        features: [...(config.features ?? [])],
        limits: { ...(config.capabilities?.limits ?? {}) },
        outputs: [...(config.outputs ?? uniqueCommandsOutputs(config.commands))],
      },
      auth: config.auth,
      ...(config.docsUrl ? { docsUrl: config.docsUrl } : {}),
      ...(config.notes ? { notes: config.notes } : {}),
      ...(config.poll ? { job: config.poll } : {}),
      ...(config.binary ? { binary: true } : {}),
      ...(config.pricing ? { pricing: config.pricing } : {}),
      ...(config.jobTimeoutSeconds !== undefined ? { jobTimeoutSeconds: config.jobTimeoutSeconds } : {}),
    };
  }

  status(): AdapterConfigStatus {
    const baseUrl = this.baseUrl();
    return adapterStatus(this.manifest, this.env, baseUrl ? [] : [this.config.baseUrlEnv ?? 'adapter base URL']);
  }

  baseUrl(): string {
    const envName = this.config.baseUrlEnv;
    const value = this.config.baseUrl?.trim() || (envName ? (this.env[envName] ?? '').trim() : '');
    return value.replace(/\/$/, '');
  }

  /** Path template after environment overrides. */
  requestPath(command: UniversalCommand): string {
    const envName = this.config.pathEnv;
    const fromEnv = envName ? (this.env[envName] ?? '').trim() : '';
    if (fromEnv.length > 0) return fromEnv;
    return (this.config.path ?? '/{kind}').replace('{kind}', command.kind);
  }

  private extraHeaders(context?: AdapterContext): Record<string, string> {
    const env = context?.env ?? this.env;
    const headers: Record<string, string> = { ...(this.config.headers ?? {}) };
    for (const [name, variable] of Object.entries(this.config.headersEnv ?? {})) {
      const value = (env[variable] ?? '').trim();
      if (value.length > 0) headers[name] = value;
    }
    return headers;
  }

  translate(command: UniversalCommand, context: AdapterContext): AdapterCall {
    if (!this.manifest.capabilities.commands.includes(command.kind)) {
      throw new BridgeError(
        'UNSUPPORTED_COMMAND',
        `Adapter "${this.manifest.id}" cannot run "${command.kind}".`,
        { adapterId: this.manifest.id, command: command.kind },
      );
    }
    const baseUrl = this.baseUrl();
    if (!baseUrl) {
      throw new BridgeError(
        'PROVIDER_NOT_CONFIGURED',
        `Adapter "${this.manifest.id}" has no base URL.`,
        { adapterId: this.manifest.id, missing: [this.config.baseUrlEnv ?? 'baseUrl'] },
      );
    }
    const path = this.requestPath(command);
    const auth = new AuthResolver(context.env).resolve(this.manifest.auth, this.manifest.id);
    const url = new URL(`${baseUrl}${path.startsWith('/') ? '' : '/'}${path}`);
    for (const [name, value] of Object.entries(auth.query)) url.searchParams.set(name, value);

    const bodyEnv: Record<string, unknown> = {};
    for (const [field, variable] of Object.entries(this.config.bodyEnv ?? {})) {
      const value = (context.env[variable] ?? '').trim();
      if (value.length > 0) bodyEnv[field] = value;
    }

    return {
      transport: 'http',
      url: url.toString(),
      method: this.config.method ?? 'POST',
      headers: {
        accept: 'application/json',
        'content-type': 'application/json',
        ...this.extraHeaders(context),
        ...auth.headers,
      },
      body: translateBody(command, this.config.bodyMap, { ...(this.config.body ?? {}), ...bodyEnv }),
      timeoutMs: this.config.timeoutMs ?? context.timeoutMs,
    };
  }

  normalize(raw: unknown, command: UniversalCommand): UniversalResult {
    const expected = EXPECTED_OUTPUT[command.kind];
    if (raw instanceof Uint8Array) {
      if (raw.length === 0) {
        throw new BridgeError('INVALID_PROVIDER_RESPONSE', 'The provider returned an empty body.', {
          adapterId: this.manifest.id,
        });
      }
      const mime =
        this.config.binaryMime ??
        (expected === 'audio' ? 'audio/mpeg' : expected === 'image' ? 'image/png' : 'application/octet-stream');
      return {
        adapterId: this.manifest.id,
        command: command.kind,
        media: {
          kind: expected,
          uri: `data:${mime};base64,${Buffer.from(raw).toString('base64')}`,
          mimeType: mime,
          bytes: raw.length,
        },
      };
    }
    return normalizeResponse(raw, {
      adapterId: this.manifest.id,
      command,
      expected: EXPECTED_OUTPUT[command.kind],
      ...(this.config.response ? { mapping: this.config.response } : {}),
      ...(this.config.model ? { fallbackModel: this.config.model } : {}),
    });
  }

  /**
   * Real authenticated probe: one GET to the vendor's health or account
   * endpoint. 2xx means the key works. It never reports success without an
   * answer from the vendor.
   */
  async health(): Promise<{ ok: boolean; detail?: string; state?: 'authenticated' | 'quota_exceeded' }> {
    const path = this.config.healthPath;
    const status = this.status();
    if (!status.configured) {
      return { ok: false, detail: `Not configured: ${status.missing.join(', ')}` };
    }
    if (!path) {
      return { ok: false, detail: 'This adapter declares no health endpoint, so the key cannot be checked.' };
    }
    if (typeof fetch !== 'function') return { ok: false, detail: 'No fetch implementation is available.' };
    const baseUrl = this.baseUrl();
    const auth = new AuthResolver(this.env).resolve(this.manifest.auth, this.manifest.id);
    const url = new URL(`${baseUrl}${path.startsWith('/') ? '' : '/'}${path}`);
    try {
      const response = await fetch(url, {
        method: 'GET',
        headers: { accept: 'application/json', ...this.extraHeaders(), ...auth.headers },
        signal: AbortSignal.timeout(15_000),
      });
      if (response.status === 429) return { ok: false, detail: 'Quota exceeded or rate limited (HTTP 429).', state: 'quota_exceeded' };
      if (response.status === 401 || response.status === 403) {
        return { ok: false, detail: `The provider rejected the credential (HTTP ${response.status}).` };
      }
      if (response.status >= 200 && response.status < 300) return { ok: true, state: 'authenticated' };
      return { ok: false, detail: `The provider answered HTTP ${response.status} for ${redactHeaders({ path })}.` };
    } catch (error) {
      return { ok: false, detail: error instanceof Error ? error.message : String(error) };
    }
  }
}

function uniqueCommandsOutputs(commands: UniversalCommandKind[]): MediaOutputKind[] {
  return [...new Set(commands.map((command) => EXPECTED_OUTPUT[command]))];
}
