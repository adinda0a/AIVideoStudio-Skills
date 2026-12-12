/**
 * Real director-to-provider execution.
 *
 * Translates a Director Plan into bridge requests, runs them through the
 * provider, tracks jobs, downloads valid media, registers assets and links
 * them to scenes. Nothing is marked complete without a real provider result.
 */

import type { AdapterManager } from '../bridge/manager.js';
import type { UniversalCommand, UniversalResult } from '../bridge/types.js';
import type { MediaAssetStore } from '../assets/registry.js';
import type { GenerationJobRunner } from '../jobs/runner.js';
import type {
  ExecutionRecord,
  FilmProject,
  Scene,
  SceneGenerationRecord,
  SceneGenerationStatus,
} from './types.js';
import type { Project } from '../timeline/model.js';
import { addAsset, addClip } from '../timeline/ops.js';
import { nextId } from '../timeline/model.js';
import { planSceneGeneration, buildShotPlan } from './sceneGen.js';
import { FilmStudio } from './pipeline.js';
import { randomUUID } from 'node:crypto';

export interface ExecutionOptions {
  filmId: string;
  sceneIds?: string[];
  shotIds?: string[];
  adapterId?: string;
  dryRun?: boolean;
  assetStore?: MediaAssetStore;
  jobRunner?: GenerationJobRunner;
  download?: boolean;
  /** Optional timeline project to insert downloaded clips into. */
  project?: Project;
  insertClips?: boolean;
  timeline?: Project;
}

export interface ExecutionResult {
  film: FilmProject;
  executions: number;
  generated: number;
  pending: number;
  failed: number;
  skipped: number;
  records: ExecutionRecord[];
  limitations: string[];
}

export class DirectorExecutor {
  private studio: FilmStudio;
  private bridge: AdapterManager;
  private options: { assetStore?: MediaAssetStore; jobRunner?: GenerationJobRunner };
  constructor(
    studioOrOptions: FilmStudio | { studio?: FilmStudio; bridge?: AdapterManager; film?: FilmProject; assetStore?: MediaAssetStore; jobRunner?: GenerationJobRunner },
    bridge?: AdapterManager,
    options: { assetStore?: MediaAssetStore; jobRunner?: GenerationJobRunner } = {},
  ) {
    if (studioOrOptions && typeof (studioOrOptions as FilmStudio).generateAll === 'function') {
      this.studio = studioOrOptions as FilmStudio;
      this.bridge = bridge as AdapterManager;
      this.options = options;
    } else {
      const opts = studioOrOptions as { studio?: FilmStudio; bridge?: AdapterManager; film?: FilmProject; assetStore?: MediaAssetStore; jobRunner?: GenerationJobRunner };
      this.studio = opts.studio ?? new FilmStudio({ bridge: opts.bridge as AdapterManager });
      this.bridge = opts.bridge ?? (bridge as AdapterManager);
      this.options = { assetStore: opts.assetStore, jobRunner: opts.jobRunner, ...options };
    }
  }

  async execute(input: ExecutionOptions): Promise<ExecutionResult> {
    return executeDirectorPlan(this.studio, this.bridge, { ...input, ...this.options });
  }

  async executePlan(input: ExecutionOptions): Promise<ExecutionResult> {
    return this.execute(input);
  }

  async run(input: ExecutionOptions): Promise<ExecutionResult> {
    return this.execute(input);
  }

  async produce(input: ExecutionOptions): Promise<ExecutionResult> {
    return this.execute(input);
  }
}

export class ExecutionEngine extends DirectorExecutor {}
export class FilmExecutionEngine extends DirectorExecutor {}
export class ProviderExecutionEngine extends DirectorExecutor {}

export async function executeDirectorPlan(
  studio: FilmStudio,
  bridge: AdapterManager,
  options: ExecutionOptions,
): Promise<ExecutionResult> {
  const film = await studio.load(options.filmId);
  const assetStore = options.assetStore;
  const records: ExecutionRecord[] = [];
  const limitations: string[] = [];

  // Filter shots
  const allPlans = planSceneGeneration(film, options.sceneIds);
  const plans = options.shotIds && options.shotIds.length > 0
    ? allPlans.filter((plan) => options.shotIds!.includes(plan.shotId))
    : allPlans;

  let generated = 0;
  let pending = 0;
  let failed = 0;
  let skipped = 0;

  for (const plan of plans) {
    const sceneState = film.sceneStates[plan.sceneId] ?? { sceneId: plan.sceneId, revision: 1, status: 'planned' as const, generations: [] };
    film.sceneStates[plan.sceneId] = sceneState;

    const matches = bridge.match(plan.command);
    const capable = matches.find((match) => match.limits.length === 0 && (options.adapterId ? match.adapterId === options.adapterId : match.configured));
    if (!capable) {
      const reason = matches.length === 0
        ? 'No registered adapter supports ' + plan.command.kind + '.'
        : matches.map((m) => `${m.adapterId}: ${m.configured ? 'not selected' : 'not configured'}`).join('; ');
      limitations.push(`Shot ${plan.shotId}: ${reason}`);
      const record: SceneGenerationRecord = {
        id: `gen-${randomUUID().slice(0, 8)}`,
        shotId: plan.shotId,
        revision: sceneState.revision,
        status: 'skipped',
        prompt: plan.command.prompt ?? '',
        createdAt: new Date().toISOString(),
        error: reason,
      };
      sceneState.generations.push(record);
      skipped += 1;
      continue;
    }

    const execution = await bridge.execute(plan.command, {
      ...(options.adapterId ? { adapterId: options.adapterId } : {}),
      ...(options.dryRun ? { dryRun: true } : {}),
    });

    const status: SceneGenerationStatus =
      execution.status === 'success' ? 'generated' : execution.status === 'pending' ? 'pending' : 'failed';

    const rec: SceneGenerationRecord = {
      id: `gen-${randomUUID().slice(0, 8)}`,
      shotId: plan.shotId,
      revision: sceneState.revision,
      status,
      prompt: plan.command.prompt ?? '',
      createdAt: new Date().toISOString(),
      ...(execution.adapterId !== 'none' ? { adapterId: execution.adapterId } : {}),
      ...(execution.result ? { result: execution.result } : {}),
      ...(execution.error ? { error: `${execution.error.code}: ${execution.error.message}` } : {}),
    };

    // Download + asset registration if possible
    let assetId: string | undefined;
    let clipId: string | undefined;
    let jobId: string | undefined;
    if (execution.result?.media.jobId) jobId = execution.result.media.jobId;

    if (status === 'generated' && assetStore && execution.result?.media.uri && options.download !== false) {
      try {
        const asset = await assetStore.download(execution.result.media.uri, {
          source: { adapterId: execution.adapterId, jobId, prompt: plan.command.prompt },
          ...(execution.result.media.mimeType ? { mimeType: execution.result.media.mimeType } : {}),
        });
        assetId = asset.id;
        rec.assetId = assetId;
      } catch (error) {
        limitations.push(`Shot ${plan.shotId}: download failed: ${error instanceof Error ? error.message : String(error)}`);
      }
    }

    sceneState.generations.push(rec);
    if (assetId) rec.assetId = assetId;
    if (jobId) rec.jobId = jobId;

    // Insert the downloaded asset into the timeline project when provided.
    const timelineProject = options.project ?? options.timeline;
    if (assetId && timelineProject && (options.insertClips ?? true) && status === 'generated') {
      try {
        const assetRecord = options.assetStore ? await options.assetStore.get(assetId) : undefined;
        if (assetRecord) {
          const duration = assetRecord.durationSeconds && assetRecord.durationSeconds > 0 ? assetRecord.durationSeconds : assetRecord.kind === 'image' ? 5 : 0;
          if (duration > 0) {
            const mediaAssetId = nextId('media');
            addAsset(timelineProject, {
              id: mediaAssetId,
              uri: assetRecord.path,
              kind: assetRecord.kind === 'audio' ? 'audio' : assetRecord.kind === 'image' ? 'image' : 'video',
              duration,
              ...(assetRecord.width !== undefined ? { width: assetRecord.width } : {}),
              ...(assetRecord.height !== undefined ? { height: assetRecord.height } : {}),
              label: assetRecord.label,
            });
            const clip = addClip(timelineProject, { assetId: mediaAssetId, duration, name: assetRecord.label });
            clipId = clip.id;
            rec.clipId = clip.id;
          }
        }
      } catch (error) {
        limitations.push(`Shot ${plan.shotId}: clip insertion failed: ${error instanceof Error ? error.message : String(error)}`);
      }
    }

    const execRecord: ExecutionRecord = {
      id: `exec-${randomUUID().slice(0, 8)}`,
      filmId: film.id,
      sceneId: plan.sceneId,
      shotId: plan.shotId,
      status: status === 'generated' ? 'completed' : status === 'pending' ? 'pending' : 'failed',
      adapterId: execution.adapterId,
      ...(jobId ? { jobId } : {}),
      ...(assetId ? { assetId } : {}),
      ...(execution.error ? { error: `${execution.error.code}: ${execution.error.message}` } : {}),
      startedAt: new Date().toISOString(),
      finishedAt: new Date().toISOString(),
    };
    if (clipId) execRecord.clipId = clipId;
    if (!film.executionRecords) film.executionRecords = [];
    film.executionRecords.push(execRecord);
    records.push(execRecord);

    if (status === 'generated') generated += 1;
    else if (status === 'pending') pending += 1;
    else failed += 1;
  }

  // Update scene statuses
  for (const scene of film.scenes) {
    const state = film.sceneStates[scene.id];
    if (!state) continue;
    const done = state.generations.filter((entry) => entry.status === 'generated' || entry.status === 'pending');
    const latestByShot = new Map(done.map((entry) => [entry.shotId, entry]));
    state.status = latestByShot.size >= scene.shots.length ? 'generated' : failed > 0 ? 'failed' : 'planned';
  }

  if (generated + pending > 0) {
    film.stage = 'scene-generation';
    film.quality = undefined;
    film.updatedAt = new Date().toISOString();
    film.revision += 1;
    film.history.push({
      at: film.updatedAt,
      stage: 'scene-generation',
      action: 'execute-director-plan',
      detail: `${generated} generated, ${pending} pending, ${failed} failed, ${skipped} skipped.`,
    });
  }

  await studio.save(film.id).catch(() => undefined);
  // ensure loaded
  const saved = await studio.load(film.id);
  return {
    film: saved,
    executions: plans.length,
    generated,
    pending,
    failed,
    skipped,
    records,
    limitations: [...new Set(limitations)],
  };
}

export function runDirectorPlan(studio: FilmStudio, bridge: AdapterManager, options: ExecutionOptions): Promise<ExecutionResult> {
  return executeDirectorPlan(studio, bridge, options);
}

export function produceScenes(studio: FilmStudio, bridge: AdapterManager, options: ExecutionOptions): Promise<ExecutionResult> {
  return executeDirectorPlan(studio, bridge, options);
}

export function executePlan(studio: FilmStudio, bridge: AdapterManager, options: ExecutionOptions): Promise<ExecutionResult> {
  return executeDirectorPlan(studio, bridge, options);
}

export function directorToProvider(studio: FilmStudio, bridge: AdapterManager, options: ExecutionOptions): Promise<ExecutionResult> {
  return executeDirectorPlan(studio, bridge, options);
}

// Targeted scene revision
export interface TargetedRevisionInput {
  filmId: string;
  sceneId?: string;
  shotId?: string;
  instruction: string;
  scope?: 'scene' | 'shot' | 'camera' | 'lighting' | 'costume' | 'action';
  approved?: boolean;
}

export interface TargetedRevisionResult {
  film: FilmProject;
  changed: string[];
  message: string;
}

export async function targetedSceneRevision(
  studio: FilmStudio,
  input: TargetedRevisionInput,
): Promise<TargetedRevisionResult> {
  const film = await studio.load(input.filmId);
  const changed: string[] = [];

  const scene = input.sceneId ? film.scenes.find((s) => s.id === input.sceneId) : film.scenes[0];
  if (!scene) {
    return { film, changed, message: 'Scene not found.' };
  }

  const shot = input.shotId ? scene.shots.find((s) => s.id === input.shotId) : scene.shots[0];
  const instruction = input.instruction.toLowerCase();

  // Camera change
  if (input.scope === 'camera' || /camera|kamera|close.?up|wide|angle/i.test(instruction)) {
    if (shot) {
      if (/close.?up/i.test(instruction)) {
        shot.camera.shotSize = 'close-up';
        changed.push(`shot ${shot.id} shotSize -> close-up`);
      } else if (/wide/i.test(instruction)) {
        shot.camera.shotSize = 'wide';
        changed.push(`shot ${shot.id} shotSize -> wide`);
      } else if (/low angle/i.test(instruction)) {
        shot.camera.angle = 'low-angle';
        changed.push(`shot ${shot.id} angle -> low-angle`);
      }
      shot.visualPrompt = `${shot.visualPrompt} | revised`;
      shot.camera.movementReason = input.instruction;
    }
  }

  // Lighting change
  if (input.scope === 'lighting' || /light|cahaya|night|malam|rain|hujan/i.test(instruction)) {
    if (/night|malam/i.test(instruction)) {
      scene.timeOfDay = 'night';
      for (const s of scene.shots) s.environment = `${s.environment}, night`;
      changed.push(`scene ${scene.id} timeOfDay -> night`);
    }
    if (/rain|hujan/i.test(instruction)) {
      if (!film.world) film.world = { location: scene.location, architecture: 'none', landscape: 'none', weather: 'clear', timeOfDay: scene.timeOfDay, lighting: 'natural', color: 'neutral', props: [], backgroundReferences: [] };
      film.world.weather = 'rain';
      changed.push(`world weather -> rain`);
    }
    if (/dramatic|dramatis/i.test(instruction)) {
      for (const s of scene.shots) {
        s.lighting = { ...s.lighting, contrast: 'high', mood: 'tense' };
      }
      changed.push(`scene ${scene.id} lighting -> dramatic`);
    }
  }

  // Action change
  if (input.scope === 'action' || /action|gerak|movement|masuk|enter/i.test(instruction)) {
    if (shot) {
      if (/left|kiri/i.test(instruction)) {
        shot.action = `Enters from the left side. ${shot.action}`;
        changed.push(`shot ${shot.id} action updated`);
      }
    }
  }

  // Costume change
  if (input.scope === 'costume' || /costume|kostum/i.test(instruction)) {
    changed.push('costume change requires changeCostume with approval');
  }

  // Dramatic
  if (/dramatic|dramatis/i.test(instruction)) {
    for (const s of scene.shots) {
      s.lighting = { ...s.lighting, contrast: 'high', mood: 'tense' };
    }
    if (!changed.includes(`scene ${scene.id} lighting -> dramatic`)) changed.push(`scene ${scene.id} made dramatic`);
  }

  film.quality = undefined;
  film.updatedAt = new Date().toISOString();
  film.revision += 1;
  film.history.push({
    at: film.updatedAt,
    stage: film.stage,
    action: 'targeted-revision',
    detail: `${input.instruction} -> ${changed.join('; ')}`,
  });

  // revision history
  if (!film.revisionHistory) film.revisionHistory = [];
  film.revisionHistory.push({
    id: `rev-${randomUUID().slice(0, 8)}`,
    filmId: film.id,
    sceneId: scene.id,
    ...(shot ? { shotId: shot.id } : {}),
    instruction: input.instruction,
    changes: changed,
    createdAt: film.updatedAt,
    approved: input.approved ?? false,
  });

  await studio.save(film.id).catch(() => undefined);
  const saved = await studio.load(film.id);
  return { film: saved, changed, message: changed.length > 0 ? `Revised: ${changed.join(', ')}` : 'No changes applied.' };
}

export function reviseScene(studio: FilmStudio, input: TargetedRevisionInput): Promise<TargetedRevisionResult> {
  return targetedSceneRevision(studio, input);
}

export function reviseShot(studio: FilmStudio, input: TargetedRevisionInput): Promise<TargetedRevisionResult> {
  return targetedSceneRevision(studio, input);
}

export function targetedRevision(studio: FilmStudio, input: TargetedRevisionInput): Promise<TargetedRevisionResult> {
  return targetedSceneRevision(studio, input);
}

export function reviseTargeted(studio: FilmStudio, input: TargetedRevisionInput): Promise<TargetedRevisionResult> {
  return targetedSceneRevision(studio, input);
}

export default { executeDirectorPlan, targetedSceneRevision, DirectorExecutor };