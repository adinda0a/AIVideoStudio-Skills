/**
 * Generation job runner.
 *
 * Real asynchronous flow: create the record, submit the provider request, poll
 * the documented job endpoint with the documented status values, and only then
 * report COMPLETED with the provider asset. A 200 response with a job id is
 * SUBMITTED, not success. Every state change is written to disk.
 */

import { randomUUID } from 'node:crypto';
import { BridgeError } from '../bridge/errors.js';
import { readPath } from '../bridge/translator.js';
import type { AdapterManager } from '../bridge/manager.js';
import type { UniversalCommand, UniversalResult } from '../bridge/types.js';
import type { JobStore } from './store.js';
import {
  isTerminal,
  type JobError,
  type JobEvent,
  type JobRecord,
  type JobResult,
  type JobStatus,
} from './types.js';

export interface JobRunnerOptions {
  store: JobStore;
  bridge: AdapterManager;
  fetchImpl?: typeof fetch;
  /** First wait between polls. Default 2500 ms. */
  pollIntervalMs?: number;
  /** Longest wait between polls. Default 15000 ms. */
  maxPollIntervalMs?: number;
  /** Attempts for transient poll failures. Default 5. */
  maxAttempts?: number;
  /** Default job lifetime. Default 900 s. */
  timeoutSeconds?: number;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
  /** Receives each saved record, for logs or push notifications. */
  onUpdate?: (job: JobRecord) => void;
}

export interface CreateJobOptions {
  adapterId?: string;
  timeoutSeconds?: number;
  webhookUrl?: string;
  ownerId?: string;
}

export interface RunOptions {
  /** Override the poll interval, mostly for tests. */
  pollIntervalMs?: number;
  signal?: AbortSignal;
}

export class GenerationJobRunner {
  readonly store: JobStore;
  private readonly bridge: AdapterManager;
  private readonly fetchImpl: typeof fetch | undefined;
  private readonly pollIntervalMs: number;
  private readonly maxPollIntervalMs: number;
  private readonly maxAttempts: number;
  private readonly timeoutSeconds: number;
  private readonly clock: () => number;
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly onUpdate: ((job: JobRecord) => void) | undefined;
  private running = new Set<string>();

  constructor(options: JobRunnerOptions) {
    this.store = options.store;
    this.bridge = options.bridge;
    this.fetchImpl = options.fetchImpl ?? (typeof fetch === 'function' ? fetch : undefined);
    this.pollIntervalMs = options.pollIntervalMs ?? 2_500;
    this.maxPollIntervalMs = options.maxPollIntervalMs ?? 15_000;
    this.maxAttempts = options.maxAttempts ?? 5;
    this.timeoutSeconds = options.timeoutSeconds ?? 900;
    this.clock = options.now ?? Date.now;
    this.sleep = options.sleep ?? ((ms) => new Promise((done) => setTimeout(done, ms)));
    this.onUpdate = options.onUpdate;
  }

  async create(command: UniversalCommand, options: CreateJobOptions = {}): Promise<JobRecord> {
    const now = this.clock();
    const record: JobRecord = {
      id: `job-${randomUUID().slice(0, 12)}`,
      command: command.kind,
      request: command,
      status: 'QUEUED',
      progress: 0,
      attempts: 0,
      maxAttempts: this.maxAttempts,
      createdAt: new Date(now).toISOString(),
      updatedAt: new Date(now).toISOString(),
      deadlineAt: new Date(now + (options.timeoutSeconds ?? this.timeoutSeconds) * 1000).toISOString(),
      events: [{ at: new Date(now).toISOString(), status: 'QUEUED', message: 'Job created.' }],
      ...(options.webhookUrl ? { webhookUrl: options.webhookUrl } : {}),
      ...(options.ownerId ? { ownerId: options.ownerId } : {}),
    };
    await this.store.save(record);
    this.onUpdate?.(record);
    return record;
  }

  async get(jobId: string): Promise<JobRecord | undefined> {
    return this.store.load(jobId);
  }

  async list(limit = 50): Promise<JobRecord[]> {
    return this.store.list(limit);
  }

  /**
   * Send the provider request. A returned job id moves the record to
   * SUBMITTED; a returned asset still has to be downloaded, so it becomes
   * COMPLETED only when the media is known to exist.
   */
  async submit(jobId: string, options: { adapterId?: string } = {}): Promise<JobRecord> {
    const record = await this.require(jobId);
    if (isTerminal(record.status)) return record;

    const execution = await this.bridge.execute(record.request, {
      ...(options.adapterId ? { adapterId: options.adapterId } : {}),
    });
    record.attempts = Math.max(1, execution.attempts + record.attempts);
    record.adapterId = execution.adapterId;

    if (execution.status === 'failed' || !execution.result) {
      return this.fail(record, {
        code: execution.error?.code ?? 'PROVIDER_UNAVAILABLE',
        message: execution.error?.message ?? 'The provider call failed.',
        ...(execution.error?.details === undefined ? {} : { details: execution.error.details }),
      });
    }

    const result = execution.result;
    const media = result.media;
    if (media.pending || (!media.uri && !media.text && media.jobId)) {
      record.providerJobId = media.jobId;
      record.providerStatus = media.providerStatus;
      record.status = 'SUBMITTED';
      record.progress = typeof execution.result.progress === 'number' ? execution.result.progress : 5;
      record.submittedAt = new Date(this.clock()).toISOString();
      record.nextPollAt = new Date(this.clock() + this.pollIntervalMs).toISOString();
      if (record.providerJobId) {
        record.events.push({
          at: new Date(this.clock()).toISOString(),
          status: 'SUBMITTED',
          message: `Provider job ${record.providerJobId} accepted; the asset is not ready.`,
          ...(record.providerStatus ? { providerStatus: record.providerStatus } : {}),
        });
      } else {
        record.events.push({
          at: new Date(this.clock()).toISOString(),
          status: 'SUBMITTED',
          message: 'The provider is working but returned no job id; polling cannot continue.',
        });
      }
      return this.save(record);
    }

    const jobResult = toJobResult(result);
    record.status = 'COMPLETED';
    record.progress = 100;
    record.result = jobResult;
    record.completedAt = new Date(this.clock()).toISOString();
    record.events.push({
      at: new Date(this.clock()).toISOString(),
      status: 'COMPLETED',
      message: 'The provider returned the media directly.',
      ...(record.providerStatus ? { providerStatus: record.providerStatus } : {}),
    });
    return this.save(record);
  }

  /** Poll the provider once. Does nothing for a finished job. */
  async pollOnce(jobId: string): Promise<JobRecord> {
    const record = await this.require(jobId);
    if (isTerminal(record.status)) return record;
    if (record.status === 'QUEUED') return this.submit(jobId);

    const now = this.clock();
    if (record.deadlineAt && now > Date.parse(record.deadlineAt)) {
      return this.finalize(record, 'TIMEOUT', {
        code: 'JOB_TIMEOUT',
        message: `The job passed its ${this.timeoutSeconds}s deadline before the provider finished.`,
      });
    }
    if (!record.adapterId) {
      return this.fail(record, { code: 'INVALID_PROVIDER_RESPONSE', message: 'The job has no adapter.' });
    }
    const adapter = this.bridge.registry.get(record.adapterId);
    if (!adapter) {
      return this.fail(record, {
        code: 'ADAPTER_NOT_FOUND',
        message: `Adapter "${record.adapterId}" is no longer registered.`,
      });
    }
    const spec = adapter.manifest.job;
    if (!spec) {
      return this.fail(record, {
        code: 'UNSUPPORTED_COMMAND',
        message: `Adapter "${record.adapterId}" declares no job API, so the async result cannot be followed.`,
      });
    }
    if (!record.providerJobId) {
      return this.fail(record, {
        code: 'INVALID_PROVIDER_RESPONSE',
        message: 'The provider returned no job id, so the status cannot be checked.',
      });
    }
    if (!this.fetchImpl) {
      return this.fail(record, { code: 'PROVIDER_UNAVAILABLE', message: 'No fetch implementation is available.' });
    }

    let url: string;
    try {
      url = this.bridge.jobUrl(record.adapterId, record.providerJobId, 'status');
    } catch (error) {
      return this.fail(record, errorToJobError(error));
    }

    let status: number;
    let payload: unknown;
    try {
      const response = await this.fetchImpl(url, {
        method: spec.method ?? 'GET',
        headers: { accept: 'application/json', ...this.bridge.authHeaders(record.adapterId) },
        signal: AbortSignal.timeout(30_000),
      });
      status = response.status;
      const text = await response.text();
      payload = text.trim().length > 0 ? safeJson(text) : {};
    } catch (error) {
      return this.transient(record, {
        code: 'NETWORK_ERROR',
        message: `Poll failed: ${error instanceof Error ? error.message : String(error)}`,
      });
    }

    if (status === 401 || status === 403) {
      return this.fail(record, {
        code: 'ADAPTER_AUTH_FAILED',
        message: `The provider rejected the credential while polling (HTTP ${status}).`,
      });
    }
    if (status === 429) {
      return this.transient(record, {
        code: 'PROVIDER_RATE_LIMITED',
        message: 'The provider rate limited the status poll.',
      });
    }
    if (status >= 500) {
      return this.transient(record, {
        code: 'PROVIDER_UNAVAILABLE',
        message: `The provider answered HTTP ${status} while polling.`,
      });
    }
    if (status < 200 || status >= 300) {
      return this.fail(record, {
        code: 'PROVIDER_REJECTED',
        message: `The provider answered HTTP ${status} for the job status.`,
      });
    }

    return this.applyProviderPayload(record, payload, spec.statusPathInBody ?? 'status');
  }

  /** Run the job to a terminal state. */
  async run(jobId: string, options: RunOptions = {}): Promise<JobRecord> {
    if (this.running.has(jobId)) return this.require(jobId);
    this.running.add(jobId);
    try {
      let record = await this.require(jobId);
      if (record.status === 'QUEUED') record = await this.submit(jobId);
      let guard = 0;
      const interval = Math.max(0, options.pollIntervalMs ?? this.pollIntervalMs);
      while (!isTerminal(record.status) && record.status !== 'DOWNLOADING') {
        if (options.signal?.aborted) {
          return this.finalize(record, 'CANCELLED', {
            code: 'JOB_CANCELLED',
            message: 'The caller cancelled the wait. The provider job may still run.',
          });
        }
        if (guard >= 2_000) {
          return this.finalize(record, 'TIMEOUT', {
            code: 'JOB_TIMEOUT',
            message: 'The job exceeded the poll limit.',
          });
        }
        guard += 1;
        const waitMs = record.nextPollAt
          ? Math.max(0, Date.parse(record.nextPollAt) - this.clock())
          : interval;
        if (waitMs > 0) await this.sleep(Math.min(waitMs, this.maxPollIntervalMs));
        record = await this.pollOnce(jobId);
        if (!isTerminal(record.status) && !record.nextPollAt) {
          record.nextPollAt = new Date(this.clock() + interval).toISOString();
          record = await this.save(record);
        }
      }
      return record;
    } finally {
      this.running.delete(jobId);
    }
  }

  /** Cancel a job. Uses the provider cancel endpoint when the manifest has one. */
  async cancel(jobId: string): Promise<JobRecord> {
    const record = await this.require(jobId);
    if (isTerminal(record.status)) return record;
    const notes: string[] = [];
    if (record.adapterId && record.providerJobId && this.fetchImpl) {
      const spec = this.bridge.registry.get(record.adapterId)?.manifest.job;
      if (spec?.cancel) {
        try {
          const url = this.bridge.jobUrl(record.adapterId, record.providerJobId, 'cancel');
          const response = await this.fetchImpl(url, {
            method: spec.cancel.method,
            headers: this.bridge.authHeaders(record.adapterId),
            signal: AbortSignal.timeout(20_000),
          });
          notes.push(
            response.status >= 200 && response.status < 300
              ? 'The provider accepted the cancel request.'
              : `The provider answered HTTP ${response.status} to the cancel request.`,
          );
        } catch (error) {
          notes.push(`The cancel request failed: ${error instanceof Error ? error.message : String(error)}`);
        }
      } else {
        notes.push('This provider has no cancel endpoint, so only the local record was cancelled.');
      }
    }
    return this.finalize(record, 'CANCELLED', {
      code: 'JOB_CANCELLED',
      message: ['The job was cancelled locally.', ...notes].join(' '),
    });
  }

  /**
   * Resume every unfinished job from disk. This is what makes a job survive an
   * app restart: the records are reloaded and the wait continues.
   */
  async resumeAll(): Promise<string[]> {
    const records = await this.store.nonTerminal();
    const ids: string[] = [];
    for (const record of records) {
      ids.push(record.id);
      if (record.status === 'QUEUED' || record.providerJobId) {
        void this.run(record.id).catch(() => undefined);
      }
    }
    return ids;
  }

  /** Provider webhook payload. Accepts the same shape as a status poll. */
  async applyWebhook(jobId: string, payload: unknown): Promise<JobRecord> {
    const record = await this.require(jobId);
    if (isTerminal(record.status)) return record;
    const spec = record.adapterId
      ? this.bridge.registry.get(record.adapterId)?.manifest.job
      : undefined;
    return this.applyProviderPayload(record, payload, spec?.statusPathInBody ?? 'status');
  }

  /** Mark the download step so a slow asset transfer is visible. */
  async markDownloading(jobId: string, message = 'Downloading the provider asset.'): Promise<JobRecord> {
    const record = await this.require(jobId);
    if (record.status === 'COMPLETED') return record;
    record.status = 'DOWNLOADING';
    record.events.push({ at: new Date(this.clock()).toISOString(), status: 'DOWNLOADING', message });
    return this.save(record);
  }

  /** Attach the saved media asset to the job record. */
  async attachAsset(jobId: string, assetId: string, localPath?: string): Promise<JobRecord> {
    const record = await this.require(jobId);
    record.assetId = assetId;
    if (record.result) {
      record.result = { ...record.result, ...(localPath ? { localPath } : {}) };
    }
    if (record.status !== 'COMPLETED') {
      record.status = 'COMPLETED';
      record.progress = 100;
      record.completedAt = new Date(this.clock()).toISOString();
      record.events.push({
        at: new Date(this.clock()).toISOString(),
        status: 'COMPLETED',
        message: `Asset ${assetId} saved.`,
      });
    }
    return this.save(record);
  }

  async markFailed(jobId: string, error: JobError): Promise<JobRecord> {
    const record = await this.require(jobId);
    return this.fail(record, error);
  }

  private async applyProviderPayload(
    record: JobRecord,
    payload: unknown,
    statusPath: string,
  ): Promise<JobRecord> {
    const adapter = record.adapterId ? this.bridge.registry.get(record.adapterId) : undefined;
    const spec = adapter?.manifest.job;
    const providerStatus = String(readPath(payload, statusPath) ?? '');
    record.providerStatus = providerStatus.length > 0 ? providerStatus : record.providerStatus;

    const progressValue = spec?.progressPath ? readPath(payload, spec.progressPath) : undefined;
    const progress = normalizeProgress(progressValue);

    const failureValues = spec?.failureValues ?? [];
    const successValues = spec?.successValues ?? [];
    if (failureValues.some((value) => value.toLowerCase() === providerStatus.toLowerCase())) {
      const message =
        readPath(payload, 'error') ??
        readPath(payload, 'failure_reason') ??
        readPath(payload, 'message') ??
        readPath(payload, 'detail');
      return this.finalize(record, 'FAILED', {
        code: 'PROVIDER_REJECTED',
        message: `The provider job failed${typeof message === 'string' ? `: ${message}` : ''}.`,
        details: { providerStatus, payload: payloadSummary(payload) },
      });
    }

    if (successValues.some((value) => value.toLowerCase() === providerStatus.toLowerCase())) {
      const uri = firstString(payload, spec?.uriPaths);
      const text = firstString(payload, spec?.textPaths);
      if (!uri && !text) {
        return this.fail(record, {
          code: 'INVALID_PROVIDER_RESPONSE',
          message: `The provider reported "${providerStatus}" but returned no asset or text.`,
          details: { providerStatus, payload: payloadSummary(payload) },
        });
      }
      record.status = 'DOWNLOADING';
      record.progress = 95;
      record.result = {
        ...(uri ? { uri } : {}),
        ...(text ? { text } : {}),
        ...(progress !== undefined ? {} : {}),
      };
      record.events.push({
        at: new Date(this.clock()).toISOString(),
        status: 'DOWNLOADING',
        message: 'The provider finished; the asset still has to be downloaded and saved.',
        providerStatus,
      });
      return this.save(record);
    }

    if (record.status !== 'PROCESSING') record.status = 'PROCESSING';
    record.progress = progress ?? Math.min(90, Math.max(record.progress, record.progress + 5));
    record.nextPollAt = new Date(this.clock() + this.pollIntervalMs).toISOString();
    record.events.push({
      at: new Date(this.clock()).toISOString(),
      status: 'PROCESSING',
      message: providerStatus.length > 0 ? `Provider status: ${providerStatus}.` : 'Waiting for the provider.',
      ...(providerStatus ? { providerStatus } : {}),
    });
    return this.save(record);
  }

  private async transient(record: JobRecord, error: JobError): Promise<JobRecord> {
    record.attempts += 1;
    if (record.attempts >= record.maxAttempts) return this.fail(record, error);
    record.status = 'PROCESSING';
    record.nextPollAt = new Date(
      this.clock() + Math.min(this.maxPollIntervalMs, this.pollIntervalMs * 2 ** record.attempts),
    ).toISOString();
    record.events.push({
      at: new Date(this.clock()).toISOString(),
      status: 'PROCESSING',
      message: `${error.message} Attempt ${record.attempts} of ${record.maxAttempts}; will retry.`,
    });
    return this.save(record);
  }

  private async fail(record: JobRecord, error: JobError): Promise<JobRecord> {
    return this.finalize(record, 'FAILED', error);
  }

  private async finalize(record: JobRecord, status: JobStatus, error?: JobError): Promise<JobRecord> {
    record.status = status;
    record.updatedAt = new Date(this.clock()).toISOString();
    if (status === 'COMPLETED') record.progress = 100;
    if (status === 'FAILED' || status === 'TIMEOUT' || status === 'CANCELLED') {
      record.completedAt = new Date(this.clock()).toISOString();
      if (error) record.error = error;
    }
    record.events.push({
      at: record.updatedAt,
      status,
      ...(error ? { message: error.message } : {}),
      ...(record.providerStatus ? { providerStatus: record.providerStatus } : {}),
    });
    return this.save(record);
  }

  private async require(jobId: string): Promise<JobRecord> {
    const record = await this.store.load(jobId);
    if (!record) throw new BridgeError('INVALID_COMMAND', `Job "${jobId}" does not exist.`, { jobId });
    return record;
  }

  private async save(record: JobRecord): Promise<JobRecord> {
    record.updatedAt = new Date(this.clock()).toISOString();
    await this.store.save(record);
    this.onUpdate?.(record);
    return record;
  }
}

function toJobResult(result: UniversalResult): JobResult {
  const media = result.media;
  return {
    ...(media.uri ? { uri: media.uri } : {}),
    ...(media.text ? { text: media.text } : {}),
    ...(media.mimeType ? { mimeType: media.mimeType } : {}),
    ...(media.width !== undefined ? { width: media.width } : {}),
    ...(media.height !== undefined ? { height: media.height } : {}),
    ...(media.durationSeconds !== undefined ? { durationSeconds: media.durationSeconds } : {}),
    ...(media.bytes !== undefined ? { bytes: media.bytes } : {}),
  };
}

function normalizeProgress(value: unknown): number | undefined {
  const number = typeof value === 'number' ? value : typeof value === 'string' ? Number(value) : NaN;
  if (!Number.isFinite(number)) return undefined;
  return Math.round(Math.min(100, Math.max(0, number <= 1 ? number * 100 : number)));
}

function firstString(payload: unknown, paths: string[] | undefined): string | undefined {
  for (const path of paths ?? []) {
    const value = readPath(payload, path);
    if (typeof value === 'string' && value.trim().length > 0) return value;
    if (Array.isArray(value) && typeof value[0] === 'string' && value[0].length > 0) return value[0];
  }
  return undefined;
}

function safeJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return { raw: text.slice(0, 500) };
  }
}

function payloadSummary(payload: unknown): unknown {
  if (payload === null || typeof payload !== 'object') return payload;
  const clone: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(payload as Record<string, unknown>)) {
    if (['logs', 'output', 'images', 'data'].includes(key)) continue;
    if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') clone[key] = value;
  }
  return clone;
}

function errorToJobError(error: unknown): JobError {
  if (error instanceof BridgeError) {
    return {
      code: error.bridgeCode,
      message: error.message,
      ...(error.details === undefined ? {} : { details: error.details }),
    };
  }
  return { code: 'PROVIDER_UNAVAILABLE', message: error instanceof Error ? error.message : String(error) };
}
