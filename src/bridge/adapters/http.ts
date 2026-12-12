/**
 * Generic HTTP adapter.
 *
 * One adapter class covers any vendor that accepts a JSON request and returns
 * a JSON object with a media URL or a job id. Vendor differences live in the
 * configuration: path, body map, response paths and auth.
 *
 * The adapter never calls a private endpoint: the base URL and the auth
 * variable are configuration, and the docs URL is for the user.
 */

import { BridgeError } from '../errors.js';
import { AuthResolver } from '../auth.js';
import { adapterStatus } from '../registry.js';
import { normalizeResponse, translateBody, type ResponseMapping } from '../translator.js';
import type {
  AdapterCall,
  AdapterCapabilities,
  AdapterConfigStatus,
  AdapterContext,
  AdapterManifest,
  AdapterAuthScheme,
  BridgeAdapter,
  BridgeFeature,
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
  method?: 'POST' | 'GET' | 'PUT' | 'PATCH' | 'DELETE';
  auth: AdapterAuthScheme;
  commands: UniversalCommandKind[];
  features?: BridgeFeature[];
  outputs?: MediaOutputKind[];
  capabilities?: Partial<AdapterCapabilities>;
  /** Map of provider body field to universal field path. */
  bodyMap?: Record<string, string>;
  /** Static body values that every request needs, for example { model: "x" }. */
  body?: Record<string, unknown>;
  headers?: Record<string, string>;
  response?: ResponseMapping;
  model?: string;
  timeoutMs?: number;
  /** True when the vendor answers with a job id before the asset exists. */
  async?: boolean;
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
    const path = (this.config.path ?? '/{kind}').replace('{kind}', command.kind);
    const auth = new AuthResolver(context.env).resolve(this.manifest.auth, this.manifest.id);
    const url = new URL(`${baseUrl}${path.startsWith('/') ? '' : '/'}${path}`);
    for (const [name, value] of Object.entries(auth.query)) url.searchParams.set(name, value);

    return {
      transport: 'http',
      url: url.toString(),
      method: this.config.method ?? 'POST',
      headers: {
        accept: 'application/json',
        'content-type': 'application/json',
        ...(this.config.headers ?? {}),
        ...auth.headers,
      },
      body: translateBody(command, this.config.bodyMap, this.config.body ?? {}),
      timeoutMs: context.timeoutMs,
    };
  }

  normalize(raw: unknown, command: UniversalCommand): UniversalResult {
    return normalizeResponse(raw, {
      adapterId: this.manifest.id,
      command,
      expected: EXPECTED_OUTPUT[command.kind],
      ...(this.config.response ? { mapping: this.config.response } : {}),
      ...(this.config.model ? { fallbackModel: this.config.model } : {}),
    });
  }
}

function uniqueCommandsOutputs(commands: UniversalCommandKind[]): MediaOutputKind[] {
  return [...new Set(commands.map((command) => EXPECTED_OUTPUT[command]))];
}
