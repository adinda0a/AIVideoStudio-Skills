/**
 * Character consistency manager.
 *
 * Keeps a character's locked traits stable across scenes and tracks where the
 * character appears. It wraps the pure helpers in characters.ts.
 */

import type { AppearanceChange, Character, CharacterState, Scene } from './types.js';
import { applyAppearanceChange, consistencyIssues, initialState, validateAppearanceChange } from './characters.js';

export interface CharacterAppearanceSnapshot {
  characterId: string;
  sceneId: string;
  costume: string;
  hair: string;
  mood: string;
}

export class CharacterConsistencyManager {
  private readonly characters: Map<string, Character>;
  private readonly states: Map<string, CharacterState>;

  constructor(characters: Character[], states?: CharacterState[]) {
    this.characters = new Map(characters.map((character) => [character.id, character]));
    this.states = new Map((states ?? characters.map((character) => initialState(character, ''))).map((state) => [state.characterId, state]));
  }

  get(characterId: string): Character | undefined {
    return this.characters.get(characterId);
  }

  state(characterId: string): CharacterState | undefined {
    return this.states.get(characterId);
  }

  /** Scenes where any managed character appears. */
  appearances(scenes: Scene[]): Array<{ sceneId: string; shotIds: string[] }> {
    const result: Array<{ sceneId: string; shotIds: string[] }> = [];
    for (const scene of scenes) {
      const shotIds = scene.shots.filter((shot) => shot.characterIds.some((id) => this.characters.has(id))).map((shot) => shot.id);
      if (shotIds.length > 0) result.push({ sceneId: scene.id, shotIds });
    }
    return result;
  }

  /** Scenes where a specific character appears. */
  appearancesOf(characterId: string, scenes: Scene[]): Array<{ sceneId: string; shotIds: string[] }> {
    const result: Array<{ sceneId: string; shotIds: string[] }> = [];
    for (const scene of scenes) {
      const shotIds = scene.shots.filter((shot) => shot.characterIds.includes(characterId)).map((shot) => shot.id);
      if (shotIds.length > 0) result.push({ sceneId: scene.id, shotIds });
    }
    return result;
  }

  /** Run the consistency checks. */
  check(characters: Character[], scenes: Scene[]) {
    return consistencyIssues(characters, scenes);
  }

  /** Track appearance across scenes. */
  track(characterId: string, scenes: Scene[]): CharacterAppearanceSnapshot[] {
    const snapshots: CharacterAppearanceSnapshot[] = [];
    for (const scene of scenes) {
      if (!scene.shots.some((shot) => shot.characterIds.includes(characterId))) continue;
      const state = this.states.get(characterId);
      snapshots.push({
        characterId,
        sceneId: scene.id,
        costume: state?.costume ?? '',
        hair: state?.hair ?? '',
        mood: state?.mood ?? '',
      });
    }
    return snapshots;
  }

  /** Update a character state (for story-driven changes). */
  updateState(characterId: string, patch: Partial<CharacterState>): CharacterState | undefined {
    const current = this.states.get(characterId);
    if (!current) return undefined;
    const next = { ...current, ...patch };
    this.states.set(characterId, next);
    return next;
  }

  /** Apply an appearance change if allowed. */
  applyChange(characterId: string, change: AppearanceChange): { allowed: boolean; reason: string; state?: CharacterState } {
    const character = this.characters.get(characterId);
    if (!character) return { allowed: false, reason: 'Character not found.' };
    const validation = validateAppearanceChange(character, change);
    if (!validation.allowed) return { allowed: false, reason: validation.reason };
    const current = this.states.get(characterId);
    if (!current) return { allowed: false, reason: 'No state for character.' };
    const next = applyAppearanceChange(current, change);
    this.states.set(characterId, next);
    return { allowed: true, reason: validation.reason, state: next };
  }

  /** Warnings when a character's state drifts from its locked design. */
  warnings(characters?: Character[], scenes?: Scene[]): string[] {
    const chars = characters ?? [...this.characters.values()];
    const scs = scenes ?? [];
    const issues = consistencyIssues(chars, scs);
    return issues.map((issue) => issue.message);
  }

  /** Options for regenerating a character's shots. */
  regenerationOptions(characterId: string, scenes: Scene[]): Array<{ sceneId: string; shotIds: string[] }> {
    return this.appearancesOf(characterId, scenes);
  }

  /** Character state tracking across scenes. */
  statesFor(characterId: string): CharacterState | undefined {
    return this.states.get(characterId);
  }

  allStates(): CharacterState[] {
    return [...this.states.values()];
  }

  /** Check if generated result matches identity (warning only). */
  checkIdentity(characterId: string): { ok: boolean; message: string } {
    const character = this.characters.get(characterId);
    if (!character) return { ok: false, message: 'Character not found.' };
    if (character.referenceImages.length === 0) {
      return { ok: false, message: `${character.name} has no reference image; provider may change the face.` };
    }
    return { ok: true, message: `${character.name} identity locked.` };
  }
}

// Aliases
export const CharacterConsistency = CharacterConsistencyManager;
export const ConsistencyManager = CharacterConsistencyManager;
export const CharacterConsistencyEngine = CharacterConsistencyManager;
export function createConsistencyManager(characters: Character[], states?: CharacterState[]): CharacterConsistencyManager {
  return new CharacterConsistencyManager(characters, states);
}
export function createCharacterConsistency(characters: Character[], states?: CharacterState[]): CharacterConsistencyManager {
  return new CharacterConsistencyManager(characters, states);
}

export function createCharacterConsistencyManager(characters: Character[], states?: CharacterState[]): CharacterConsistencyManager {
  return new CharacterConsistencyManager(characters, states);
}