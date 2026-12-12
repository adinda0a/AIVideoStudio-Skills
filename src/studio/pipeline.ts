/**
 * AI generation to Android editor pipeline.
 *
 * One call does the whole real path: choose a provider by capability, create a
 * persistent job, follow it to the provider result, download the media into the
 * asset library, then put a real clip on the project timeline. Nothing here
 * invents media: every step fails loudly when the provider does not deliver.
 */

import { randomUUID } from 'node:crypto';
import type { AdapterManager } from '../bridge/manager.js';
import type { UniversalCommand } from '../bridge/types.js';
import type { GenerationJobRunner } from '../jobs/runner.js';
import type { JobRecord } from '../jobs/types.js';
import type { AssetRecord, MediaAssetStore } from '../assets/registry.js';
import { SkillError } from '../core/errors.js';
import type { EditorService } from '../editor/editor.js';
import { addAsset, addClip } from '../timeline/ops.js';
import { cloneProject, nextId, type Project } from '../timeline/model.js';

export type StudioErrorCode =
  | 'NO_CAPABLE_ADAPTER'
  | 'PROVIDER_NOT_CONFIGURED'
  | 'UNSUPPORTED_REQUEST'
  | 'JOB_FAILED'
  | 'ASSET_DOWNLOAD_FAILED'
  | 'INVALID_REQUEST';

export class StudioError extends SkillError {
  readonly studioCode: StudioErrorCode;

  constructor(code: StudioErrorCode, message: string, details?: unknown) {
    super(code as never, message, details);
    this.name = 'StudioError';
    this.studioCode = code;
  }
}

export interface ProduceRequest {
  /** What the user asked for, in natural language. */
  prompt: string;
  kind?: UniversalCommand['kind'];
  durationSeconds?: number;
  aspectRatio?: string;
  resolution?: { width: number; height: number };
  imageUri?: string;
  text?: string;
  negativePrompt?: string;
  seed?: number;
  adapterId?: string;
  /** Insert the result into the project timeline. Default true. */
  insert?: boolean;
  /** Project to edit. Default: the open editor project. */
  projectId?: string;
  ownerId?: string;
  /** Skip waiting; return the QUEUED/SUBMITTED job. */
  detach?: boolean;
  /** Poll interval override. */
  pollIntervalMs?: number;
}

export interface ProduceResult {
  status: JobRecord['status'];
  job: JobRecord;
  asset?: AssetRecord;
  clipId?: string;
  project?: Project;
  adapterId?: string;
  /** Limits that will shape the result, for example a 10s request on a 5s model. */
  limitations: string[];
  message: string;
}

export interface StudioPipelineOptions {
  bridge: AdapterManager;
  jobs: GenerationJobRunner;
  assets: MediaAssetStore;
  editor: EditorService;
}

export class AiStudioPipeline {
  readonly bridge: AdapterManager;
  readonly jobs: GenerationJobRunner;
  readonly assets: MediaAssetStore;
  readonly editor: EditorService;

  constructor(options: StudioPipelineOptions) {
    this.bridge = options.bridge;
    this.jobs = options.jobs;
    this.assets = options.assets;
    this.editor = options.editor;
  }

  /** Build the universal command without sending anything. */
  buildCommand(request: ProduceRequest): UniversalCommand {
    const prompt = request.prompt?.trim();
    if (!prompt || prompt.length < 3) {
      throw new StudioError('INVALID_REQUEST', 'Give a prompt with at least 3 characters.', {});
    }
    const kind = request.kind ?? 'text-to-video';
    return {
      kind,
      prompt,
      ...(request.durationSeconds !== undefined ? { durationSeconds: request.durationSeconds } : {}),
      ...(request.aspectRatio ? { aspectRatio: request.aspectRatio } : {}),
      ...(request.resolution ? { resolution: request.resolution } : {}),
      ...(request.imageUri ? { imageUri: request.imageUri } : {}),
      ...(request.text ? { text: request.text } : {}),
      ...(request.negativePrompt ? { negativePrompt: request.negativePrompt } : {}),
      ...(request.seed !== undefined ? { seed: request.seed } : {}),
    };
  }

  /**
   * Explain what will happen, and which provider will do it, before spending
   * money. The user sees the exact limitation instead of a surprise.
   */
  plan(request: ProduceRequest): {
    command: UniversalCommand;
    adapterId?: string;
    alternatives: Array<{ adapterId: string; configured: boolean; gaps: string[]; limits: string[] }>;
    limitations: string[];
  } {
    const command = this.buildCommand(request);
    const matches = this.bridge.match(command);
    const limitations: string[] = [];
    const chosen = request.adapterId
      ? matches.find((match) => match.adapterId === request.adapterId)
      : matches.find((match) => match.configured && match.limits.length === 0);
    if (!chosen) {
      const gap = this.bridge.explain(command.kind);
      limitations.push(gap.reason);
      for (const entry of gap.adapters) limitations.push(`${entry.adapterId}: ${entry.reason}`);
      return { command, alternatives: matches, limitations };
    }
    limitations.push(...chosen.limits.map((issue) => `${chosen.adapterId}: ${issue}`));
    const adapter = this.bridge.registry.get(chosen.adapterId);
    if (adapter?.manifest.notes) limitations.push(`${chosen.adapterId}: ${adapter.manifest.notes}`);
    return {
      command,
      adapterId: chosen.adapterId,
      alternatives: matches,
      limitations,
    };
  }

  /** Run the whole pipeline. */
  async produce(request: ProduceRequest): Promise<ProduceResult> {
    const plan = this.plan(request);
    const hardLimit = plan.alternatives.find((entry) => entry.adapterId === plan.adapterId)?.limits ?? [];
    if (!plan.adapterId) {
      throw new StudioError('NO_CAPABLE_ADAPTER', plan.limitations.join(' ') || 'No provider can do this.', {
        command: plan.command.kind,
        alternatives: plan.alternatives,
      });
    }
    if (hardLimit.length > 0) {
      throw new StudioError(
        'UNSUPPORTED_REQUEST',
        `${plan.adapterId} cannot honor the request: ${hardLimit.join('; ')}.`,
        { adapterId: plan.adapterId, limits: hardLimit, alternatives: plan.alternatives },
      );
    }

    const job = await this.jobs.create(plan.command, {
      ...(request.adapterId ? { adapterId: request.adapterId } : {}),
      ...(request.ownerId ? { ownerId: request.ownerId } : {}),
    });

    if (request.detach) {
      const submitted = await this.jobs.submit(job.id, {
        ...(request.adapterId ? { adapterId: request.adapterId } : {}),
      });
      return {
        status: submitted.status,
        job: submitted,
        ...(submitted.adapterId ? { adapterId: submitted.adapterId } : {}),
        limitations: plan.limitations,
        message: submitted.status === 'COMPLETED' ? 'The provider returned the media.' : 'The job is running.',
      };
    }

    const finished = await this.jobs.run(job.id, {
      ...(request.pollIntervalMs !== undefined ? { pollIntervalMs: request.pollIntervalMs } : {}),
    });
    if (finished.status === 'FAILED' || finished.status === 'TIMEOUT' || finished.status === 'CANCELLED') {
      throw new StudioError(
        'JOB_FAILED',
        finished.error?.message ?? `The job ended as ${finished.status}.`,
        { jobId: finished.id, status: finished.status, error: finished.error },
      );
    }
    const uri = finished.result?.uri;
    if (!uri) {
      throw new StudioError('JOB_FAILED', 'The provider finished without an asset URL or text.', {
        jobId: finished.id,
        result: finished.result,
      });
    }

    await this.jobs.markDownloading(finished.id);
    let asset: AssetRecord;
    try {
      asset = await this.assets.download(uri, {
        ...(finished.adapterId ? { headers: this.downloadHeaders(finished.adapterId, uri) } : {}),
        label: request.prompt.slice(0, 80),
        source: {
          ...(finished.adapterId ? { adapterId: finished.adapterId } : {}),
          jobId: finished.id,
          prompt: request.prompt,
          ...(finished.adapterId ? { provider: this.bridge.registry.get(finished.adapterId)?.manifest.vendor } : {}),
        },
        ...(finished.result?.mimeType ? { mimeType: finished.result.mimeType } : {}),
        tags: ['ai-generated', plan.command.kind],
      });
    } catch (error) {
      await this.jobs.markFailed(finished.id, {
        code: 'ASSET_DOWNLOAD_FAILED',
        message: error instanceof Error ? error.message : String(error),
      });
      throw new StudioError('ASSET_DOWNLOAD_FAILED', error instanceof Error ? error.message : String(error), {
        jobId: finished.id,
        uri,
      });
    }
    const completed = await this.jobs.attachAsset(finished.id, asset.id, asset.path);

    let project: Project | undefined;
    let clipId: string | undefined;
    if (request.insert !== false && (asset.kind === 'video' || asset.kind === 'audio')) {
      const inserted = this.insertAsset(asset, {
        label: request.prompt.slice(0, 60),
        start: undefined,
      });
      project = inserted.project;
      clipId = inserted.clipId;
    }

    return {
      status: 'COMPLETED',
      job: completed,
      asset,
      ...(clipId ? { clipId } : {}),
      ...(project ? { project } : {}),
      ...(plan.adapterId ? { adapterId: plan.adapterId } : {}),
      limitations: plan.limitations,
      message: `${plan.adapterId} produced ${asset.kind} ${asset.width ?? '?'}x${asset.height ?? '?'}${
        asset.durationSeconds !== undefined ? `, ${asset.durationSeconds}s` : ''
      }.`,
    };
  }

  /** Add a saved asset to the timeline as a real clip. */
  insertAsset(
    asset: AssetRecord,
    options: { label?: string; start?: number; trackId?: string } = {},
  ): { clipId: string; project: Project; revision: number } {
    const draft = cloneProject(this.editor.project);
    const assetId = nextId('media');
    const duration = asset.durationSeconds && asset.durationSeconds > 0 ? asset.durationSeconds : asset.kind === 'image' ? 5 : 0;
    if (duration <= 0) {
      throw new StudioError('INVALID_REQUEST', `Asset ${asset.id} has no usable duration.`, { assetId: asset.id });
    }
    addAsset(draft, {
      id: assetId,
      uri: asset.path,
      kind: asset.kind === 'audio' ? 'audio' : asset.kind === 'image' ? 'image' : 'video',
      duration,
      ...(asset.width !== undefined ? { width: asset.width } : {}),
      ...(asset.height !== undefined ? { height: asset.height } : {}),
      label: options.label ?? asset.label,
    });
    const clip = addClip(draft, {
      assetId,
      ...(options.trackId ? { trackId: options.trackId } : {}),
      ...(options.start !== undefined ? { start: options.start } : {}),
      duration,
      name: options.label ?? asset.label,
    });
    this.editor.commit(draft, 'studio.produce');
    return { clipId: clip.id, project: this.editor.project, revision: this.editor.project.revision };
  }

  /** Resume unfinished jobs after a restart and finish their downloads. */
  async resume(): Promise<{ resumed: string[]; attached: string[]; failed: string[] }> {
    const ids = await this.jobs.resumeAll();
    const attached: string[] = [];
    const failed: string[] = [];
    for (const id of ids) {
      const job = await this.jobs.get(id);
      if (!job || job.status !== 'DOWNLOADING' || !job.result?.uri || job.assetId) continue;
      try {
        const asset = await this.assets.download(job.result.uri, {
          ...(job.adapterId ? { headers: this.downloadHeaders(job.adapterId, job.result.uri) } : {}),
          label: job.request.prompt?.slice(0, 80) ?? job.command,
          source: {
            ...(job.adapterId ? { adapterId: job.adapterId } : {}),
            jobId: job.id,
            ...(job.request.prompt ? { prompt: job.request.prompt } : {}),
          },
          tags: ['ai-generated', job.command],
        });
        await this.jobs.attachAsset(job.id, asset.id, asset.path);
        attached.push(asset.id);
      } catch {
        failed.push(job.id);
      }
    }
    return { resumed: ids, attached, failed };
  }

  /** Send the key only to the provider host that issued the URL. */
  private downloadHeaders(adapterId: string, url: string): Record<string, string> {
    try {
      const adapter = this.bridge.registry.get(adapterId);
      const candidate = adapter as unknown as { baseUrl?: () => string } | undefined;
      const base = typeof candidate?.baseUrl === 'function' ? candidate.baseUrl() : '';
      if (!base) return {};
      return new URL(base).host === new URL(url).host ? this.bridge.authHeaders(adapterId) : {};
    } catch {
      return {};
    }
  }
}

/** Short frame description for the API and the UI. */
export function describeFrame(width?: number, height?: number): string | undefined {
  if (!width || !height) return undefined;
  return `${width}x${height}`;
}

export { randomUUID };
