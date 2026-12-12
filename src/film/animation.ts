/**
 * Animation engine.
 *
 * Builds character motion, facial expression, lip sync and transition data
 * for one shot. The data is renderer-neutral: 2D and 3D renderers read the
 * same plan and map it to their own rigs.
 */

import type { AnimationPlan, Character, LipSyncCue, Shot } from './types.js';
import { stylePreset } from './styles.js';
import { round } from './random.js';

export interface AnimationInput {
  shot: Pick<Shot, 'id' | 'action' | 'dialogue' | 'characterIds' | 'durationSeconds' | 'camera'>;
  characters: Character[];
  styleId: Parameters<typeof stylePreset>[0];
}

const VISEME_BY_LETTER: Record<string, string> = {
  a: 'AA',
  e: 'E',
  i: 'I',
  o: 'O',
  u: 'U',
  m: 'MBP',
  b: 'MBP',
  p: 'MBP',
  f: 'FV',
  v: 'FV',
  w: 'WQ',
  q: 'WQ',
  l: 'L',
  r: 'R',
  t: 'TD',
  d: 'TD',
  n: 'TD',
  s: 'SS',
  z: 'SS',
  c: 'SS',
  k: 'KG',
  g: 'KG',
  h: 'REST',
  j: 'SS',
  x: 'SS',
  y: 'I',
};

/** Seconds per word by pace. Used for timing, not for audio synthesis. */
export const SECONDS_PER_WORD: Record<'slow' | 'medium' | 'fast', number> = {
  slow: 0.46,
  medium: 0.34,
  fast: 0.26,
};

export function estimateSpeechSeconds(text: string, pace: 'slow' | 'medium' | 'fast' = 'medium'): number {
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  return round(Math.max(0.8, words * SECONDS_PER_WORD[pace] + 0.35), 2);
}

/** Local, provider-free viseme track from the words. */
export function textToVisemes(
  text: string,
  startSeconds: number,
  pace: 'slow' | 'medium' | 'fast' = 'medium',
): Array<{ atSeconds: number; viseme: string; durationSeconds: number }> {
  const words = text.toLowerCase().split(/\s+/).filter(Boolean);
  const perWord = SECONDS_PER_WORD[pace];
  const result: Array<{ atSeconds: number; viseme: string; durationSeconds: number }> = [];
  let cursor = startSeconds;
  for (const word of words) {
    const letters = [...word].filter((letter) => /[a-z]/.test(letter));
    if (letters.length === 0) {
      cursor += perWord * 0.4;
      continue;
    }
    const step = perWord / letters.length;
    for (const letter of letters) {
      result.push({
        atSeconds: round(cursor, 3),
        viseme: VISEME_BY_LETTER[letter] ?? 'REST',
        durationSeconds: round(step, 3),
      });
      cursor += step;
    }
    cursor += perWord * 0.15;
  }
  return result;
}

export function buildLipSync(lines: Shot['dialogue'], shotStart = 0): LipSyncCue[] {
  let cursor = shotStart + 0.6;
  return lines.map((line) => {
    const duration = estimateSpeechSeconds(line.text, line.pace);
    const cue: LipSyncCue = {
      lineId: line.id,
      characterId: line.characterId,
      visemes: textToVisemes(line.text, round(cursor, 3), line.pace),
    };
    cursor += duration + 0.3;
    return cue;
  });
}

const EXPRESSION_BY_EMOTION: Array<{ pattern: RegExp; expression: string; intensity: number }> = [
  { pattern: /doubt|unsure|ragu/i, expression: 'tight brows, eyes away', intensity: 0.45 },
  { pattern: /alarm|shock|kaget/i, expression: 'wide eyes, open mouth', intensity: 0.8 },
  { pattern: /grief|sad|sedih/i, expression: 'lowered gaze, still jaw', intensity: 0.6 },
  { pattern: /fear|takut/i, expression: 'shallow breath, fixed stare', intensity: 0.75 },
  { pattern: /resolve|firm|tegas/i, expression: 'set jaw, direct eyeline', intensity: 0.7 },
  { pattern: /hope|harapan/i, expression: 'soft eyes, small smile', intensity: 0.35 },
  { pattern: /dry humor|joke|lucu/i, expression: 'one-sided smile, flat brows', intensity: 0.3 },
];

export function expressionFor(emotion: string): { expression: string; intensity: number } {
  const match = EXPRESSION_BY_EMOTION.find((entry) => entry.pattern.test(emotion));
  return match ?? { expression: 'neutral attention', intensity: 0.3 };
}

export function motionFor(action: string): string {
  if (/\b(run|chase|flee|lari|kejar)\b/i.test(action)) return 'sprint cycle with forward lean';
  if (/\b(fight|punch|strike|battle|bertarung|pukul)\b/i.test(action)) return 'strike with full weight transfer';
  if (/\b(walk|move|berjalan)\b/i.test(action)) return 'measured walk with steady head';
  if (/\b(turn|look|menoleh)\b/i.test(action)) return 'turn with a settle on the eyeline';
  if (/\b(fall|collapse|jatuh)\b/i.test(action)) return 'fall with contact and recoil';
  if (/\b(sit|wait|duduk|menunggu)\b/i.test(action)) return 'quiet idle with a small weight shift';
  return 'grounded idle with attention on the other character';
}

export function buildAnimationPlan(input: AnimationInput): AnimationPlan {
  const style = stylePreset(input.styleId);
  const characters = input.characters.filter((character) => input.shot.characterIds.includes(character.id));
  const start = 0;
  const characterMotions = characters.length
    ? characters.map((character) => ({
        characterId: character.id,
        motion: motionFor(input.shot.action),
        startSeconds: start,
        durationSeconds: input.shot.durationSeconds,
      }))
    : [];
  const expressions = input.shot.dialogue.flatMap((line) => {
    const { expression, intensity } = expressionFor(line.emotion);
    return [{ characterId: line.characterId, expression, intensity, atSeconds: start + 0.4 }];
  });
  const lipSync = buildLipSync(input.shot.dialogue, start);
  return {
    mode: style.animation.mode === '2d' ? '2d' : '3d',
    characterMotions,
    expressions,
    lipSync,
    sceneTransitions: ['cut on action', 'match cut on the eyeline'],
    motionContinuity: [
      `Keep the screen direction of the ${input.shot.camera.movement} move.`,
      'Preserve costume and hair state from the continuity reference.',
      style.animation.notes,
    ],
  };
}

/** Check motion between consecutive shots: a jump without a cut is a warning. */
export function checkMotionContinuity(shots: Shot[]): Array<{ code: string; message: string; shotId: string }> {
  const issues: Array<{ code: string; message: string; shotId: string }> = [];
  for (let index = 1; index < shots.length; index += 1) {
    const previous = shots[index - 1]!;
    const current = shots[index]!;
    if (previous.sceneId !== current.sceneId) continue;
    const opposite =
      (previous.camera.movement === 'tracking' && current.camera.movement === 'tracking') &&
      /left|kiri/i.test(previous.action) !== /left|kiri/i.test(current.action);
    if (opposite) {
      issues.push({
        code: 'SCREEN_DIRECTION_FLIP',
        message: `Shots ${previous.id} and ${current.id} cross the line without a neutral shot.`,
        shotId: current.id,
      });
    }
    if (current.characterIds.some((id) => !previous.characterIds.includes(id)) && current.camera.shotSize === 'point-of-view') {
      issues.push({
        code: 'POV_WITHOUT_SETUP',
        message: `Shot ${current.id} is a POV with a character who was not in the previous shot.`,
        shotId: current.id,
      });
    }
  }
  return issues;
}
