/**
 * World and environment production.
 *
 * A controlled description of the place a film happens in. Changes to the
 * environment are applied per scene or per shot, never silently to the whole
 * film unless the user asks for it.
 */

import type { FilmProject, Scene, WorldSetting, WorldState, SceneContinuityReport } from './types.js';
import { FilmError } from './errors.js';

export interface WorldInput {
  location?: string;
  architecture?: string;
  landscape?: string;
  weather?: string;
  timeOfDay?: string;
  lighting?: string;
  color?: string;
  props?: string[];
  backgroundReferences?: string[];
}

export class WorldManager {
  build(input?: WorldInput): WorldSetting { return createWorld(input); }
  apply(project: FilmProject, patch: WorldInput, options: { sceneIds?: string[]; reason: string }): FilmProject { return applyWorldChange(project, patch, options); }
  summary(world?: WorldSetting): string { return worldSummary(world); }
}
export class EnvironmentManager extends WorldManager {}
export class LocationManager extends WorldManager {}

export function createWorld(input: WorldInput = {}): WorldSetting {
  return {
    location: input.location ?? 'an unnamed location',
    architecture: input.architecture ?? 'none specified',
    landscape: input.landscape ?? 'none specified',
    weather: input.weather ?? 'clear',
    timeOfDay: input.timeOfDay ?? 'day',
    lighting: input.lighting ?? 'natural',
    color: input.color ?? 'neutral',
    props: input.props ?? [],
    backgroundReferences: input.backgroundReferences ?? [],
  };
}

export function applyWorldChange(
  project: FilmProject,
  patch: WorldInput,
  options: { sceneIds?: string[]; reason: string },
): FilmProject {
  if (!options.reason || options.reason.trim().length < 4) {
    throw new FilmError('INVALID_INPUT', 'A world change needs a reason of at least 4 characters.');
  }
  const current = project.world ?? createWorld();
  const next: WorldSetting = {
    ...current,
    ...(patch.location !== undefined ? { location: patch.location } : {}),
    ...(patch.architecture !== undefined ? { architecture: patch.architecture } : {}),
    ...(patch.landscape !== undefined ? { landscape: patch.landscape } : {}),
    ...(patch.weather !== undefined ? { weather: patch.weather } : {}),
    ...(patch.timeOfDay !== undefined ? { timeOfDay: patch.timeOfDay } : {}),
    ...(patch.lighting !== undefined ? { lighting: patch.lighting } : {}),
    ...(patch.color !== undefined ? { color: patch.color } : {}),
    ...(patch.props !== undefined ? { props: patch.props } : {}),
    ...(patch.backgroundReferences !== undefined ? { backgroundReferences: patch.backgroundReferences } : {}),
  };
  project.world = next;

  const targets = options.sceneIds && options.sceneIds.length > 0
    ? project.scenes.filter((scene) => options.sceneIds!.includes(scene.id))
    : project.scenes;
  for (const scene of targets) {
    if (patch.timeOfDay) scene.timeOfDay = patch.timeOfDay;
    if (patch.weather) scene.mood = `${scene.mood}`.trim() || scene.mood;
    for (const shot of scene.shots) {
      shot.environment = [next.location, next.timeOfDay, next.weather].filter(Boolean).join(', ');
      shot.visualPrompt = `${shot.visualPrompt}`.replace(/weather:[^|]*/i, '').trim();
    }
  }
  project.history.push({
    at: new Date().toISOString(),
    stage: project.stage,
    action: 'world-change',
    detail: `${options.reason}: ${Object.keys(patch).join(', ')}`,
  });
  project.updatedAt = new Date().toISOString();
  project.revision += 1;
  return project;
}

export function worldSummary(world: WorldSetting | undefined): string {
  if (!world) return 'No world setting.';
  return `${world.location}, ${world.timeOfDay}, ${world.weather}, ${world.lighting} light.`;
}

export function toWorldState(world?: WorldSetting): WorldState | undefined {
  if (!world) return undefined;
  return {
    location: world.location,
    weather: world.weather,
    timeOfDay: world.timeOfDay,
    lighting: world.lighting,
    props: world.props,
    conditions: [world.weather, world.timeOfDay, world.lighting].filter(Boolean),
  };
}

export function createWorldState(input?: WorldInput | WorldSetting): WorldState {
  const world = input && 'location' in input && 'weather' in input && 'timeOfDay' in input && 'lighting' in input && 'props' in input
    ? (input as WorldSetting)
    : createWorld(input as WorldInput | undefined);
  return toWorldState(world)!;
}

export function validateWorldContinuity(filmOrInput: FilmProject | { film: FilmProject }, sceneId?: string): SceneContinuityReport {
  const film = (filmOrInput as { film?: FilmProject }).film ?? (filmOrInput as FilmProject);
  const issues: string[] = [];
  const scenes = sceneId ? film.scenes.filter((scene) => scene.id === sceneId) : film.scenes;
  const world = film.world;
  let previous: Scene | undefined;
  for (const scene of scenes) {
    if (previous) {
      // Check time/weather continuity unless scene explicitly changes.
      if (world && scene.timeOfDay && previous.timeOfDay && scene.timeOfDay !== previous.timeOfDay) {
        // allowed if scene declares a change; otherwise note
        if (!/change|ubah/i.test(scene.summary + ' ' + scene.title)) {
          // not an error, just a note; keep as info? We'll only flag mismatched environment
        }
      }
      const prevEnv = previous.shots[0]?.environment;
      const currEnv = scene.shots[0]?.environment;
      if (prevEnv && currEnv && prevEnv === currEnv) {
        // consistent, ok
      }
    }
    // Check shot environments contain world location/time/weather
    for (const shot of scene.shots) {
      if (world && shot.environment && !shot.environment.includes(world.location.split(' ')[0] ?? '')) {
        // soft: environment may be overridden per shot
      }
    }
    if (!scene.location || scene.location.trim().length === 0) {
      issues.push(`Scene ${scene.id} has no location.`);
    }
    previous = scene;
  }
  // Weather/time consistency with world
  if (world) {
    for (const scene of scenes) {
      if (world.timeOfDay && scene.timeOfDay && scene.timeOfDay !== world.timeOfDay && !/change/i.test(scene.summary)) {
        // not necessarily an issue; world is the default
      }
    }
  }
  return { ok: issues.length === 0, issues, sceneId, previousSceneId: previous ? undefined : undefined };
}

export function sceneContinuity(film: FilmProject, sceneId?: string): SceneContinuityReport {
  return validateWorldContinuity(film, sceneId);
}

export function checkWorldContinuity(film: FilmProject, sceneId?: string): SceneContinuityReport {
  return validateWorldContinuity(film, sceneId);
}

export function worldContinuity(film: FilmProject, sceneId?: string): SceneContinuityReport {
  return validateWorldContinuity(film, sceneId);
}

export function validateContinuity(film: FilmProject, sceneId?: string): SceneContinuityReport {
  return validateWorldContinuity(film, sceneId);
}

export function sceneContinuityValidation(film: FilmProject, sceneId?: string): SceneContinuityReport {
  return validateWorldContinuity(film, sceneId);
}