/**
 * Screenwriter.
 *
 * Turns story beats into scenes, action lines and dialogue. Dialogue follows
 * the character: personality, situation and emotion change the wording.
 * Revision keeps the line id and updates the text and emotion in place.
 */

import type { Character, DialogueLine, FilmGenre, Scene, Script, ScriptScene, Story } from './types.js';
import { createRng, hashSeed, pick, type Rng } from './random.js';
import { STYLE_PRESETS, stylePreset } from './styles.js';

export interface ScriptOptions {
  story: Story;
  characters: Character[];
  seed?: number | string;
  /** Target runtime in minutes; scenes are sized to fit. */
  durationMinutes?: number;
}

const LOCATIONS: Record<FilmGenre, string[]> = {
  anime: ['INT. SCHOOL HALLWAY - DUSK', 'EXT. TRAIN PLATFORM - NIGHT', 'EXT. ROOFTOP - DAWN'],
  'cinematic-anime': ['EXT. CITY STREET - NIGHT', 'INT. RUINED SHRINE - DAWN', 'EXT. ROOFTOP - STORM'],
  tokusatsu: ['EXT. MINIATURE CITY - DAY', 'EXT. QUARRY - SUNSET', 'EXT. DAM - STORM'],
  superhero: ['EXT. DOWNTOWN - DAY', 'INT. TRANSIT STATION - NIGHT', 'EXT. ROOFTOP - DAWN'],
  fantasy: ['EXT. STONE BRIDGE - MIST', 'INT. RUINED TOWER - NIGHT', 'EXT. FOREST CLEARING - DAWN'],
  'sci-fi': ['INT. STATION CORRIDOR - NIGHT', 'INT. CONTROL ROOM - DAY', 'INT. AIRLOCK - NIGHT'],
  adventure: ['EXT. RIVER CAMP - DAWN', 'EXT. CLIFF PATH - DAY', 'INT. CAVE - NIGHT'],
  horror: ['INT. HALLWAY - NIGHT', 'INT. BEDROOM - NIGHT', 'INT. BASEMENT - NIGHT'],
  action: ['INT. PARKING STRUCTURE - NIGHT', 'EXT. CARGO YARD - DAY', 'EXT. NARROW STREET - DUSK'],
  drama: ['INT. KITCHEN - MORNING', 'EXT. BUS STOP - EVENING', 'INT. APARTMENT - NIGHT'],
  'animation-2d': ['EXT. TOWN SQUARE - DAY', 'EXT. FOREST PATH - DAY', 'EXT. HILLTOP - SUNSET'],
  'animation-3d': ['INT. WORKSHOP - DAY', 'EXT. FLOATING ISLAND - DAY', 'EXT. CITY PLAZA - NIGHT'],
  'realistic-cinematic': ['INT. TRAIN STATION - DAWN', 'INT. APARTMENT - NIGHT', 'EXT. COASTAL ROAD - DAY'],
};

const ACTIONS: Record<FilmGenre, string[]> = {
  anime: ['Wind moves through the empty corridor.', 'A train passes without stopping.', 'Someone waits one beat too long.'],
  'cinematic-anime': ['Rain hits the pavement in sheets.', 'A shadow crosses the lit window.', 'The camera holds on the empty street.'],
  tokusatsu: ['Dust rolls across a miniature street.', 'A siren cuts through the wind.', 'The ground shakes once.'],
  superhero: ['Traffic stops as the skyline flickers.', 'Glass falls in slow motion.', 'A crowd looks up at the same time.'],
  fantasy: ['Mist covers the bridge.', 'The old stones hum.', 'A bird crosses the clearing.'],
  'sci-fi': ['A status light turns amber.', 'Air cycles through the corridor.', 'A holographic map redraws itself.'],
  adventure: ['The river runs fast below the path.', 'Rope creaks under weight.', 'The map tears at the fold.'],
  horror: ['A lamp flickers once.', 'The floorboards settle.', 'Something moves behind the door.'],
  action: ['Engines idle in the dark.', 'Boots hit concrete.', 'A door buckles inward.'],
  drama: ['Water boils. Neither of them speaks.', 'A bus passes outside the window.', 'A chair scrapes the floor.'],
  'animation-2d': ['The town square is painted in flat color.', 'Leaves move in a simple loop.', 'A paper sign flaps.'],
  'animation-3d': ['Soft light fills the workshop.', 'A gear turns on its own.', 'Dust floats in a sunbeam.'],
  'realistic-cinematic': ['A train arrives with a long brake.', 'The apartment is too quiet.', 'The sea is flat and bright.'],
};

const EMOTION_BY_BEAT: Record<string, string> = {
  'Opening image': 'unease',
  'Inciting incident': 'alarm',
  Refusal: 'doubt',
  'First test': 'resolve',
  'Midpoint reversal': 'shock',
  'All is lost': 'grief',
  'Final confrontation': 'fear',
  Resolution: 'quiet hope',
};

const DIALOGUE: Array<{ emotion: RegExp; trait: RegExp; lines: string[] }> = [
  {
    emotion: /doubt/,
    trait: /guarded|pragmatic/,
    lines: ['I need more time.', 'Not yet. I am not ready.', 'Tell me why it has to be me.'],
  },
  {
    emotion: /doubt/,
    trait: /idealistic|curious/,
    lines: ['There has to be another way.', 'If we stop now, it was for nothing.', 'I want to believe you.'],
  },
  {
    emotion: /alarm|shock/,
    trait: /.*/,
    lines: ['Say that again.', 'How long do we have?', 'You knew about this?'],
  },
  {
    emotion: /resolve/,
    trait: /stubborn|loyal/,
    lines: ['Then we finish it.', 'I am going in. You can follow.', 'No more waiting.'],
  },
  {
    emotion: /grief/,
    trait: /warm|playful/,
    lines: ['I should have been there.', 'I keep hearing their voice.', 'Do not ask me to be fine.'],
  },
  {
    emotion: /fear/,
    trait: /.*/,
    lines: ['If I do this, I do not come back.', 'Stay behind me.', 'I am afraid. That changes nothing.'],
  },
  {
    emotion: /quiet hope|hope/,
    trait: /.*/,
    lines: ['We can start again from here.', 'It is enough. For now.', 'Let the rest wait until morning.'],
  },
  {
    emotion: /.*/,
    trait: /.*/,
    lines: ['Tell me what you need.', 'We are out of time.', 'Look at me.'],
  },
];

export function writeScript(options: ScriptOptions): Script {
  const { story, characters } = options;
  const rng = createRng(options.seed ?? hashSeed(story.title));
  const minutes = options.durationMinutes ?? 2;
  const sceneLength = Math.max(12, Math.round((minutes * 60) / story.beats.length));
  const locations = LOCATIONS[story.genre] ?? LOCATIONS.drama;
  const actions = ACTIONS[story.genre] ?? ACTIONS.drama;
  const protagonist = characters.find((character) => character.role === 'protagonist') ?? characters[0];
  const antagonist = characters.find((character) => character.role === 'antagonist');
  const support = characters.find((character) => character.role === 'supporting');

  const scenes: ScriptScene[] = story.beats.map((beat, index) => {
    const location = locations[index % locations.length] ?? locations[0]!;
    const present = [protagonist, ...(index >= 3 && support ? [support] : []), ...(index >= 5 && antagonist ? [antagonist] : [])]
      .filter((character): character is Character => character !== undefined);
    const emotion = emotionOf(beat, story.genre);
    const turns = beat.turningPoint ? 2 : 1;
    const dialogue: DialogueLine[] = [];
    for (let lineIndex = 0; lineIndex < turns; lineIndex += 1) {
      const speaker = present[(index + lineIndex) % Math.max(1, present.length)] ?? protagonist;
      if (!speaker) continue;
      dialogue.push(
        makeLine(
          `line-s${index + 1}-${lineIndex + 1}`,
          speaker,
          emotion,
          beat.summary,
          story.genre,
          rng,
        ),
      );
    }
    return {
      id: `scene-${index + 1}`,
      heading: location,
      action: buildAction(actions, beat.summary, rng),
      dialogue,
      transition: index === story.beats.length - 1 ? 'FADE OUT.' : index % 2 === 0 ? 'CUT TO:' : 'DISSOLVE TO:',
      durationSeconds: sceneLength,
    };
  });

  return {
    title: story.title,
    logline: story.logline,
    scenes,
  };
}

function buildAction(pool: string[], summary: string, rng: Rng): string {
  const visual = pick(rng, pool);
  return `${visual} ${capitalize(summary)}`;
}

export function emotionOf(beat: { name: string; emotion: string }, genre: FilmGenre): string {
  const preset = stylePreset(genre);
  const base = EMOTION_BY_BEAT[beat.name] ?? beat.emotion;
  return preset.audio.musicStyle.length > 0 ? base : beat.emotion;
}

export function makeLine(
  id: string,
  character: Character,
  emotion: string,
  context: string,
  genre: FilmGenre,
  rng: Rng,
): DialogueLine {
  const rule = DIALOGUE.find(
    (entry) => entry.emotion.test(emotion) && (entry.trait.test(character.personality.join(' ')) || entry.trait.source === '.*'),
  );
  const fallback = DIALOGUE.find((entry) => entry.trait.source === '.*')!;
  const text = pick(rng, (rule ?? fallback).lines);
  return {
    id,
    characterId: character.id,
    text: sharpen(text, character, emotion),
    emotion,
    subtext: subtextFor(character, emotion, context, genre),
    pace: character.voice.pace,
    ...(character.personality.includes('guarded') ? { parenthetical: 'not looking at them' } : {}),
  };
}

function sharpen(text: string, character: Character, emotion: string): string {
  if (character.personality.includes('impulsive') && /doubt|fear/.test(emotion)) return text.replace(/\.$/, '!');
  if (character.personality.includes('guarded')) return text.replace(/^I need more time\.$/, 'Later.');
  return text;
}

function subtextFor(character: Character, emotion: string, context: string, genre: FilmGenre): string {
  const style = STYLE_PRESETS[genre] ?? STYLE_PRESETS.drama;
  return `Under "${emotion}": ${character.name} wants ${shortContext(context)} but will not ask for help. Style: ${style.lighting.style}.`;
}

function shortContext(text: string): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  return clean.length <= 70 ? clean : `${clean.slice(0, 67)}...`;
}

export interface DialogueRevision {
  lineId: string;
  instruction: string;
}

export interface RevisedLine {
  line: DialogueLine;
  change: string;
}

/**
 * Revise one line. Supported instructions (Indonesian and English):
 * shorter, longer, softer, harder, sadder, funnier, more formal.
 */
export function reviseDialogueLine(line: DialogueLine, instruction: string): RevisedLine {
  const text = line.text;
  const lower = instruction.toLowerCase();
  let revised = text;
  let emotion = line.emotion;
  const notes: string[] = [];

  if (/pendek|singkat|shorter|cut/.test(lower)) {
    revised = shorten(text);
    notes.push('shorter');
  } else if (/panjang|longer|expand|elaborate/.test(lower)) {
    revised = `${text} And I am not going to pretend otherwise.`;
    notes.push('longer');
  }
  if (/lembut|halus|softer|gentle|calm/.test(lower)) {
    revised = revised.replace(/!$/, '.').replace(/^No more waiting\.$/, 'We can still choose.');
    emotion = 'restrained';
    notes.push('softer');
  }
  if (/tegas|keras|harder|firm|stronger|tegas/.test(lower)) {
    revised = /[.!]$/.test(revised) ? revised.replace(/\.$/, '.') : `${revised}.`;
    revised = `No. ${revised.replace(/^No\.\s*/, '')}`;
    emotion = 'firm';
    notes.push('firmer');
  }
  if (/sedih|sad|grief|melancholy/.test(lower)) {
    revised = `${revised} I keep thinking about what we lost.`;
    emotion = 'grief';
    notes.push('sadder');
  }
  if (/lucu|funny|joke|light/.test(lower)) {
    revised = `${revised} At least the plan cannot get worse.`;
    emotion = 'dry humor';
    notes.push('lighter');
  }
  if (/formal|resmi/.test(lower)) {
    revised = revised.replace(/^I am/, 'I am').replace(/^Do not/, 'Please do not');
    notes.push('more formal');
  }
  if (notes.length === 0) {
    revised = `${revised} (${instruction.trim()})`;
    notes.push('note appended: the instruction was not a known revision, so it was added as a note');
  }
  return {
    line: { ...line, text: revised, emotion },
    change: notes.join(', '),
  };
}

function shorten(text: string): string {
  const words = text.split(/\s+/);
  if (words.length <= 4) return text;
  return `${words.slice(0, Math.max(3, Math.ceil(words.length / 2))).join(' ')}.`;
}

export interface ContinuityIssue {
  code: string;
  severity: 'warning' | 'error';
  message: string;
  sceneId?: string;
  lineId?: string;
}

/** Real continuity checks over the script. */
export function checkScriptContinuity(script: Script, characters: Character[]): ContinuityIssue[] {
  const issues: ContinuityIssue[] = [];
  const byId = new Map(characters.map((character) => [character.id, character]));
  const seenLines = new Set<string>();
  let previousLocation = '';
  for (const scene of script.scenes) {
    if (!scene.action.trim()) {
      issues.push({ code: 'EMPTY_ACTION', severity: 'error', message: `${scene.heading} has no action.`, sceneId: scene.id });
    }
    const location = scene.heading.split(' - ')[0] ?? scene.heading;
    if (previousLocation && location !== previousLocation && !/CUT TO|DISSOLVE|FADE/.test(scene.transition)) {
      issues.push({
        code: 'MISSING_TRANSITION',
        severity: 'warning',
        message: `${scene.id} changes location without a transition.`,
        sceneId: scene.id,
      });
    }
    previousLocation = location;
    for (const line of scene.dialogue) {
      if (seenLines.has(line.id)) {
        issues.push({ code: 'DUPLICATE_LINE_ID', severity: 'error', message: `Line ${line.id} appears twice.`, lineId: line.id });
      }
      seenLines.add(line.id);
      const speaker = byId.get(line.characterId);
      if (!speaker) {
        issues.push({
          code: 'UNKNOWN_SPEAKER',
          severity: 'error',
          message: `Line ${line.id} has unknown speaker ${line.characterId}.`,
          sceneId: scene.id,
          lineId: line.id,
        });
      } else if (!scene.action.toLowerCase().includes(speaker.name.toLowerCase())) {
        issues.push({
          code: 'SPEAKER_NOT_IN_SCENE',
          severity: 'warning',
          message: `${speaker.name} speaks in ${scene.id} but is not named in the action line.`,
          sceneId: scene.id,
          lineId: line.id,
        });
      }
      if (line.text.trim().length === 0) {
        issues.push({ code: 'EMPTY_LINE', severity: 'error', message: `Line ${line.id} is empty.`, lineId: line.id });
      }
    }
  }
  return issues;
}

function capitalize(value: string): string {
  const trimmed = value.trim();
  return trimmed.length === 0 ? trimmed : `${trimmed.charAt(0).toUpperCase()}${trimmed.slice(1)}`;
}
