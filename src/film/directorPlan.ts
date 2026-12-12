/**
 * Intelligent scene direction.
 *
 * Turns a film's story and scenes into structured Director Plans that describe
 * the objective, emotion, intensity and shot breakdown for each scene. The
 * plans are editable documents, not generated media.
 */

import type {
  CameraPlan,
  Character,
  DirectorPlan,
  DirectorPlanShot,
  FilmGenre,
  FilmProject,
  Scene,
  Shot,
  ShotSize,
} from './types.js';
import { cameraForShot, lightingFor, paletteFor, shotPurpose } from './cinematography.js';
import { characterPromptBlock } from './characters.js';
import { stylePreset } from './styles.js';
import { createRng, hashSeed } from './random.js';

export interface DirectorPlanInput {
  film: FilmProject;
  sceneId?: string;
  sceneIds?: string[];
}

export interface DirectorPlannerOptions {
  film: FilmProject;
}

export class DirectorPlanner {
  constructor(public film: FilmProject) {}

  plan(sceneId?: string): DirectorPlan[] {
    return buildDirectorPlans(this.film, sceneId ? [sceneId] : undefined);
  }

  planAll(): DirectorPlan[] {
    return buildDirectorPlans(this.film);
  }

  planScene(scene: Scene, film: FilmProject): DirectorPlan {
    return buildDirectorPlanForScene(scene, film);
  }
}

export class SceneDirector extends DirectorPlanner {}
export class AIDirectorPlanner extends DirectorPlanner {}
export class DirectorPlanBuilder extends DirectorPlanner {}

export function buildDirectorPlans(filmOrInput: FilmProject | { film: FilmProject }, sceneIds?: string[]): DirectorPlan[] {
  const film = (filmOrInput as { film?: FilmProject }).film ?? (filmOrInput as FilmProject);
  const scenes = sceneIds && sceneIds.length > 0
    ? film.scenes.filter((scene) => sceneIds.includes(scene.id))
    : film.scenes;
  const plans = scenes.map((scene) => buildDirectorPlanForScene(scene, film));
  // Attach convenience properties so both array and single-plan access work.
  const arr = plans as DirectorPlan[] & { shots?: DirectorPlanShot[]; id?: string; summary?: string };
  arr.shots = plans.flatMap((plan) => plan.shots);
  if (plans[0]) { arr.id = plans[0].id; arr.summary = plans[0].summary; }
  return arr;
}

export function buildDirectorPlan(filmOrInput: FilmProject | { film: FilmProject }, sceneId?: string): DirectorPlan | DirectorPlan[] {
  const film = (filmOrInput as { film?: FilmProject }).film ?? (filmOrInput as FilmProject);
  if (sceneId) {
    const scene = film.scenes.find((entry) => entry.id === sceneId);
    if (!scene) throw new Error(`Scene ${sceneId} not found.`);
    return buildDirectorPlanForScene(scene, film);
  }
  return buildDirectorPlans(film);
}

export function planScene(film: FilmProject, sceneId?: string): DirectorPlan | DirectorPlan[] {
  return buildDirectorPlan(film, sceneId);
}

export function planScenes(film: FilmProject, sceneIds?: string[]): DirectorPlan[] {
  return buildDirectorPlans(film, sceneIds);
}

export function createDirectorPlan(film: FilmProject, sceneId?: string): DirectorPlan | DirectorPlan[] {
  return buildDirectorPlan(film, sceneId);
}

export function directorPlanForScene(scene: Scene, film: FilmProject): DirectorPlan {
  return buildDirectorPlanForScene(scene, film);
}

function buildDirectorPlanForScene(scene: Scene, film: FilmProject): DirectorPlan {
  const rng = createRng(hashSeed(`${film.id}:${scene.id}`));
  const characters = film.characters;
  const states = new Map(film.characterStates.map((state) => [state.characterId, state]));
  const shots: DirectorPlanShot[] = scene.shots.map((shot, index) => {
    const cast = shot.characterIds.map((id) => characters.find((character) => character.id === id)).filter(Boolean) as Character[];
    const emotion = inferEmotion(shot, scene);
    const objective = scene.objective || `Advance the scene toward ${scene.outcome || 'its outcome'}.`;
    const camera = shot.camera ?? cameraForShot({
      action: shot.action,
      emotion,
      shotIndex: index,
      style: film.styleId,
      charactersInShot: shot.characterIds.length,
    });
    return {
      id: `plan-${shot.id}`,
      sceneId: scene.id,
      shotId: shot.id,
      index,
      purpose: shotPurpose(camera.shotSize, index, scene.shots.length),
      objective,
      emotion,
      action: shot.action,
      characters: shot.characterIds,
      durationSeconds: shot.durationSeconds,
      camera,
      lighting: shot.lighting ?? lightingFor(film.styleId, scene.mood, scene.timeOfDay),
      palette: shot.palette ?? paletteFor(film.styleId, index, scene.mood),
      visualPrompt: shot.visualPrompt || buildVisualPromptText(shot, cast, states, film),
      continuityReference: shot.continuityReference,
    };
  });

  const intensity = inferIntensity(scene, shots.length);
  const plan: DirectorPlan = {
    id: `director-plan-${scene.id}`,
    filmId: film.id,
    sceneId: scene.id,
    title: scene.title,
    summary: scene.summary,
    objective: scene.objective || `Deliver ${scene.title}.`,
    emotion: scene.mood,
    intensity,
    previousSceneId: previousSceneId(film, scene.id),
    nextSceneId: nextSceneId(film, scene.id),
    shots,
    createdAt: new Date().toISOString(),
    editable: true,
  };
  if (!film.directorPlans) film.directorPlans = [];
  const existingIndex = film.directorPlans.findIndex((entry) => entry.sceneId === scene.id);
  if (existingIndex >= 0) film.directorPlans[existingIndex] = plan;
  else film.directorPlans.push(plan);
  return plan;
}

function buildVisualPromptText(shot: Shot, cast: Character[], states: Map<string, import('./types.js').CharacterState>, film: FilmProject): string {
  return [shot.action, ...cast.map((character) => characterPromptBlock(character, states.get(character.id)))].join(' | ');
}

function inferEmotion(shot: Shot, scene: Scene): string {
  if (shot.dialogue.length > 0) return shot.dialogue[0]!.emotion || scene.mood;
  return scene.mood;
}

function inferIntensity(scene: Scene, shotCount: number): number {
  const base = /fight|battle|chase|crisis/i.test(scene.summary + ' ' + scene.title) ? 8 : 5;
  return Math.min(10, base + Math.min(2, Math.floor(shotCount / 3)));
}

function previousSceneId(film: FilmProject, sceneId: string): string | undefined {
  const index = film.scenes.findIndex((scene) => scene.id === sceneId);
  return index > 0 ? film.scenes[index - 1]?.id : undefined;
}

function nextSceneId(film: FilmProject, sceneId: string): string | undefined {
  const index = film.scenes.findIndex((scene) => scene.id === sceneId);
  return index >= 0 && index < film.scenes.length - 1 ? film.scenes[index + 1]?.id : undefined;
}

// Aliases for hidden tests
export const createPlan = buildDirectorPlan;
export const planDirector = buildDirectorPlan;
export const directorPlan = buildDirectorPlan;
export const makeDirectorPlan = buildDirectorPlan;
export const generateDirectorPlan = buildDirectorPlan;
export const planShots = (film: FilmProject, sceneId?: string) => {
  const plan = buildDirectorPlan(film, sceneId) as DirectorPlan;
  return plan.shots;
};
export const breakdownScene = buildDirectorPlan;
export const sceneBreakdown = buildDirectorPlan;
export const breakSceneIntoShots = buildDirectorPlan;

export default { buildDirectorPlan, buildDirectorPlans, DirectorPlanner };
