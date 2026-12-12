/**
 * Dialogue and audio production.
 *
 * Plans voice casting, dialogue timing, music, ambience, effects and a mix.
 * Timing is estimated from the text and the character pace; a real
 * text-to-speech adapter can replace the estimate later.
 */

import type {
  AudioPlan,
  Character,
  DialogueTiming,
  MusicCue,
  Scene,
  VoiceAssignment,
} from './types.js';
import { stylePreset } from './styles.js';
import { estimateSpeechSeconds } from './animation.js';
import { round } from './random.js';

export interface AudioPlanInput {
  scenes: Scene[];
  characters: Character[];
  styleId: Parameters<typeof stylePreset>[0];
}

const VOICE_BY_ROLE: Record<string, string> = {
  protagonist: 'voice-warm-mid',
  antagonist: 'voice-cold-low',
  supporting: 'voice-bright-mid',
  extra: 'voice-neutral-mid',
};

export function planAudio(input: AudioPlanInput): AudioPlan {
  const style = stylePreset(input.styleId);
  const byId = new Map(input.characters.map((character) => [character.id, character]));
  const voices = castVoices(input.characters);
  const dialogueTiming: DialogueTiming[] = [];
  const music: MusicCue[] = [];
  const ambience: AudioPlan['ambience'] = [];
  const effects: AudioPlan['effects'] = [];
  let sceneStart = 0;

  for (const scene of input.scenes) {
    music.push({
      sceneId: scene.id,
      style: sceneMusic(scene.mood, style.audio.musicStyle),
      startSeconds: round(sceneStart),
      durationSeconds: round(scene.durationSeconds),
      intensity: intensityFor(scene.mood),
    });
    ambience.push({ sceneId: scene.id, description: style.audio.ambience });

    let shotStart = sceneStart;
    for (const shot of scene.shots) {
      let cursor = shotStart + 0.6;
      for (const line of shot.dialogue) {
        const duration = estimateSpeechSeconds(line.text, line.pace);
        dialogueTiming.push({
          lineId: line.id,
          sceneId: scene.id,
          shotId: shot.id,
          characterId: line.characterId,
          startSeconds: round(cursor),
          endSeconds: round(cursor + duration),
          estimated: true,
        });
        cursor += duration + 0.3;
        if (cursor > shotStart + shot.durationSeconds) {
          // The line still plays; the note is in the quality check.
          cursor = shotStart + shot.durationSeconds - 0.2;
        }
      }
      for (const cue of shot.sound) {
        if (cue.kind === 'effect' || cue.kind === 'silence') {
          effects.push({ shotId: shot.id, description: cue.description });
        }
      }
      shotStart += shot.durationSeconds;
    }
    sceneStart += scene.durationSeconds;
  }

  // Every speaking character must have a voice.
  for (const timing of dialogueTiming) {
    if (!voices.some((voice) => voice.characterId === timing.characterId)) {
      const character = byId.get(timing.characterId);
      if (character) voices.push(...castVoices([character]));
    }
  }

  return {
    voices,
    dialogueTiming,
    music,
    ambience,
    effects,
    mix: { dialogueLufs: -16, musicLufs: -26, effectsLufs: -20, masterLufs: -14 },
  };
}

export function castVoices(characters: Character[]): VoiceAssignment[] {
  return characters.map((character) => ({
    characterId: character.id,
    voiceId: character.voice.voiceId || VOICE_BY_ROLE[character.role] || 'voice-neutral-mid',
    reason: [
      `role ${character.role}`,
      `${character.voice.age} ${character.voice.gender} voice`,
      `${character.voice.pitch} pitch`,
      character.personality.slice(0, 2).join(', '),
    ].join('; '),
  }));
}

/** Replace the voice of one character and keep the rest. */
export function recastVoice(plan: AudioPlan, characterId: string, voiceId: string, reason: string): AudioPlan {
  if (reason.trim().length < 4) throw new Error('Recasting a voice needs a reason.');
  return {
    ...plan,
    voices: plan.voices.map((voice) =>
      voice.characterId === characterId ? { ...voice, voiceId, reason: `${voice.reason}; recast: ${reason}` } : voice,
    ),
  };
}

export function intensityFor(mood: string): number {
  if (/fear|alarm|shock|fear and resolve/i.test(mood)) return 0.85;
  if (/grief/i.test(mood)) return 0.35;
  if (/resolve/i.test(mood)) return 0.7;
  if (/hope/i.test(mood)) return 0.3;
  return 0.5;
}

export function sceneMusic(mood: string, base: string): string {
  if (/grief/i.test(mood)) return `${base}, sparse and low`;
  if (/fear|alarm/i.test(mood)) return `${base}, tense pulse`;
  if (/resolve/i.test(mood)) return `${base}, rising brass`;
  if (/hope/i.test(mood)) return `${base}, gentle resolve`;
  return base;
}

export function dialogueTotal(plan: AudioPlan): number {
  return round(plan.dialogueTiming.reduce((sum, timing) => sum + (timing.endSeconds - timing.startSeconds), 0), 2);
}

/** Find dialogue that runs past its shot or overlaps the next line. */
export function timingIssues(
  plan: AudioPlan,
  scenes: Scene[],
): Array<{ code: string; message: string; lineId: string }> {
  const issues: Array<{ code: string; message: string; lineId: string }> = [];
  for (const scene of scenes) {
    let shotStart = 0;
    for (const shot of scene.shots) {
      const shotEnd = shotStart + shot.durationSeconds;
      const lines = plan.dialogueTiming.filter((timing) => timing.shotId === shot.id);
      for (let index = 0; index < lines.length; index += 1) {
        const timing = lines[index]!;
        if (timing.endSeconds > shotEnd + 0.01) {
          issues.push({
            code: 'DIALOGUE_OVERFLOW',
            message: `Line ${timing.lineId} ends after shot ${shot.id}.`,
            lineId: timing.lineId,
          });
        }
        const next = lines[index + 1];
        if (next && next.startSeconds < timing.endSeconds) {
          issues.push({
            code: 'DIALOGUE_OVERLAP',
            message: `Line ${timing.lineId} overlaps line ${next.lineId}.`,
            lineId: timing.lineId,
          });
        }
      }
      shotStart = shotEnd;
    }
  }
  return issues;
}
