/**
 * AI scene generation.
 *
 * Builds one universal command per shot, checks which adapter can run it, and
 * sends it through the bridge. Nothing is marked as generated unless the
 * adapter returned an asset or a real job id.
 */

import { randomUUID } from 'node:crypto';
import type { AdapterManager } from '../bridge/manager.js';
import type { BridgeExecution, UniversalCommand } from '../bridge/types.js';
import type {
  Character,
  FilmProject,
  Scene,
  SceneGenerationPlan,
  SceneGenerationRecord,
  Shot,
} from './types.js';
import { characterPromptBlock } from './characters.js';
import type { CharacterState } from './types.js';
import { stylePreset } from './styles.js';
import { round } from './random.js';

export interface SceneGenOptions {
  adapterId?: string;
  /** Generate only these scenes. Default: all scenes. */
  sceneIds?: string[];
  /** Do not call a provider; only show the requests. */
  dryRun?: boolean;
  /** Skip shots that already have a generated asset. */
  onlyMissing?: boolean;
  /** Maximum shots to request in one call. */
  maxShots?: number;
}

export interface SceneGenResult {
  film: FilmProject;
  executions: BridgeExecution[];
  generated: number;
  pending: number;
  failed: number;
  skipped: number;
  limitations: string[];
}

export function planSceneGeneration(film: FilmProject, sceneIds?: string[]): SceneGenerationPlan[] {
  const characters = new Map(film.characters.map((character) => [character.id, character]));
  const states = new Map(film.characterStates.map((state) => [state.characterId, state]));
  const scenes = film.scenes.filter((scene) => !sceneIds || sceneIds.includes(scene.id));
  return scenes.flatMap((scene) =>
    scene.shots.map((shot) =>
      buildShotPlan(shot, scene, film, characters, states),
    ),
  );
}

export function buildShotPlan(
  shot: Shot,
  scene: Scene,
  film: FilmProject,
  characters: Map<string, Character>,
  states: Map<string, CharacterState>,
): SceneGenerationPlan {
  const cast = shot.characterIds
    .map((id) => characters.get(id))
    .filter((character): character is Character => character !== undefined);
  const referenceImages = cast.flatMap((character) => character.referenceImages);
  const characterBlocks = cast.map((character) => characterPromptBlock(character, states.get(character.id)));
  const command: UniversalCommand = {
    kind: referenceImages.length > 0 ? 'image-to-video' : 'text-to-video',
    prompt: [shot.visualPrompt, ...characterBlocks].join(' | '),
    negativePrompt: shot.negativePrompt,
    durationSeconds: shot.durationSeconds,
    aspectRatio: film.export ? `${film.export.width}:${film.export.height}` : '16:9',
    resolution: film.export
      ? { width: film.export.width, height: film.export.height }
      : { width: 1920, height: 1080 },
    camera: {
      shotSize: shot.camera.shotSize,
      movement: shot.camera.movement,
      lensMm: shot.camera.lensMm,
      angle: shot.camera.angle,
      motivation: shot.camera.movementReason,
    },
    style: stylePreset(film.styleId).visual.referenceStyle,
    sceneId: scene.id,
    shotId: shot.id,
    ...(cast[0] ? { characterId: cast[0].id } : {}),
    ...(referenceImages.length > 0 ? { imageUri: referenceImages[0]! } : {}),
    extras: { continuityReference: shot.continuityReference },
  };
  return {
    shotId: shot.id,
    sceneId: scene.id,
    command,
    referenceImages,
    continuityReference: shot.continuityReference,
  };
}

export async function generateScenes(
  film: FilmProject,
  manager: AdapterManager,
  options: SceneGenOptions = {},
): Promise<SceneGenResult> {
  const plans = planSceneGeneration(film, options.sceneIds);
  const limited = options.maxShots ? plans.slice(0, Math.max(1, options.maxShots)) : plans;
  const executions: BridgeExecution[] = [];
  const limitations: string[] = [];
  let generated = 0;
  let pending = 0;
  let failed = 0;
  let skipped = 0;

  if (limited.length === 0) {
    limitations.push('There are no shots to generate. Run the storyboard stage first.');
  }

  for (const plan of limited) {
    const sceneState = film.sceneStates[plan.sceneId] ?? {
      sceneId: plan.sceneId,
      revision: 1,
      status: 'planned' as const,
      generations: [],
    };
    film.sceneStates[plan.sceneId] = sceneState;
    const current = sceneState.generations.filter((entry) => entry.shotId === plan.shotId);
    if (options.onlyMissing && current.some((entry) => entry.status === 'generated' || entry.status === 'pending')) {
      skipped += 1;
      continue;
    }

    const matches = manager.match(plan.command);
    const capable = matches.find(
      (match) => match.limits.length === 0 && (options.adapterId ? match.adapterId === options.adapterId : match.configured),
    );
    if (!capable) {
      const reason =
        matches.length === 0
          ? 'No registered adapter supports ' + plan.command.kind + '.'
          : matches
              .map((match) => `${match.adapterId}: ${match.configured ? 'not selected' : 'not configured'}`)
              .join('; ');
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

    const execution = await manager.execute(plan.command, {
      ...(options.adapterId ? { adapterId: options.adapterId } : {}),
      ...(options.dryRun ? { dryRun: true } : {}),
    });
    executions.push(execution);
    const status =
      execution.status === 'success' ? 'generated' : execution.status === 'pending' ? 'pending' : 'failed';
    const record: SceneGenerationRecord = {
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
    sceneState.generations.push(record);
    if (status === 'generated') generated += 1;
    else if (status === 'pending') pending += 1;
    else failed += 1;
  }

  const sceneStatuses = Object.values(film.sceneStates);
  for (const scene of film.scenes) {
    const state = film.sceneStates[scene.id];
    if (!state) continue;
    const required = scene.shots.length;
    const done = state.generations.filter((entry) => entry.status === 'generated' || entry.status === 'pending');
    const latestByShot = new Map(done.map((entry) => [entry.shotId, entry]));
    state.status = latestByShot.size >= required ? 'generated' : failed > 0 ? 'failed' : 'planned';
  }
  void sceneStatuses;

  if (generated + pending > 0) {
    film.stage = 'scene-generation';
    film.quality = undefined;
    film.updatedAt = new Date().toISOString();
    film.revision += 1;
    film.history.push({
      at: film.updatedAt,
      stage: 'scene-generation',
      action: 'generate-scenes',
      detail: `${generated} generated, ${pending} pending, ${failed} failed, ${skipped} skipped.`,
    });
  }

  return {
    film,
    executions,
    generated,
    pending,
    failed,
    skipped,
    limitations: [...new Set(limitations)],
  };
}

/** Total planned seconds across every shot. */
export function plannedDuration(film: FilmProject): number {
  return round(film.scenes.reduce((sum, scene) => sum + scene.durationSeconds, 0), 2);
}

/** A short summary of generation state for the UI. */
export function generationSummary(film: FilmProject): {
  shots: number;
  generated: number;
  pending: number;
  failed: number;
  planned: number;
} {
  const records = Object.values(film.sceneStates).flatMap((state) => state.generations);
  const latest = new Map<string, SceneGenerationRecord>();
  for (const record of records) latest.set(record.shotId, record);
  const values = [...latest.values()];
  return {
    shots: film.scenes.reduce((sum, scene) => sum + scene.shots.length, 0),
    generated: values.filter((record) => record.status === 'generated').length,
    pending: values.filter((record) => record.status === 'pending').length,
    failed: values.filter((record) => record.status === 'failed').length,
    planned: film.scenes.reduce((sum, scene) => sum + scene.shots.length, 0) - values.length,
  };
}
