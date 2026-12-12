/**
 * Cinematography engine.
 *
 * Shot size, angle, movement, lens, depth of field, composition, lighting and
 * palette are chosen from the story beat and the style. Every movement comes
 * with a reason linked to the action, so the plan is not random.
 */

import type {
  CameraAngle,
  CameraMovement,
  CameraPlan,
  CinematographyPlan,
  ColorPalette,
  DepthOfField,
  LightingDesign,
  Scene,
  ShotSize,
} from './types.js';
import { stylePreset, type StylePreset } from './styles.js';
import { pick, round, type Rng } from './random.js';

export const SHOT_SIZES: ShotSize[] = [
  'extreme-wide',
  'wide',
  'full',
  'medium',
  'close-up',
  'extreme-close-up',
  'over-the-shoulder',
  'point-of-view',
];

export const CAMERA_MOVEMENTS: CameraMovement[] = [
  'static',
  'pan',
  'tilt',
  'dolly-in',
  'dolly-out',
  'tracking',
  'orbit',
  'crane',
  'handheld',
  'steadicam',
  'zoom',
  'push-in',
  'pull-out',
];

export const CAMERA_ANGLES: CameraAngle[] = [
  'eye-level',
  'low-angle',
  'high-angle',
  'bird-eye',
  'worm-eye',
  'dutch-angle',
  'shoulder-level',
];

export const LENS_MM = [14, 18, 24, 35, 50, 85, 100, 135];

const SHOT_LENS: Record<ShotSize, number> = {
  'extreme-wide': 14,
  wide: 18,
  full: 24,
  medium: 35,
  'close-up': 50,
  'extreme-close-up': 85,
  'over-the-shoulder': 50,
  'point-of-view': 24,
};

const SHOT_COMPOSITION: Record<ShotSize, string> = {
  'extreme-wide': 'tiny subject in a large frame; the place sets the stakes',
  wide: 'subject and context share the frame',
  full: 'full body with clear silhouette and blocking',
  medium: 'waist-up; hands and face carry the beat',
  'close-up': 'eyes and mouth at the center of attention',
  'extreme-close-up': 'one detail fills the frame; use sparingly',
  'over-the-shoulder': 'foreground shoulder frames the other face',
  'point-of-view': 'camera is the character; eyeline must match the cut',
};

const MOVEMENT_REASON: Record<CameraMovement, string> = {
  static: 'holds still so the performance carries the beat',
  pan: 'follows attention to a new subject inside the same space',
  tilt: 'reveals height, scale or a threat above or below',
  'dolly-in': 'physically moves closer as the decision lands',
  'dolly-out': 'physically moves away and shows the cost of the moment',
  tracking: 'keeps body motion continuous with the character',
  orbit: 'shows both faces in a conflict without cutting',
  crane: 'reveals the scale of the location or the battle',
  handheld: 'puts the audience inside the chaos',
  steadicam: 'follows smoothly through a complex space',
  zoom: 'changes framing optically without moving the camera',
  'push-in': 'adds pressure by narrowing the frame',
  'pull-out': 'releases pressure and shows the wider situation',
};

const ACTION_MOVEMENTS: Array<{ pattern: RegExp; movements: CameraMovement[] }> = [
  { pattern: /\b(run|chase|escape|flee|lari|kejar|kabur)\b/i, movements: ['tracking', 'steadicam', 'handheld'] },
  { pattern: /\b(fight|battle|clash|punch|hit|bertarung|bertempur|pukul)\b/i, movements: ['handheld', 'orbit', 'push-in'] },
  { pattern: /\b(reveal|show|tampak|terlihat|muncul)\b/i, movements: ['crane', 'pull-out', 'tilt'] },
  { pattern: /\b(decide|realize|understand|sadar|memutuskan|tahu)\b/i, movements: ['dolly-in', 'push-in', 'static'] },
  { pattern: /\b(lose|grief|goodbye|hilang|kehilangan|perpisahan)\b/i, movements: ['dolly-out', 'pull-out', 'static'] },
  { pattern: /\b(wait|listen|watch|menunggu|mendengar|melihat)\b/i, movements: ['static', 'push-in'] },
  { pattern: /\b(walk|move|berjalan|bergerak)\b/i, movements: ['tracking', 'steadicam'] },
];

export interface CameraChoiceInput {
  action: string;
  emotion: string;
  shotSize?: ShotSize;
  shotIndex: number;
  style: FilmGenreLike;
  charactersInShot: number;
  rng: Rng;
}

type FilmGenreLike = Parameters<typeof stylePreset>[0];

/** Pick a movement from the action first, then the style bias. */
export function movementFor(input: CameraChoiceInput): { movement: CameraMovement; reason: string } {
  const style = stylePreset(input.style);
  const matched = ACTION_MOVEMENTS.find((entry) => entry.pattern.test(input.action));
  const allowed = matched
    ? matched.movements.filter((movement) => style.camera.movementBias.includes(movement))
    : [];
  const pool =
    allowed.length > 0
      ? allowed
      : matched
        ? matched.movements
        : style.camera.movementBias.filter((movement) => movement !== 'static');
  const movement =
    input.shotIndex === 0 && !matched
      ? 'static'
      : pool.length > 0
        ? pick(input.rng, pool)
        : 'static';
  const base = MOVEMENT_REASON[movement];
  const context = input.charactersInShot > 1 && movement === 'orbit' ? ' It also keeps both characters in frame.' : '';
  return { movement, reason: `The camera ${base}.${context}` };
}

export function angleFor(shotSize: ShotSize, emotion: string, rng: Rng): CameraAngle {
  if (/fear|takut|threat|ancaman|dread/i.test(emotion)) return rng() > 0.5 ? 'dutch-angle' : 'low-angle';
  if (/power|victory|kemenangan|heroik/i.test(emotion)) return 'low-angle';
  if (/loss|grief|sedih|kehilangan/i.test(emotion)) return 'high-angle';
  if (shotSize === 'extreme-wide' || shotSize === 'wide') return rng() > 0.6 ? 'high-angle' : 'eye-level';
  if (shotSize === 'point-of-view') return 'eye-level';
  return 'eye-level';
}

export function depthOfFieldFor(shotSize: ShotSize, lensMm: number): DepthOfField {
  if (shotSize === 'close-up' || shotSize === 'extreme-close-up' || lensMm >= 85) return 'shallow';
  if (shotSize === 'extreme-wide' || shotSize === 'wide' || lensMm <= 18) return 'deep';
  return 'medium';
}

export function focusFor(shotSize: ShotSize, depth: DepthOfField): string {
  if (shotSize === 'over-the-shoulder') return 'focus on the far face, shoulder soft';
  if (shotSize === 'point-of-view') return 'focus where the character looks';
  return depth === 'shallow' ? 'focus on the eyes' : depth === 'deep' ? 'focus from foreground to horizon' : 'focus on the subject';
}

export function cameraForShot(input: Omit<CameraChoiceInput, 'rng'> & { rng?: Rng }): CameraPlan {
  const rng = input.rng ?? (() => 0.5);
  const style = stylePreset(input.style);
  const shotSize =
    input.shotSize ?? pick(rng, style.camera.shotBias.length > 0 ? style.camera.shotBias : SHOT_SIZES);
  const preferredLens = SHOT_LENS[shotSize];
  const lensMm = style.camera.preferredLenses.includes(preferredLens)
    ? preferredLens
    : closest(style.camera.preferredLenses, preferredLens);
  const depth = depthOfFieldFor(shotSize, lensMm);
  const { movement, reason } = movementFor({ ...input, shotSize, rng });
  const angle = angleFor(shotSize, input.emotion, rng);
  return {
    shotSize,
    angle,
    movement,
    movementReason: reason,
    lensMm,
    depthOfField: depth,
    composition: `${SHOT_COMPOSITION[shotSize]}; ${style.camera.composition}`,
    focus: focusFor(shotSize, depth),
    framing: `${aspectFrame(shotSize)} frame`,
  };
}

function aspectFrame(shotSize: ShotSize): string {
  return shotSize === 'extreme-close-up' || shotSize === 'close-up' ? 'tight' : 'balanced';
}

function closest(values: number[], target: number): number {
  return values.reduce((best, value) => (Math.abs(value - target) < Math.abs(best - target) ? value : best), values[0] ?? target);
}

export function lightingFor(styleId: FilmGenreLike, mood: string, timeOfDay: string): LightingDesign {
  const style = stylePreset(styleId);
  const night = /night|malam/i.test(timeOfDay);
  const warm = /warm|golden|sunset|senja/i.test(timeOfDay);
  const temperature = night ? 'cool 5600K with blue ambient' : warm ? 'warm 3200K practicals' : 'neutral 4300K daylight';
  const moodKey = /fear|takut|dread/i.test(mood)
    ? 'single hard source with deep shadow'
    : /joy|happy|senang/i.test(mood)
      ? 'broad soft source with gentle fill'
      : style.lighting.key;
  return {
    style: style.lighting.style,
    key: moodKey,
    fill: night ? 'minimal bounce from the floor' : 'soft bounce from a white wall',
    backlight: night ? 'practical rim from a window or sign' : 'sun rim or reflected sky',
    colorTemperature: temperature,
    contrast: style.lighting.contrast,
    mood,
    practicals: night ? ['window glow', 'street sign'] : warm ? ['lamp', 'candle'] : ['window', 'sky bounce'],
  };
}

export function paletteFor(styleId: FilmGenreLike, index: number, mood: string): ColorPalette {
  const style = stylePreset(styleId);
  const name = style.visual.palettes[index % Math.max(1, style.visual.palettes.length)] ?? style.visual.palettes[0]!;
  return {
    name,
    colors: name.split(/\s+and\s+|,\s*/).map((part) => part.trim()).filter((part) => part.length > 0),
    saturation: /horror|desaturated/i.test(style.visual.colorGrading) ? 'low' : 'natural',
    contrast: style.visual.contrast,
  };
}

export function buildCinematographyPlan(scenes: Scene[], styleId: FilmGenreLike): CinematographyPlan {
  const style = stylePreset(styleId);
  const sceneLook = scenes.map((scene, index) => ({
    sceneId: scene.id,
    lighting: lightingFor(styleId, scene.mood, scene.timeOfDay),
    palette: paletteFor(styleId, index, scene.mood),
    lensSet: [...new Set([...style.camera.preferredLenses, 50])].sort((a, b) => a - b),
    coverage: scene.shots.map((shot) => ({
      shotId: shot.id,
      purpose: shotPurpose(shot.camera.shotSize, shot.index, scene.shots.length),
      shotSize: shot.camera.shotSize,
      movement: shot.camera.movement,
      reason: shot.camera.movementReason,
    })),
  }));
  return {
    sceneLook,
    rules: [
      'Each scene keeps one key light source so coverage stays consistent.',
      'Camera movement follows the action or the emotion, never decoration.',
      'Do not cut between shots with a different lens and angle on the same face.',
      'Keep screen direction across the scene; do not cross the line.',
    ],
  };
}

export function shotPurpose(shotSize: ShotSize, index: number, total: number): string {
  if (index === 0) return 'establish the space and the geography';
  if (index === total - 1) return 'land the scene outcome and hand off to the next scene';
  if (shotSize === 'close-up' || shotSize === 'extreme-close-up') return 'show the emotional turn';
  if (shotSize === 'over-the-shoulder') return 'show the relationship between two characters';
  return `cover the action beat ${index + 1} of ${total}`;
}

/** Format a camera plan as a prompt block for a video provider. */
export function cameraPromptBlock(plan: CameraPlan): string {
  return [
    `${plan.shotSize.replace(/-/g, ' ')} shot`,
    `${plan.angle.replace(/-/g, ' ')} angle`,
    `${plan.movement.replace(/-/g, ' ')} camera move`,
    `${plan.lensMm}mm lens`,
    `${plan.depthOfField} depth of field`,
    plan.composition,
  ].join(', ');
}

export function planDuration(plan: CinematographyPlan, scenes: Scene[]): number {
  return round(
    scenes.reduce((sum, scene) => sum + scene.shots.reduce((inner, shot) => inner + shot.durationSeconds, 0), 0),
  );
}
