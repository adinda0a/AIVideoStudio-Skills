/**
 * AI provider layer.
 *
 * No AI capability runs without a real provider. The registry routes a
 * capability (image generation, scene detection, translation, ...) to the
 * first configured provider. An HTTP provider is included for any vendor that
 * exposes a JSON endpoint; when it is not configured, skills fail with
 * PROVIDER_UNAVAILABLE instead of pretending to work.
 */

import { SkillError } from '../core/errors.js';

export type AiCapability =
  | 'image-generation'
  | 'video-generation'
  | 'background-removal'
  | 'object-removal'
  | 'image-enhancement'
  | 'video-enhancement'
  | 'scene-detection'
  | 'subject-detection'
  | 'tracking'
  | 'creative-suggestion'
  | 'speech-to-text'
  | 'translation';

export interface AiProviderInfo {
  id: string;
  name: string;
  capabilities: AiCapability[];
  configured: boolean;
  models?: string[];
}

export interface AiRequest {
  capability: AiCapability;
  payload: Record<string, unknown>;
}

export interface AiResponse<T = Record<string, unknown>> {
  providerId: string;
  capability: AiCapability;
  output: T;
  usage?: { costUsd?: number; latencyMs?: number };
}

export interface AiProvider {
  info: AiProviderInfo;
  run(request: AiRequest): Promise<AiResponse>;
}

export class AiProviderRegistry {
  private providers: AiProvider[] = [];

  register(provider: AiProvider): void {
    if (this.providers.some((candidate) => candidate.info.id === provider.info.id)) {
      throw new SkillError('INVALID_SKILL_DEFINITION', `AI provider "${provider.info.id}" is already registered.`, {
        providerId: provider.info.id,
      });
    }
    this.providers.push(provider);
  }

  unregister(providerId: string): void {
    this.providers = this.providers.filter((provider) => provider.info.id !== providerId);
  }

  list(): AiProviderInfo[] {
    return this.providers.map((provider) => provider.info);
  }

  find(capability: AiCapability): AiProvider | undefined {
    return this.providers.find(
      (provider) => provider.info.configured && provider.info.capabilities.includes(capability),
    );
  }

  supports(capability: AiCapability): boolean {
    return this.find(capability) !== undefined;
  }

  require(capability: AiCapability): AiProvider {
    const provider = this.find(capability);
    if (!provider) {
      throw new SkillError(
        'PROVIDER_UNAVAILABLE',
        `No AI provider is configured for "${capability}". Connect a provider and set its key first.`,
        { capability, known: this.list() },
      );
    }
    return provider;
  }

  async run<T = Record<string, unknown>>(
    capability: AiCapability,
    payload: Record<string, unknown>,
  ): Promise<AiResponse<T>> {
    const provider = this.require(capability);
    const started = Date.now();
    const response = await provider.run({ capability, payload });
    return {
      ...response,
      output: response.output as T,
      usage: { latencyMs: Date.now() - started, ...response.usage },
    };
  }
}

export interface HttpProviderConfig {
  id: string;
  name: string;
  baseUrl: string;
  apiKey?: string;
  model?: string;
  capabilities: AiCapability[];
  /** Path template. {capability} is replaced. Default: "/{capability}". */
  pathTemplate?: string;
  timeoutMs?: number;
}

/**
 * POST JSON to a provider endpoint.
 * Request body: { capability, model, payload }.
 * Expected response: { output: {...} } or the output object itself.
 */
export class HttpAiProvider implements AiProvider {
  readonly info: AiProviderInfo;
  private readonly config: HttpProviderConfig;

  constructor(config: HttpProviderConfig) {
    this.config = config;
    this.info = {
      id: config.id,
      name: config.name,
      capabilities: [...config.capabilities],
      configured: config.baseUrl.trim().length > 0,
      ...(config.model ? { models: [config.model] } : {}),
    };
  }

  async run(request: AiRequest): Promise<AiResponse> {
    if (!this.info.capabilities.includes(request.capability)) {
      throw new SkillError('PROVIDER_UNAVAILABLE', `Provider "${this.info.id}" does not support ${request.capability}.`, {
        capability: request.capability,
      });
    }
    const path = (this.config.pathTemplate ?? '/{capability}').replace('{capability}', request.capability);
    const url = `${this.config.baseUrl.replace(/\/$/, '')}${path}`;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), this.config.timeoutMs ?? 60_000);
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          ...(this.config.apiKey ? { authorization: `Bearer ${this.config.apiKey}` } : {}),
        },
        body: JSON.stringify({
          capability: request.capability,
          model: this.config.model,
          payload: request.payload,
        }),
        signal: controller.signal,
      });
      if (!response.ok) {
        throw new SkillError('SKILL_FAILED', `AI provider returned HTTP ${response.status}.`, {
          status: response.status,
          body: (await response.text()).slice(0, 500),
        });
      }
      const body = (await response.json()) as { output?: unknown } | Record<string, unknown>;
      const output =
        typeof body === 'object' && body !== null && 'output' in body ? (body as { output: unknown }).output : body;
      return {
        providerId: this.info.id,
        capability: request.capability,
        output: output as Record<string, unknown>,
      };
    } catch (error) {
      if (error instanceof SkillError) throw error;
      const reason = error instanceof Error ? error.message : String(error);
      throw new SkillError('PROVIDER_UNAVAILABLE', `AI provider request failed: ${reason}`, { url });
    } finally {
      clearTimeout(timeout);
    }
  }
}

/** Build a registry from AIVS_AI_* environment variables. */
export function createAiRegistryFromEnv(env: NodeJS.ProcessEnv = process.env): AiProviderRegistry {
  const registry = new AiProviderRegistry();
  const baseUrl = env.AIVS_AI_BASE_URL?.trim();
  const capabilities = (env.AIVS_AI_CAPABILITIES ?? '')
    .split(',')
    .map((item) => item.trim())
    .filter((item): item is AiCapability => item.length > 0);
  if (baseUrl) {
    registry.register(
      new HttpAiProvider({
        id: env.AIVS_AI_PROVIDER_ID?.trim() || 'http-provider',
        name: env.AIVS_AI_PROVIDER_NAME?.trim() || 'HTTP AI provider',
        baseUrl,
        ...(env.AIVS_AI_API_KEY ? { apiKey: env.AIVS_AI_API_KEY } : {}),
        ...(env.AIVS_AI_MODEL ? { model: env.AIVS_AI_MODEL } : {}),
        capabilities,
        ...(env.AIVS_AI_PATH_TEMPLATE ? { pathTemplate: env.AIVS_AI_PATH_TEMPLATE } : {}),
      }),
    );
  }
  return registry;
}
