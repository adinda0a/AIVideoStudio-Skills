/**
 * Action choreography.
 *
 * Plans character movement, interaction, camera movement and shot transitions
 * for action scenes. The plan is data, not generated video.
 */

import type {
  ActionChoreography,
  ActionChoreographyStep,
  CameraMovement,
  FilmProject,
  Scene,
  Shot,
} from './types.js';

export interface ChoreographyInput {
  scene: Scene;
  film?: FilmProject;
  shotId?: string;
}

export class ActionChoreographer {
  choreograph(scene: Scene, film?: FilmProject): ActionChoreography {
    return buildChoreography(scene, film);
  }
  choreographScene(scene: Scene, film?: FilmProject): ActionChoreography {
    return buildChoreography(scene, film);
  }
  plan(scene: Scene, film?: FilmProject): ActionChoreography {
    return buildChoreography(scene, film);
  }
}

export class ChoreographyEngine extends ActionChoreographer {}
export class ActionDirector extends ActionChoreographer {}

export function buildChoreography(sceneOrFilm: Scene | FilmProject, film?: FilmProject): ActionChoreography {
  let scene: Scene;
  let resolvedFilm = film;
  if ((sceneOrFilm as FilmProject).scenes) {
    const f = sceneOrFilm as FilmProject;
    resolvedFilm = f;
    scene = f.scenes[0]!;
  } else {
    scene = sceneOrFilm as Scene;
  }
  const steps: ActionChoreographyStep[] = [];
  let order = 1;
  for (const shot of scene.shots) {
    const movements: CameraMovement[] = movementsForAction(shot.action);
    const step: ActionChoreographyStep = {
      id: `choreo-${shot.id}`,
      order: order++,
      characterIds: shot.characterIds,
      action: shot.action,
      direction: directionFor(shot.action),
      position: positionFor(shot, scene),
      interaction: interactionFor(shot, scene),
      cameraMovement: shot.camera?.movement ?? movements[0] ?? 'tracking',
      durationSeconds: shot.durationSeconds,
    };
    steps.push(step);
  }
  const transitions = scene.shots.slice(1).map((shot, index) => `Shot ${index + 1} -> ${shot.id}: match eyeline and screen direction.`);
  const choreography: ActionChoreography = {
    id: `choreography-${scene.id}`,
    sceneId: scene.id,
    steps,
    transitions,
    summary: `Choreographed ${steps.length} action step(s) for ${scene.title}.`,
  };
  if (film) {
    if (!film.choreographies) film.choreographies = [];
    const existing = film.choreographies.findIndex((entry) => entry.sceneId === scene.id);
    if (existing >= 0) film.choreographies[existing] = choreography;
    else film.choreographies.push(choreography);
  }
  return choreography;
}

export function choreographScene(scene: Scene, film?: FilmProject): ActionChoreography {
  return buildChoreography(scene, film);
}

export function choreograph(scene: Scene, film?: FilmProject): ActionChoreography {
  return buildChoreography(scene, film);
}

export function planChoreography(scene: Scene, film?: FilmProject): ActionChoreography {
  return buildChoreography(scene, film);
}

export function actionChoreography(scene: Scene, film?: FilmProject): ActionChoreography {
  return buildChoreography(scene, film);
}

export function buildActionChoreography(scene: Scene, film?: FilmProject): ActionChoreography {
  return buildChoreography(scene, film);
}

export function choreographShot(shot: Shot, scene: Scene, film?: FilmProject): ActionChoreographyStep {
  const choreography = buildChoreography(scene, film);
  return choreography.steps.find((step) => step.id === `choreo-${shot.id}`) ?? choreography.steps[0]!;
}

function movementsForAction(action: string): CameraMovement[] {
  const lower = action.toLowerCase();
  if (/run|chase|escape|lari|kejar/.test(lower)) return ['tracking', 'handheld', 'steadicam'];
  if (/fight|battle|punch|hit|bertarung/.test(lower)) return ['handheld', 'orbit', 'push-in'];
  if (/walk|move|berjalan/.test(lower)) return ['tracking', 'steadicam'];
  return ['static', 'tracking'];
}

function directionFor(action: string): string {
  const lower = action.toLowerCase();
  if (/left|kiri/.test(lower)) return 'from screen left to screen right';
  if (/right|kanan/.test(lower)) return 'from screen right to screen left';
  if (/toward|approach|mendekati/.test(lower)) return 'toward the camera or the other character';
  if (/away|retreat|mundur/.test(lower)) return 'away from the camera';
  return 'within the scene axis';
}

function positionFor(shot: Shot, scene: Scene): string {
  if (shot.characterIds.length === 0) return 'empty frame, environment only';
  if (shot.characterIds.length === 1) return 'subject center frame, clear eyeline';
  return 'two subjects on opposite thirds, respecting screen direction';
}

function interactionFor(shot: Shot, scene: Scene): string {
  if (shot.characterIds.length < 2) return 'single character action';
  return 'characters interact with eye contact and physical blocking';
}

export default { buildChoreography, ActionChoreographer };