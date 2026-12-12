/**
 * Storyboard generator.
 *
 * One script scene becomes a list of shots. Each shot carries every field a
 * generation provider needs: ids, characters, environment, camera, duration,
 * light, action, dialogue, sound, prompt and a continuity reference.
 */

import type { Character, DialogueLine, Scene, Script, Shot, ShotSize, SoundCue, Story } from './types.js';
import { stylePreset } from './styles.js';
import { buildAnimationPlan, estimateSpeechSeconds } from './animation.js';
import { cameraPromptBlock, cameraForShot, lightingFor, paletteFor } from './cinematography.js';
import { characterPromptBlock, initialState } from './characters.js';
import type { CharacterState } from './types.js';
import { clamp, createRng, hashSeed, pick, round, type Rng } from './random.js';

export interface StoryboardOptions {
  story: Story;
  script: Script;
  characters: Character[];
  seed?: number | string;
  /** Shots per scene. Default: from scene length. */
  shotsPerScene?: number;
}

export function buildStoryboard(options: StoryboardOptions): Scene[] {
  const { story, script, characters } = options;
  const rng = createRng(options.seed ?? hashSeed(`${story.title}:${story.logline}`));
  const byId = new Map(characters.map((character) => [character.id, character]));
  const protagonist = characters.find((character) => character.role === 'protagonist');
  const states = new Map<string, CharacterState>();
  let previousShotId = '';

  return script.scenes.map((scriptScene, sceneIndex) => {
    const style = stylePreset(story.styleId);
    const beat = story.beats[sceneIndex];
    const location = scriptScene.heading.split(' - ')[0] ?? scriptScene.heading;
    const timeOfDay = timeOfDayFromHeading(scriptScene.heading);
    const mood = beat?.emotion ?? 'neutral';
    const present = unique([
      ...scriptScene.dialogue.map((line) => line.characterId),
      ...(protagonist ? [protagonist.id] : []),
    ]).filter((id) => byId.has(id));
    const shotCount = clamp(options.shotsPerScene ?? Math.round(scriptScene.durationSeconds / 5), 3, 8);
    const shotDuration = round(scriptScene.durationSeconds / shotCount, 2);
    const fragments = splitAction(scriptScene.action);
    const dialogueSlots = distributeDialogue(scriptScene.dialogue, shotCount);
    const shots: Shot[] = [];

    for (let shotIndex = 0; shotIndex < shotCount; shotIndex += 1) {
      const shotSize = shotSizeFor(shotIndex, shotCount, style.camera.shotBias, rng);
      const action = fragments[shotIndex % Math.max(1, fragments.length)] ?? scriptScene.action;
      const lines = dialogueSlots[shotIndex] ?? [];
      const camera = cameraForShot({
        action,
        emotion: lines[0]?.emotion ?? mood,
        shotSize,
        shotIndex,
        style: story.styleId,
        charactersInShot: present.length,
        rng,
      });
      const lighting = lightingFor(story.styleId, mood, timeOfDay);
      const palette = paletteFor(story.styleId, sceneIndex, mood);
      const shotId = `shot-s${sceneIndex + 1}-${shotIndex + 1}`;
      const shot: Shot = {
        id: shotId,
        sceneId: scriptScene.id,
        index: shotIndex,
        characterIds: present,
        environment: `${location}, ${timeOfDay}`,
        action,
        dialogue: lines,
        narration: shotIndex === 0 ? '' : '',
        sound: soundFor(shotIndex, action, style.audio.ambience, story.styleId),
        camera,
        lighting,
        palette,
        durationSeconds: shotIndex === shotCount - 1
          ? round(scriptScene.durationSeconds - shotDuration * (shotCount - 1), 2)
          : shotDuration,
        visualPrompt: '',
        negativePrompt: negativePromptFor(story.styleId),
        continuityReference: previousShotId || scriptScene.id,
        animation: buildAnimationPlan({
          shot: {
            id: shotId,
            action,
            dialogue: lines,
            characterIds: present,
            durationSeconds: shotDuration,
            camera,
          },
          characters,
          styleId: story.styleId,
        }),
      };
      shot.visualPrompt = buildVisualPrompt(shot, characters, states, story, rng);
      previousShotId = shotId;
      for (const character of characters) {
        if (!states.has(character.id)) states.set(character.id, initialState(character, location));
      }
      shots.push(shot);
    }

    return {
      id: scriptScene.id,
      index: sceneIndex,
      title: beat?.name ?? scriptScene.heading,
      summary: beat?.summary ?? scriptScene.action,
      location,
      timeOfDay,
      mood,
      objective: beat ? objectiveFor(beat.name) : 'move the story forward',
      conflict: beat ? conflictFor(beat.name) : 'the plan meets resistance',
      outcome: beat ? outcomeFor(beat.name) : 'the scene changes the situation',
      characterIds: present,
      durationSeconds: round(shots.reduce((sum, shot) => sum + shot.durationSeconds, 0), 2),
      transitionIn: sceneIndex === 0 ? 'fade in' : 'cut',
      transitionOut: scriptScene.transition,
      shots,
    };
  });
}

export function buildVisualPrompt(
  shot: Shot,
  characters: Character[],
  states: Map<string, CharacterState>,
  story: Story,
  _rng: Rng,
): string {
  const style = stylePreset(story.styleId);
  const cast = characters
    .filter((character) => shot.characterIds.includes(character.id))
    .map((character) => characterPromptBlock(character, states.get(character.id)));
  return [
    ...style.promptFragments,
    ...cast,
    shot.environment,
    shot.action,
    cameraPromptBlock(shot.camera),
    `lighting: ${shot.lighting.key}; ${shot.lighting.colorTemperature}`,
    `palette: ${shot.palette.name}`,
    `shot ${shot.index + 1}, ${shot.durationSeconds}s`,
  ].join(' | ');
}

export function negativePromptFor(styleId: Story['styleId']): string {
  const base = [
    'no text overlay',
    'no watermark',
    'no logo',
    'no extra fingers',
    'no distorted face',
    'no changed costume between shots',
  ];
  if (styleId === 'anime' || styleId === 'cinematic-anime' || styleId === 'animation-2d') {
    base.push('no photorealistic skin', 'no 3D render look');
  }
  if (styleId === 'tokusatsu') base.push('no full CG shot', 'no cartoon look');
  return base.join(', ');
}

export function shotSizeFor(index: number, total: number, bias: ShotSize[], rng: Rng): ShotSize {
  if (index === 0) return bias.includes('extreme-wide') ? 'extreme-wide' : 'wide';
  if (index === total - 1) return bias.includes('close-up') ? 'close-up' : 'medium';
  if (index === Math.floor(total / 2)) return 'close-up';
  return pick(rng, bias.length > 0 ? bias : ['medium', 'full', 'wide']);
}

export function splitAction(action: string): string[] {
  const parts = action
    .split(/(?<=[.!?])\s+/)
    .map((part) => part.trim())
    .filter((part) => part.length > 0);
  return parts.length > 0 ? parts : [action];
}

export function distributeDialogue(lines: DialogueLine[], shotCount: number): DialogueLine[][] {
  const slots: DialogueLine[][] = Array.from({ length: shotCount }, () => []);
  if (lines.length === 0) return slots;
  const start = Math.max(1, Math.floor(shotCount / 3));
  const available = Math.max(1, shotCount - start - 1);
  lines.forEach((line, index) => {
    const slot = start + (index % available);
    slots[Math.min(shotCount - 1, slot)]!.push(line);
  });
  return slots;
}

/** Sum of dialogue time must fit inside the shot. */
export function dialogueFits(lines: DialogueLine[], durationSeconds: number): boolean {
  const total = lines.reduce((sum, line) => sum + estimateSpeechSeconds(line.text, line.pace), 0);
  return total <= durationSeconds + 0.01;
}

export function storyboardDuration(scenes: Scene[]): number {
  return round(scenes.reduce((sum, scene) => sum + scene.durationSeconds, 0), 2);
}

export function shotCount(scenes: Scene[]): number {
  return scenes.reduce((sum, scene) => sum + scene.shots.length, 0);
}

export interface ScenePrompt {
  shotId: string;
  sceneId: string;
  prompt: string;
  negativePrompt: string;
  durationSeconds: number;
  referenceImages: string[];
  continuityReference: string;
}

export function scenePrompts(scenes: Scene[], characters: Character[]): ScenePrompt[] {
  const byId = new Map(characters.map((character) => [character.id, character]));
  return scenes.flatMap((scene) =>
    scene.shots.map((shot) => ({
      shotId: shot.id,
      sceneId: scene.id,
      prompt: shot.visualPrompt,
      negativePrompt: shot.negativePrompt,
      durationSeconds: shot.durationSeconds,
      referenceImages: shot.characterIds.flatMap((id) => byId.get(id)?.referenceImages ?? []),
      continuityReference: shot.continuityReference,
    })),
  );
}

function timeOfDayFromHeading(heading: string): string {
  const match = heading.match(/ - ([A-Z ]+)$/);
  const value = match?.[1]?.toLowerCase();
  if (!value) return 'day';
  if (/night|malam/.test(value)) return 'night';
  if (/dusk|sunset|senja/.test(value)) return 'golden hour';
  if (/dawn|subuh/.test(value)) return 'dawn';
  if (/storm|badai/.test(value)) return 'storm light';
  return 'day';
}

function soundFor(index: number, action: string, ambience: string, styleId: Story['styleId']): SoundCue[] {
  const cues: SoundCue[] = [];
  if (index === 0) {
    cues.push({ kind: 'ambience', description: ambience, atSeconds: 0, durationSeconds: 4 });
  }
  if (/\b(fight|battle|punch|explosion|bertarung|ledakan)\b/i.test(action)) {
    cues.push({ kind: 'effect', description: 'layered impact with a short tail', atSeconds: 0.4, durationSeconds: 1.2 });
  }
  if (/\b(run|chase|kejar|lari)\b/i.test(action)) {
    cues.push({ kind: 'effect', description: 'footsteps and cloth movement', atSeconds: 0.2, durationSeconds: 2 });
  }
  if (/\b(silence|quiet|hening|diam)\b/i.test(action)) {
    cues.push({ kind: 'silence', description: 'hold the room tone down to almost nothing', atSeconds: 0, durationSeconds: 2 });
  }
  if (styleId === 'tokusatsu') {
    cues.push({ kind: 'music', description: 'brass fanfare sting on the hero beat', atSeconds: 0.5, durationSeconds: 3 });
  }
  return cues;
}

function objectiveFor(beatName: string): string {
  const map: Record<string, string> = {
    'Opening image': 'show the world and the problem',
    'Inciting incident': 'force a decision',
    Refusal: 'show the cost of the safe choice',
    'First test': 'prove the hero can act',
    'Midpoint reversal': 'turn an ally into an obstacle',
    'All is lost': 'take away the reason to continue',
    'Final confrontation': 'force the last choice',
    Resolution: 'show what changed',
  };
  return map[beatName] ?? 'move the story forward';
}

function conflictFor(beatName: string): string {
  const map: Record<string, string> = {
    'Opening image': 'the problem is already present',
    'Inciting incident': 'the antagonist sets the clock',
    Refusal: 'fear against duty',
    'First test': 'the plan against the environment',
    'Midpoint reversal': 'loyalty against the truth',
    'All is lost': 'grief against momentum',
    'Final confrontation': 'the last resource against the threat',
    Resolution: 'the cost against the future',
  };
  return map[beatName] ?? 'the obstacle gets harder';
}

function outcomeFor(beatName: string): string {
  const map: Record<string, string> = {
    'Opening image': 'the question is planted',
    'Inciting incident': 'the hero is committed',
    Refusal: 'the hero delays, and the cost grows',
    'First test': 'the hero earns a small win',
    'Midpoint reversal': 'the plan is exposed',
    'All is lost': 'the hero is alone',
    'Final confrontation': 'the threat is resolved, with a cost',
    Resolution: 'the new normal is visible',
  };
  return map[beatName] ?? 'the situation changes';
}

function unique<T>(items: T[]): T[] {
  return [...new Set(items)];
}
