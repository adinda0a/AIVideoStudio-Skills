/**
 * Adapter manager.
 *
 * The single entry point of the universal bridge: validate the command, find
 * an adapter that can do it, translate the request, run it with timeout and
 * bounded retries, normalize the response, verify the result and log it.
 *
 * Every outcome is a record. A failure is reported with a stable code and a
 * clear reason; the bridge never pretends that media was produced.
 */

import { randomUUID } from 'node:crypto';
import { redactHeaders } from './auth.js';
import {
  assertValidCommand,
  bestAdapter,
  ensureConfigured,
  explainCapabilityGap,
  EXPECTED_OUTPUT,
  rankAdapters,
} from './capabilities.js';
import { BridgeError, isBridgeError, mapHttpStatus } from './errors.js';
import { HttpBridgeAdapter } from './adapters/http.js';
import { BRIDGE_PRESETS } from './adapters/presets.js';
import { REAL_PROVIDER_PRESETS } from './providers.js';
import { AuthResolver } from './auth.js';
import { HostBridgeAdapter, type HostHandler } from './adapters/host.js';
import { AdapterLoader, AdapterRegistry, type AdapterCatalog } from './registry.js';
import { runWithTimeout, withRetry } from './retry.js';
import type {
  AdapterCall,
  AdapterContext,
  BridgeAdapter,
  BridgeExecution,
  BridgeExecutionVerification,
  ProviderState,
  ProviderStatusReport,
  UniversalCommand,
  UniversalResult,
} from './types.js';

export interface AdapterManagerOptions {
  registry?: AdapterRegistry;
  env?: NodeJS.ProcessEnv;
  /** Inject fetch in tests. Default: global fetch. */
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  retries?: number;
  host?: HostBridgeAdapter;
  /** Load the built-in presets. Default true. */
  presets?: boolean;
  /** Load the documented vendor presets. Default true. */
  realProviders?: boolean;
  /** Called after every execution, for a JSONL log or metrics. */
  onExecution?: (execution: BridgeExecution) => void | Promise<void>;
}

export interface BridgeExecuteOptions {
  adapterId?: string;
  retries?: number;
  timeoutMs?: number;
  dryRun?: boolean;
  signal?: AbortSignal;
}

export class AdapterManager {
  readonly registry: AdapterRegistry;
  private readonly env: NodeJS.ProcessEnv;
  private readonly fetchImpl: typeof fetch | undefined;
  private readonly context: AdapterContext;
  private readonly defaultRetries: number;
  private readonly onExecution: ((execution: BridgeExecution) => void | Promise<void>) | undefined;
  private readonly hostAdapter: HostBridgeAdapter;
  /** In-memory execution log, newest last. Capped at 200 records. */
  private executions: BridgeExecution[] = [];

  constructor(options: AdapterManagerOptions = {}) {
    this.registry = options.registry ?? new AdapterRegistry();
    this.env = options.env ?? process.env;
    this.fetchImpl = options.fetchImpl ?? (typeof fetch === 'function' ? fetch : undefined);
    this.context = { env: this.env, timeoutMs: options.timeoutMs ?? 120_000 };
    this.defaultRetries = Math.max(0, options.retries ?? 1);
    this.onExecution = options.onExecution;
    this.hostAdapter = options.host ?? new HostBridgeAdapter();

    if (options.registry === undefined && options.presets !== false) {
      const loader = new AdapterLoader(this.registry, this.env);
      loader.loadDefinitions('preset:bridge', BRIDGE_PRESETS);
      if (options.realProviders !== false) {
        loader.loadDefinitions('preset:providers', REAL_PROVIDER_PRESETS);
      }
      this.registry.register(this.hostAdapter);
    }
  }

  /** Auth headers for a vendor job call. Values never leave the process. */
  authHeaders(adapterId: string): Record<string, string> {
    const adapter = this.registry.require(adapterId);
    return new AuthResolver(this.env).resolve(adapter.manifest.auth, adapterId).headers;
  }

  /**
   * Build a provider job URL from the manifest polling spec. Throws when the
   * adapter has no job API, so the caller can report that limit.
   */
  jobUrl(adapterId: string, jobId: string, kind: 'status' | 'cancel'): string {
    const adapter = this.registry.require(adapterId);
    const spec = adapter.manifest.job;
    if (!spec) throw new BridgeError('UNSUPPORTED_COMMAND', `Adapter "${adapterId}" has no job API.`, { adapterId });
    const path = kind === 'cancel' ? spec.cancel?.path : spec.statusPath;
    if (!path) throw new BridgeError('UNSUPPORTED_COMMAND', `Adapter "${adapterId}" has no cancel endpoint.`, { adapterId });
    const base = typeof (adapter as unknown as { baseUrl?: () => string }).baseUrl === 'function'
      ? (adapter as unknown as { baseUrl: () => string }).baseUrl()
      : '';
    if (!base) throw new BridgeError('PROVIDER_UNAVAILABLE', `Adapter "${adapterId}" has no base URL for job calls.`, { adapterId });
    const resolved = path.replace('{jobId}', encodeURIComponent(jobId));
    return `${base}${resolved.startsWith('/') ? '' : '/'}${resolved}`;
  }

  /** Replace the unattached host adapter with one that has a handler. */
  attachHost(handler: HostHandler): HostBridgeAdapter {
    this.registry.unregister(this.hostAdapter.manifest.id);
    const adapter = new HostBridgeAdapter(handler);
    this.registry.register(adapter);
    return adapter;
  }

  catalog(): AdapterCatalog {
    return this.registry.catalog();
  }

  /** Recent bridge executions, oldest first. Secrets are already redacted. */
  recentExecutions(limit = 20): BridgeExecution[] {
    const size = Math.max(1, Math.min(200, limit));
    return this.executions.slice(-size);
  }

  /** Adapters for a command with their score and gaps. */
  match(command: UniversalCommand): Array<{
    adapterId: string;
    score: number;
    configured: boolean;
    gaps: string[];
    limits: string[];
  }> {
    return rankAdapters(this.registry.all(), command).map((entry) => ({
      adapterId: entry.adapter.manifest.id,
      score: entry.score,
      configured: entry.configured,
      gaps: entry.gaps,
      limits: entry.limitIssues,
    }));
  }

  /** Explain why a command cannot run, without running it. */
  explain(kind: UniversalCommand['kind']): ReturnType<typeof explainCapabilityGap> {
    return explainCapabilityGap(this.registry.all(), kind);
  }

  /**
   * Lifecycle state of every adapter. "configured" means the settings exist.
   * Only a real probe moves an adapter to "authenticated".
   */
  providerStatuses(): ProviderStatusReport[] {
    return this.registry.all().map((adapter) => {
      const status = adapter.status();
      const report: ProviderStatusReport = {
        adapterId: adapter.manifest.id,
        state: status.configured ? 'configured' : 'not_configured',
        configured: status.configured,
        missing: status.missing,
        verified: false,
        ...(status.reason ? { detail: status.reason } : {}),
      };
      return report;
    });
  }

  /**
   * Send one real authenticated probe to a provider. Reports NOT VERIFIED when
   * the adapter has no health endpoint, so a key is never assumed to work.
   */
  async probe(adapterId: string): Promise<ProviderStatusReport> {
    const adapter = this.registry.require(adapterId);
    const status = adapter.status();
    if (!status.configured) {
      return {
        adapterId,
        state: 'not_configured',
        configured: false,
        missing: status.missing,
        verified: false,
        ...(status.reason ? { detail: status.reason } : {}),
        checkedAt: new Date().toISOString(),
      };
    }
    if (!adapter.health) {
      return {
        adapterId,
        state: 'configured',
        configured: true,
        missing: [],
        verified: false,
        detail: 'This adapter has no health probe. The credential is NOT VERIFIED.',
        checkedAt: new Date().toISOString(),
      };
    }
    const health = await adapter.health();
    const state: ProviderState = health.ok
      ? 'authenticated'
      : health.state === 'quota_exceeded'
        ? 'quota_exceeded'
        : 'configured';
    return {
      adapterId,
      state,
      configured: true,
      missing: [],
      verified: health.ok,
      ...(health.detail ? { detail: health.detail } : {}),
      checkedAt: new Date().toISOString(),
    };
  }

  /** Sum of the cost estimates recorded in this process. Not a bill. */
  costSummary(): { executions: number; estimatedUsd: number } {
    const estimatedUsd = this.executions.reduce(
      (sum, execution) => sum + (execution.result?.usage?.costUsd ?? 0),
      0,
    );
    return { executions: this.executions.length, estimatedUsd: Math.round(estimatedUsd * 1e6) / 1e6 };
  }

  /** Build the request without sending it. Never returns a credential value. */
  preview(command: UniversalCommand, options: BridgeExecuteOptions = {}): BridgeExecution {
    const start = Date.now();
    try {
      assertValidCommand(command);
      const adapter = this.selectAdapter(command, options.adapterId);
      ensureConfigured(adapter);
      const call = adapter.translate(command, this.context);
      return {
        executionId: randomUUID(),
        adapterId: adapter.manifest.id,
        adapterName: adapter.manifest.name,
        command: command.kind,
        status: 'dry_run',
        ...(call.transport === 'http'
          ? { request: { ...call, headers: redactHeaders(call.headers) } }
          : {}),
        verifications: [],
        attempts: 0,
        durationMs: Date.now() - start,
        warnings: ['Dry run: no request was sent.'],
      };
    } catch (error) {
      return this.failure(command, options.adapterId ?? 'none', 'none', 0, start, error);
    }
  }

  async execute(command: UniversalCommand, options: BridgeExecuteOptions = {}): Promise<BridgeExecution> {
    const start = Date.now();
    const executionId = randomUUID();
    let adapterId = options.adapterId ?? 'none';
    let adapterName = 'none';
    let attempts = 0;

    try {
      assertValidCommand(command);
      const adapter = this.selectAdapter(command, options.adapterId);
      adapterId = adapter.manifest.id;
      adapterName = adapter.manifest.name;
      ensureConfigured(adapter);

      const call = adapter.translate(command, this.context);
      const request =
        call.transport === 'http'
          ? { ...call, url: call.url, headers: redactHeaders(call.headers) }
          : undefined;

      if (options.dryRun) {
        const execution: BridgeExecution = {
          executionId,
          adapterId,
          adapterName,
          command: command.kind,
          status: 'dry_run',
          ...(request ? { request } : {}),
          verifications: [],
          attempts: 0,
          durationMs: Date.now() - start,
          warnings: ['Dry run: no request was sent.'],
        };
        await this.record(execution);
        return execution;
      }

      const retries = Math.max(0, options.retries ?? this.defaultRetries);
      const run = await withRetry(
        async () => {
          attempts += 1;
          const raw = await this.invoke(adapter, call, options);
          if (raw.status < 200 || raw.status >= 300) {
            throw new BridgeError(mapHttpStatus(raw.status), `Provider returned HTTP ${raw.status}.`, {
              adapterId,
              status: raw.status,
              body: typeof raw.body === 'string' ? raw.body.slice(0, 500) : raw.body,
            });
          }
          return adapter.normalize(raw.body, command);
        },
        {
          retries,
          backoffMs: 250,
          onRetry: (_attempt, _error, delayMs) => {
            void delayMs;
          },
        },
      );

      const verifications = verifyResult(resultOrThrow(run.value), command);
      const failed = verifications.filter((entry) => !entry.passed);
      const result = run.value;
      const estimate = estimateCost(adapter.manifest.pricing, command);
      result.usage = {
        ...(result.usage ?? {}),
        latencyMs: Date.now() - start,
        ...(estimate !== undefined ? { costUsd: estimate } : {}),
      };
      const execution: BridgeExecution = {
        executionId,
        adapterId,
        adapterName,
        command: command.kind,
        status: failed.length > 0 ? 'failed' : result.media.pending ? 'pending' : 'success',
        result,
        ...(request ? { request } : {}),
        verifications,
        attempts: run.attempts,
        durationMs: Date.now() - start,
        warnings: result.media.pending
          ? [`The provider queued the job${result.media.jobId ? ` (${result.media.jobId})` : ''}. The asset is not ready yet.`]
          : [],
        ...(failed.length > 0
          ? {
              error: {
                code: 'BRIDGE_VERIFICATION_FAILED',
                message: failed.map((entry) => entry.detail ?? entry.description).join('; '),
                details: { failed },
              },
            }
          : {}),
      };
      await this.record(execution);
      return execution;
    } catch (error) {
      const execution = this.failure(command, adapterId, adapterName, attempts, start, error, executionId);
      await this.record(execution);
      return execution;
    }
  }

  private selectAdapter(command: UniversalCommand, adapterId?: string): BridgeAdapter {
    if (adapterId) {
      const adapter = this.registry.require(adapterId);
      if (!adapter.manifest.capabilities.commands.includes(command.kind)) {
        throw new BridgeError(
          'UNSUPPORTED_COMMAND',
          `Adapter "${adapterId}" does not support "${command.kind}".`,
          { adapterId, command: command.kind, supported: adapter.manifest.capabilities.commands },
        );
      }
      return adapter;
    }
    const best = bestAdapter(this.registry.all(), command);
    if (!best) {
      const gap = this.explain(command.kind);
      throw new BridgeError('NO_CAPABLE_ADAPTER', gap.reason, { gap });
    }
    return best.adapter;
  }

  private async invoke(
    adapter: BridgeAdapter,
    call: AdapterCall,
    options: BridgeExecuteOptions,
  ): Promise<{ status: number; body: unknown }> {
    const timeoutMs = options.timeoutMs ?? call.timeoutMs;

    if (call.transport === 'host') {
      const host = adapter as HostBridgeAdapter;
      const response = await runWithTimeout(
        (signal) =>
          host.invoke(call.command, {
            ...this.context,
            ...(adapter.manifest.local ? { signal } : {}),
          }),
        { timeoutMs, ...(options.signal ? { signal: options.signal } : {}) },
      ).catch((error: unknown) => {
        if (error instanceof Error && error.name === 'AbortError') {
          throw new BridgeError('PROVIDER_TIMEOUT', `The host did not finish within ${timeoutMs} ms.`, { timeoutMs });
        }
        throw error;
      });
      return { status: response.status, body: response.body };
    }

    if (adapter.manifest.transport === 'http' && adapter instanceof HttpBridgeAdapter) {
      if (!this.fetchImpl) {
        throw new BridgeError('PROVIDER_UNAVAILABLE', 'No fetch implementation is available in this runtime.', {});
      }
      const fetchImpl = this.fetchImpl;
      return runWithTimeout(
        async (signal) => {
          const response = await fetchImpl(call.url, {
            method: call.method,
            headers: call.headers,
            ...(call.body === undefined ? {} : { body: JSON.stringify(call.body) }),
            signal,
          });
          if (adapter.manifest.binary) {
            return { status: response.status, body: new Uint8Array(await response.arrayBuffer()) };
          }
          const text = await response.text();
          let parsed: unknown = text;
          if (text.trim().length > 0) {
            try {
              parsed = JSON.parse(text);
            } catch {
              parsed = text;
            }
          } else {
            parsed = {};
          }
          return { status: response.status, body: parsed };
        },
        { timeoutMs, ...(options.signal ? { signal: options.signal } : {}) },
      );
    }

    throw new BridgeError(
      'UNSUPPORTED_COMMAND',
      `Adapter "${adapter.manifest.id}" uses transport "${adapter.manifest.transport}", which has no runner.`,
      { adapterId: adapter.manifest.id },
    );
  }

  private failure(
    command: UniversalCommand,
    adapterId: string,
    adapterName: string,
    attempts: number,
    start: number,
    error: unknown,
    executionId = randomUUID(),
  ): BridgeExecution {
    const code = isBridgeError(error) ? error.bridgeCode : 'PROVIDER_UNAVAILABLE';
    return {
      executionId,
      adapterId,
      adapterName,
      command: command.kind,
      status: 'failed',
      verifications: [],
      attempts,
      durationMs: Date.now() - start,
      warnings: [],
      error: {
        code,
        message: error instanceof Error ? error.message : String(error),
        ...(isBridgeError(error) && error.details !== undefined ? { details: error.details } : {}),
      },
    };
  }

  private async record(execution: BridgeExecution): Promise<void> {
    this.executions.push(execution);
    if (this.executions.length > 200) this.executions.shift();
    if (!this.onExecution) return;
    try {
      await this.onExecution(execution);
    } catch {
      // Logging must never change the outcome of a request.
    }
  }
}

/** Cost hint from the manifest. This is an estimate, never a quote. */
function estimateCost(
  pricing: import('./types.js').AdapterPricing | undefined,
  command: UniversalCommand,
): number | undefined {
  if (!pricing) return undefined;
  if (pricing.usdPerRequest !== undefined) return pricing.usdPerRequest;
  if (pricing.usdPerSecond !== undefined && command.durationSeconds !== undefined) {
    return Math.round(pricing.usdPerSecond * command.durationSeconds * 1e6) / 1e6;
  }
  if (pricing.usdPerThousandCharacters !== undefined) {
    const text = command.text ?? command.prompt ?? '';
    return Math.round((pricing.usdPerThousandCharacters * text.length) / 1000 * 1e6) / 1e6;
  }
  return undefined;
}

function resultOrThrow(result: UniversalResult): UniversalResult {
  if (!result || !result.media) {
    throw new BridgeError('INVALID_PROVIDER_RESPONSE', 'The adapter returned no media object.', {});
  }
  return result;
}

/** Real checks on the normalized result. */
export function verifyResult(
  result: UniversalResult,
  command: UniversalCommand,
): BridgeExecutionVerification[] {
  const expected = EXPECTED_OUTPUT[command.kind];
  const checks: BridgeExecutionVerification[] = [
    {
      description: `The output kind is ${expected}.`,
      passed: result.media.kind === expected,
      detail: `Got "${result.media.kind}".`,
    },
  ];

  if (expected === 'text') {
    const text = result.media.text ?? '';
    checks.push({
      description: 'The provider returned text.',
      passed: text.trim().length > 0,
      detail: text.trim().length > 0 ? `${text.length} characters.` : 'No text.',
    });
  } else {
    const hasAsset = typeof result.media.uri === 'string' && result.media.uri.trim().length > 0;
    checks.push({
      description: 'The provider returned an asset URL or a job id.',
      passed: hasAsset || (result.media.pending === true && typeof result.media.jobId === 'string'),
      detail: hasAsset ? result.media.uri : result.media.jobId ? `Job ${result.media.jobId}` : 'Nothing returned.',
    });
  }

  if (typeof result.media.durationSeconds === 'number') {
    checks.push({
      description: 'The reported duration is positive.',
      passed: result.media.durationSeconds > 0,
      detail: `${result.media.durationSeconds}s`,
    });
  }

  if (
    command.durationSeconds !== undefined &&
    typeof result.media.durationSeconds === 'number' &&
    result.media.durationSeconds > command.durationSeconds * 1.5 &&
    !result.media.pending
  ) {
    checks.push({
      description: 'The duration is close to the request.',
      passed: false,
      detail: `Asked for ${command.durationSeconds}s, got ${result.media.durationSeconds}s.`,
    });
  }

  return checks;
}
