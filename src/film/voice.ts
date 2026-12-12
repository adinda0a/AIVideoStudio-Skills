/**
 * Voice and audio adapters.
 *
 * These functions call a real adapter through the universal bridge. Without a
 * configured provider they return a failed execution with a clear code; they
 * never invent an audio URL. Lip sync is computed locally from the text.
 */

import type { AdapterManager } from '../bridge/manager.js';
import type { BridgeExecution } from '../bridge/types.js';
import type { Character, DialogueLine } from './types.js';
import { estimateSpeechSeconds, textToVisemes } from './animation.js';

export interface VoiceRequest {
  line: DialogueLine;
  character: Character;
  language?: string;
  voiceId?: string;
  adapterId?: string;
}

/** Generate one spoken line with a TTS or voice-generation adapter. */
export async function generateVoiceLine(
  manager: AdapterManager,
  request: VoiceRequest,
): Promise<BridgeExecution> {
  return manager.execute(
    {
      kind: 'voice-generation',
      text: request.line.text,
      language: request.language ?? 'id',
      voice: {
        voiceId: request.voiceId ?? request.character.voice.voiceId,
        gender: request.character.voice.gender,
        age: request.character.voice.age,
        emotion: request.line.emotion,
        speed: request.line.pace === 'fast' ? 1.1 : request.line.pace === 'slow' ? 0.9 : 1,
      },
      extras: { characterName: request.character.name, lineId: request.line.id },
    },
    request.adapterId ? { adapterId: request.adapterId } : {},
  );
}

/** Transcribe a media file with a speech-to-text adapter. */
export async function transcribeMedia(
  manager: AdapterManager,
  mediaUri: string,
  options: { language?: string; adapterId?: string } = {},
): Promise<BridgeExecution> {
  return manager.execute(
    {
      kind: 'speech-to-text',
      audioUri: mediaUri,
      ...(options.language ? { language: options.language } : {}),
    },
    options.adapterId ? { adapterId: options.adapterId } : {},
  );
}

/** Provider-free lip sync track for a line, used when no lip-sync adapter exists. */
export function localLipSync(line: DialogueLine, startSeconds: number): {
  lineId: string;
  characterId: string;
  startsAt: number;
  endsAt: number;
  visemes: Array<{ atSeconds: number; viseme: string; durationSeconds: number }>;
} {
  return {
    lineId: line.id,
    characterId: line.characterId,
    startsAt: startSeconds,
    endsAt: startSeconds + estimateSpeechSeconds(line.text, line.pace),
    visemes: textToVisemes(line.text, startSeconds, line.pace),
  };
}

export interface VoiceCastingInput {
  characters: Character[];
  language?: string;
}

/** Deterministic voice casting proposal for review before any request. */
export function proposeVoiceCasting(input: VoiceCastingInput): Array<{
  characterId: string;
  name: string;
  voiceId: string;
  gender: string;
  age: string;
  reason: string;
}> {
  return input.characters.map((character) => ({
    characterId: character.id,
    name: character.name,
    voiceId: character.voice.voiceId,
    gender: character.voice.gender,
    age: character.voice.age,
    reason: `${character.role} with ${character.personality.slice(0, 2).join(' and ')} traits; ${character.voice.emotionRange.join(', ')}.`,
  }));
}
