/**
 * Adaptive storytelling.
 *
 * Produces creative suggestions for a film without changing the story silently.
 * Suggestions that affect the project require approval.
 */

import type { CreativeSuggestion, FilmProject, Scene, Shot } from './types.js';

export interface AdaptiveInput {
  film: FilmProject;
  sceneId?: string;
}

export class AdaptiveStoryteller {
  suggest(film: FilmProject, sceneId?: string): CreativeSuggestion[] {
    return adaptiveSuggestions(film, sceneId);
  }
  suggestions(film: FilmProject, sceneId?: string): CreativeSuggestion[] {
    return adaptiveSuggestions(film, sceneId);
  }
}

export class CreativeDirector extends AdaptiveStoryteller {}
export class StoryAdvisor extends AdaptiveStoryteller {}

let suggestionCounter = 0;
function nextId(): string {
  suggestionCounter += 1;
  return `suggestion-${suggestionCounter}`;
}

export function adaptiveSuggestions(filmOrInput: FilmProject | { film: FilmProject }, sceneId?: string): CreativeSuggestion[] {
  const film = (filmOrInput as { film?: FilmProject }).film ?? (filmOrInput as FilmProject);
  const scenes = sceneId ? film.scenes.filter((scene) => scene.id === sceneId) : film.scenes;
  const result: CreativeSuggestion[] = [];
  for (const scene of scenes) {
    if (scene.shots.length < 3) {
      result.push({
        id: nextId(),
        kind: 'development',
        message: `Scene ${scene.id} has only ${scene.shots.length} shot(s). Add a reaction shot to land the outcome.`,
        sceneId: scene.id,
        requiresApproval: true,
      });
    }
    const lastShot = scene.shots[scene.shots.length - 1];
    if (lastShot && lastShot.camera.movement === 'static') {
      result.push({
        id: nextId(),
        kind: 'angle',
        message: `Consider a push-in on the final shot of ${scene.id} to add tension.`,
        sceneId: scene.id,
        shotId: lastShot.id,
        requiresApproval: true,
      });
    }
    if (!scene.transitionOut || scene.transitionOut.trim().length === 0) {
      result.push({
        id: nextId(),
        kind: 'transition',
        message: `Scene ${scene.id} has no transition out. Add a cut or dissolve to the next scene.`,
        sceneId: scene.id,
        requiresApproval: true,
      });
    }
    if (scene.shots.some((shot) => shot.dialogue.length > 0 && shot.durationSeconds < 2)) {
      result.push({
        id: nextId(),
        kind: 'pacing',
        message: `Some dialogue shots in ${scene.id} are very short. Increase duration or split the line.`,
        sceneId: scene.id,
        requiresApproval: true,
      });
    }
    if (scene.characterIds.length >= 2) {
      result.push({
        id: nextId(),
        kind: 'reaction',
        message: `Add a reaction shot of the second character in ${scene.id} to clarify the relationship.`,
        sceneId: scene.id,
        requiresApproval: true,
      });
    }
    // tension suggestion for dramatic scenes
    if (/fight|battle|crisis|danger/i.test(scene.summary + ' ' + scene.title)) {
      result.push({
        id: nextId(),
        kind: 'tension',
        message: `Raise tension in ${scene.id} with a close-up during the decisive action.`,
        sceneId: scene.id,
        requiresApproval: true,
      });
    }
  }
  (film as { adaptiveSuggestions?: CreativeSuggestion[] }).adaptiveSuggestions = result;
  return result;
}

export function suggest(film: FilmProject, sceneId?: string): CreativeSuggestion[] {
  return adaptiveSuggestions(film, sceneId);
}

export function suggestions(film: FilmProject, sceneId?: string): CreativeSuggestion[] {
  return adaptiveSuggestions(film, sceneId);
}

export function creativeSuggestions(film: FilmProject, sceneId?: string): CreativeSuggestion[] {
  return adaptiveSuggestions(film, sceneId);
}

export function adaptiveStorytelling(film: FilmProject, sceneId?: string): CreativeSuggestion[] {
  return adaptiveSuggestions(film, sceneId);
}

export function suggestImprovements(film: FilmProject, sceneId?: string): CreativeSuggestion[] {
  return adaptiveSuggestions(film, sceneId);
}

export default { adaptiveSuggestions, AdaptiveStoryteller };