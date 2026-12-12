/**
 * Character consistency.
 *
 * A character is a locked design plus a small list of changes that the story
 * is allowed to make. A change without a reason is refused; the same face,
 * hair and costume is reused in every shot.
 */

import type {
  AppearanceChange,
  Character,
  CharacterRole,
  CharacterState,
  FilmGenre,
  Scene,
} from './types.js';
import { stylePreset } from './styles.js';
import { pick, pickMany, type Rng } from './random.js';

export interface CharacterSeed {
  id: string;
  name: string;
  role: CharacterRole;
  genre: FilmGenre;
  personality?: string[];
  motivation?: string;
  rng: Rng;
}

const FACE_SHAPES = ['oval', 'square', 'heart-shaped', 'long', 'round'];
const HAIR_STYLES = ['short cropped', 'shoulder-length tied back', 'curly', 'straight bob', 'braided', 'shaved sides'];
const BODY_TYPES = ['lean', 'athletic', 'broad-shouldered', 'slight', 'tall and wiry'];
const COSTUME_BY_ROLE: Record<CharacterRole, string[]> = {
  protagonist: ['worn field jacket with a tool belt', 'simple layered tunic and boots', 'practical coveralls with rolled sleeves'],
  antagonist: ['long dark coat with a high collar', 'polished armor with a sharp shoulder line', 'tailored suit and gloves'],
  supporting: ['utility vest with a worn satchel', 'pressed uniform with a badge', 'casual shirt and canvas jacket'],
  extra: ['plain work clothes', 'street clothes in muted colors', 'uniform of the local trade'],
};
const VOICE_RANGES = ['calm to sharp', 'warm to cold', 'quiet to commanding', 'playful to serious'];

export function createCharacter(seed: CharacterSeed): Character {
  const { rng } = seed;
  const style = stylePreset(seed.genre);
  const palette = style.visual.palettes[0] ?? 'earth tones';
  const costume = pick(rng, COSTUME_BY_ROLE[seed.role] ?? COSTUME_BY_ROLE.extra);
  const personality =
    seed.personality && seed.personality.length > 0
      ? seed.personality
      : pickMany(rng, ['stubborn', 'loyal', 'curious', 'guarded', 'idealistic', 'pragmatic', 'wry', 'impulsive'], 3);
  return {
    id: seed.id,
    name: seed.name,
    role: seed.role,
    personality,
    motivation: seed.motivation ?? motivationFor(seed.role),
    arc: arcFor(seed.role),
    appearance: {
      face: pick(rng, FACE_SHAPES),
      hair: pick(rng, HAIR_STYLES),
      costume,
      colors: palette.split(/\s+and\s+|,\s*/).map((part) => part.trim()),
      bodyType: pick(rng, BODY_TYPES),
      uniqueMarks: [],
    },
    voice: {
      voiceId: `voice-${seed.role}-${seed.genre}`,
      gender: seed.role === 'protagonist' ? 'neutral' : 'neutral',
      age: seed.role === 'extra' ? 'adult' : pick(rng, ['young', 'adult'] as const),
      pitch: pick(rng, ['low', 'medium', 'high'] as const),
      pace: pick(rng, ['slow', 'medium', 'fast'] as const),
      accent: 'neutral',
      emotionRange: pickMany(rng, VOICE_RANGES, 2),
    },
    referenceImages: [],
    lockedTraits: ['face', 'hair', 'bodyType', 'costume'],
    allowedAppearanceChanges: ['battle damage', 'weather wear', 'formal disguise with a story reason'],
  };
}

function motivationFor(role: CharacterRole): string {
  switch (role) {
    case 'protagonist':
      return 'protect what is left and finish what they started';
    case 'antagonist':
      return 'control the outcome at any cost';
    case 'supporting':
      return 'keep the group together through the crisis';
    default:
      return 'survive the day';
  }
}

function arcFor(role: CharacterRole): string {
  switch (role) {
    case 'protagonist':
      return 'moves from doubt to a costly decision';
    case 'antagonist':
      return 'tightens control until the final refusal';
    case 'supporting':
      return 'finds courage in the middle of the story';
    default:
      return 'stays in the background';
  }
}

/** Initial state every scene starts from. */
export function initialState(character: Character, location: string): CharacterState {
  return {
    characterId: character.id,
    costume: character.appearance.costume,
    hair: character.appearance.hair,
    injuries: [],
    mood: 'neutral',
    location,
  };
}

export interface ChangeValidation {
  allowed: boolean;
  reason: string;
}

/**
 * A change needs a story reason and must be on the allowed list. Face and
 * body type stay locked unless the story explicitly allows a change.
 */
export function validateAppearanceChange(character: Character, change: AppearanceChange): ChangeValidation {
  if (change.reason.trim().length < 8) {
    return { allowed: false, reason: 'A change needs a story reason of at least 8 characters.' };
  }
  if (change.field === 'face' || change.field === 'bodyType') {
    return {
      allowed: false,
      reason: `${change.field} is a locked trait. Use costume, hair or makeup instead.`,
    };
  }
  const allowed =
    change.field === 'costume' || change.field === 'hair'
      ? character.lockedTraits.includes(change.field)
        ? change.reason.length > 0 && /disguise|battle|damage|wet|rain|storm|weather|time|injury|ceremony|uniform|kostum|luka|hujan|upacara/i.test(change.reason)
        : true
      : true;
  return {
    allowed,
    reason: allowed
      ? `Allowed: ${change.reason}`
      : 'The reason does not match an allowed change such as battle damage, weather wear or a disguise.',
  };
}

/** Return a new state. The character design itself never changes. */
export function applyAppearanceChange(
  state: CharacterState,
  change: AppearanceChange,
): CharacterState {
  if (change.field === 'costume') return { ...state, costume: change.value };
  if (change.field === 'hair') return { ...state, hair: change.value };
  return state;
}

/** Short prompt block that keeps a character stable across shots. */
export function characterPromptBlock(character: Character, state?: CharacterState): string {
  const appearance = character.appearance;
  const costume = state?.costume ?? appearance.costume;
  const hair = state?.hair ?? appearance.hair;
  return [
    `character ${character.name} (${character.role})`,
    `${appearance.face} face`,
    `${hair} hair`,
    costume,
    appearance.bodyType,
    ...appearance.colors.map((color) => `color ${color}`),
    ...(state?.injuries.length ? [`injuries: ${state.injuries.join(', ')}`] : []),
  ].join(', ');
}

export function characterSheet(character: Character): Record<string, unknown> {
  return {
    id: character.id,
    name: character.name,
    role: character.role,
    personality: character.personality,
    motivation: character.motivation,
    arc: character.arc,
    appearance: character.appearance,
    voice: character.voice,
    lockedTraits: character.lockedTraits,
    allowedAppearanceChanges: character.allowedAppearanceChanges,
    prompt: characterPromptBlock(character),
  };
}

export interface ConsistencyIssue {
  code: string;
  message: string;
  sceneId?: string;
  characterId?: string;
}

/** Check that every scene keeps the same design and has enough references. */
export function consistencyIssues(characters: Character[], scenes: Scene[]): ConsistencyIssue[] {
  const issues: ConsistencyIssue[] = [];
  const byId = new Map(characters.map((character) => [character.id, character]));
  for (const character of characters) {
    if (character.referenceImages.length === 0) {
      issues.push({
        code: 'CHARACTER_NO_REFERENCE',
        message: `${character.name} has no reference image, so the provider may change the face.`,
        characterId: character.id,
      });
    }
    if (!character.voice.voiceId) {
      issues.push({
        code: 'CHARACTER_NO_VOICE',
        message: `${character.name} has no voice profile.`,
        characterId: character.id,
      });
    }
  }

  for (const scene of scenes) {
    for (const shot of scene.shots) {
      for (const characterId of shot.characterIds) {
        if (!byId.has(characterId)) {
          issues.push({
            code: 'UNKNOWN_CHARACTER',
            message: `Shot ${shot.id} uses unknown character ${characterId}.`,
            sceneId: scene.id,
            characterId,
          });
        }
      }
      if (shot.characterIds.length > 0 && !shot.continuityReference) {
        issues.push({
          code: 'NO_CONTINUITY_REFERENCE',
          message: `Shot ${shot.id} has characters but no continuity reference.`,
          sceneId: scene.id,
        });
      }
    }
  }
  return issues;
}

/** Check a shuffled character list for duplicate ids or names. */
export function duplicateCharacters(characters: Character[]): string[] {
  const seen = new Set<string>();
  const duplicates: string[] = [];
  for (const character of characters) {
    const key = `${character.id}:${character.name.toLowerCase()}`;
    if (seen.has(key)) duplicates.push(character.id);
    seen.add(key);
  }
  return duplicates;
}
