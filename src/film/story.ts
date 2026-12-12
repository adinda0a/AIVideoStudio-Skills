/**
 * Story generator.
 *
 * This is a deterministic story engine, not an LLM. It reads the user's idea,
 * finds the genre from keywords, builds a three-act structure and creates the
 * characters. The same idea and seed always give the same result, so the user
 * can revise one part without losing the rest.
 */

import type { Character, FilmGenre, Story, StoryBeat, StoryStructure } from './types.js';
import { STYLE_IDS } from './styles.js';
import { createCharacter } from './characters.js';
import { createRng, hashSeed, pick, round, type Rng } from './random.js';

export interface StoryOptions {
  idea: string;
  genre?: FilmGenre;
  styleId?: FilmGenre;
  title?: string;
  characterNames?: string[];
  seed?: number | string;
  durationMinutes?: number;
  structure?: StoryStructure;
}

export interface StoryResult {
  story: Story;
  characters: Character[];
}

const GENRE_KEYWORDS: Array<{ genre: FilmGenre; pattern: RegExp }> = [
  { genre: 'tokusatsu', pattern: /\b(tokusatsu|kaiju|monster raksasa|giant monster|suit hero|armor hero|pahlawan berbaju)\b/i },
  { genre: 'cinematic-anime', pattern: /\b(cinematic anime|anime sinematik|anime film)\b/i },
  { genre: 'anime', pattern: /\b(anime|manga|animasi jepang)\b/i },
  { genre: 'superhero', pattern: /\b(superhero|super hero|pahlawan super|hero|kekuatan super|superpower)\b/i },
  { genre: 'sci-fi', pattern: /\b(sci-?fi|fiksi ilmiah|robot|angkasa|space|masa depan|future|alien)\b/i },
  { genre: 'fantasy', pattern: /\b(fantasi|fantasy|naga|dragon|sihir|magic|kerajaan|kingdom|elf)\b/i },
  { genre: 'horror', pattern: /\b(horror|horor|hantu|ghost|teror|scary|haunted)\b/i },
  { genre: 'action', pattern: /\b(action|aksi|kejar|chase|perang|battle|pertarungan|fight)\b/i },
  { genre: 'adventure', pattern: /\b(petualangan|adventure|harta|treasure|peta|map|jelajah|explore)\b/i },
  { genre: 'animation-3d', pattern: /\b(3d animation|animasi 3d)\b/i },
  { genre: 'animation-2d', pattern: /\b(2d animation|animasi 2d|kartun)\b/i },
  { genre: 'drama', pattern: /\b(drama|keluarga|family|sedih|cinta|loss|kehilangan)\b/i },
];

const LOCATIONS: Record<FilmGenre, string[]> = {
  anime: ['a hillside school at dusk', 'a quiet train platform', 'a rooftop above the city'],
  'cinematic-anime': ['a rain-soaked city street', 'a ruined shrine', 'a rooftop above the clouds'],
  tokusatsu: ['a miniature city set', 'a quarry at sunset', 'a dam under storm light'],
  superhero: ['a downtown intersection', 'a rooftop above the skyline', 'a collapsed transit station'],
  fantasy: ['a stone bridge in the mist', 'an ancient forest clearing', 'a ruined tower'],
  'sci-fi': ['a corridor on a orbital station', 'a control room with holographic maps', 'an airlock'],
  adventure: ['a river camp', 'a cliff path above the sea', 'a cave entrance'],
  horror: ['a narrow hallway', 'a bedroom with one lamp', 'a basement'],
  action: ['a parking structure', 'a cargo yard', 'a narrow street'],
  drama: ['a small kitchen', 'a bus stop in the rain', 'an empty apartment'],
  'animation-2d': ['a painted town square', 'a forest path', 'a hilltop'],
  'animation-3d': ['a bright workshop', 'a floating island', 'a city plaza'],
  'realistic-cinematic': ['a train station', 'a small apartment', 'a coastal road'],
};

const TIMES = ['dawn', 'morning', 'afternoon', 'golden hour', 'dusk', 'night'];

const PROTAGONIST_NAMES = ['Arun', 'Laras', 'Damar', 'Sena', 'Kirana', 'Bima', 'Nadia', 'Raka'];
const ANTAGONIST_NAMES = ['Vera', 'Harun', 'Silas', 'Mira', 'Goran', 'Tirta'];
const SUPPORT_NAMES = ['Adi', 'Nara', 'Sari', 'Joko', 'Maya', 'Fikri'];

const THEMES = [
  'the cost of loyalty',
  'what we owe the people we love',
  'the difference between control and care',
  'why we keep going after a loss',
  'the price of being seen',
];

const TONES = [
  'grounded and tense',
  'warm with sharp edges',
  'mythic and intimate',
  'quiet then explosive',
  'restless and hopeful',
];

export function inferGenre(idea: string, fallback: FilmGenre = 'drama'): FilmGenre {
  for (const entry of GENRE_KEYWORDS) {
    if (entry.pattern.test(idea)) return entry.genre;
  }
  return fallback;
}

export function generateStory(options: StoryOptions): StoryResult {
  const idea = options.idea.trim();
  if (idea.length < 3) throw new Error('The film idea is too short. Describe it in a few words.');
  const genre = options.genre ?? inferGenre(idea);
  const styleId = options.styleId ?? genre;
  const structure = options.structure ?? 'three-act';
  if (!STYLE_IDS.includes(styleId)) throw new Error(`Unknown style "${styleId}".`);
  const rng = createRng(options.seed ?? hashSeed(idea));
  const names = options.characterNames ?? [];
  const protagonistName = names[0] ?? pick(rng, PROTAGONIST_NAMES);
  const antagonistName = names[1] ?? pick(rng, ANTAGONIST_NAMES);
  const supportName = names[2] ?? pick(rng, SUPPORT_NAMES);

  const characters: Character[] = [
    createCharacter({
      id: 'char-protagonist',
      name: protagonistName,
      role: 'protagonist',
      genre,
      motivation: motivationFromIdea(idea),
      rng,
    }),
    createCharacter({
      id: 'char-antagonist',
      name: antagonistName,
      role: 'antagonist',
      genre,
      personality: ['controlled', 'certain', 'impatient'],
      rng,
    }),
    createCharacter({
      id: 'char-support',
      name: supportName,
      role: 'supporting',
      genre,
      rng,
    }),
  ];

  const theme = pick(rng, THEMES);
  const tone = pick(rng, TONES);
  const beats = buildBeats(idea, protagonistName, antagonistName, supportName, genre, rng);
  const title = options.title?.trim() || titleFromIdea(idea, genre, rng);
  const goal = goalFromIdea(idea);
  const story: Story = {
    title,
    logline: `${protagonistName} must ${goal} before ${stakesFor(genre, rng)}, but ${antagonistName} ${obstacleFor(genre, rng)}.`,
    premise: idea,
    theme,
    tone,
    genre,
    styleId,
    structure,
    beats,
    summary: [beats[0]?.summary, beats[4]?.summary, beats[7]?.summary].filter(Boolean).join(' '),
  };
  return { story, characters };
}

function motivationFromIdea(idea: string): string {
  const match = idea.match(/\b(?:tentang|about|untuk|to)\s+(.{4,60})/i);
  const topic = match?.[1]?.replace(/[.!?]+$/, '').trim();
  return topic ? `${topic}` : 'finish what they started';
}

function goalFromIdea(idea: string): string {
  if (/\b(save|menyelamatkan|protect|melindungi)\b/i.test(idea)) return 'save the people still inside';
  if (/\b(find|menemukan|search|mencari)\b/i.test(idea)) return 'find what was lost';
  if (/\b(escape|kabur|keluar)\b/i.test(idea)) return 'get everyone out alive';
  if (/\b(stop|hentikan|defeat|kalahkan)\b/i.test(idea)) return 'stop the threat before dawn';
  return 'finish the job and get home';
}

function stakesFor(genre: FilmGenre, rng: Rng): string {
  const stakes: Record<FilmGenre, string[]> = {
    anime: ['the last summer ends', 'the promise is broken'],
    'cinematic-anime': ['the city falls silent', 'the last light goes out'],
    tokusatsu: ['the city is flattened', 'the evacuation fails'],
    superhero: ['the district is lost', 'the people lose hope'],
    fantasy: ['the old world ends', 'the forest dies'],
    'sci-fi': ['the station loses air', 'the signal is lost forever'],
    adventure: ['the expedition is trapped', 'the map is destroyed'],
    horror: ['the house lets it out', 'the last light fails'],
    action: ['the convoy is lost', 'the window closes'],
    drama: ['the family splits', 'the truth stays buried'],
    'animation-2d': ['the town loses its color', 'the festival is cancelled'],
    'animation-3d': ['the workshop closes', 'the island drifts away'],
    'realistic-cinematic': ['the chance is gone', 'the road closes'],
  };
  const list = stakes[genre] ?? ['time runs out'];
  return pick(rng, list);
}

function obstacleFor(genre: FilmGenre, rng: Rng): string {
  const options: Record<FilmGenre, string[]> = {
    anime: ['keeps a promise that was never theirs', 'refuses to say the truth'],
    'cinematic-anime': ['controls the city from the shadows', 'wants the same thing for a darker reason'],
    tokusatsu: ['unleashes a monster to force the hero out', 'built the armor from the same source'],
    superhero: ['turns the city against its hero', 'has the same power and no limit'],
    fantasy: ['breaks the old pact', 'guards the only road'],
    'sci-fi': ['controls the station systems', 'hid the real mission'],
    adventure: ['took the only guide', 'closed the pass'],
    horror: ['is already inside the house', 'knows what the family hides'],
    action: ['holds the exit', 'has more people'],
    drama: ['needs the same thing', 'will not say what happened'],
    'animation-2d': ['wants the town to stay gray', 'steals the colors'],
    'animation-3d': ['wants the island for themself', 'closed the workshop'],
    'realistic-cinematic': ['will not wait', 'made the same choice years ago'],
  };
  return pick(rng, options[genre] ?? ['stands in the way']);
}

function buildBeats(
  idea: string,
  protagonist: string,
  antagonist: string,
  support: string,
  genre: FilmGenre,
  rng: Rng,
): StoryBeat[] {
  const place = pick(rng, LOCATIONS[genre] ?? LOCATIONS.drama);
  const place2 = pick(rng, LOCATIONS[genre] ?? LOCATIONS.drama);
  return [
    {
      id: 'beat-1',
      act: 1,
      name: 'Opening image',
      summary: `${place} is shown in one quiet image. ${protagonist} is already carrying the problem of "${shortIdea(idea)}".`,
      emotion: 'unease',
      turningPoint: false,
    },
    {
      id: 'beat-2',
      act: 1,
      name: 'Inciting incident',
      summary: `${antagonist} forces the issue, and ${protagonist} can no longer wait.`,
      emotion: 'alarm',
      turningPoint: true,
    },
    {
      id: 'beat-3',
      act: 1,
      name: 'Refusal',
      summary: `${protagonist} hesitates, because the safe choice is still open. ${support} pushes back.`,
      emotion: 'doubt',
      turningPoint: false,
    },
    {
      id: 'beat-4',
      act: 2,
      name: 'First test',
      summary: `${protagonist} commits at ${place2} and wins a small, costly victory.`,
      emotion: 'resolve',
      turningPoint: false,
    },
    {
      id: 'beat-5',
      act: 2,
      name: 'Midpoint reversal',
      summary: `The plan works too well: ${antagonist} turns ${support} against ${protagonist}.`,
      emotion: 'shock',
      turningPoint: true,
    },
    {
      id: 'beat-6',
      act: 2,
      name: 'All is lost',
      summary: `${protagonist} loses the one thing that made the fight worth it.`,
      emotion: 'grief',
      turningPoint: false,
    },
    {
      id: 'beat-7',
      act: 3,
      name: 'Final confrontation',
      summary: `${protagonist} faces ${antagonist} with nothing left to protect but the choice itself.`,
      emotion: 'fear and resolve',
      turningPoint: true,
    },
    {
      id: 'beat-8',
      act: 3,
      name: 'Resolution',
      summary: `The dust settles at ${place}. ${protagonist} keeps the cost and chooses what comes next.`,
      emotion: 'quiet hope',
      turningPoint: false,
    },
  ];
}

function shortIdea(idea: string): string {
  const clean = idea.replace(/\s+/g, ' ').trim();
  return clean.length <= 90 ? clean : `${clean.slice(0, 87)}...`;
}

function titleFromIdea(idea: string, genre: FilmGenre, rng: Rng): string {
  const words = idea
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter((word) => word.length > 3 && !STOP_WORDS.has(word.toLowerCase()));
  const noun = pick(rng, TITLE_NOUNS[genre] ?? ['Signal']);
  if (words.length === 0) return `The ${noun}`;
  const first = words[0]!;
  return `${first.charAt(0).toUpperCase()}${first.slice(1)} ${noun}`;
}

const STOP_WORDS = new Set([
  'tentang',
  'seorang',
  'sebuah',
  'yang',
  'dengan',
  'untuk',
  'dalam',
  'story',
  'film',
  'about',
  'with',
  'that',
  'this',
]);

const TITLE_NOUNS: Partial<Record<FilmGenre, string[]>> = {
  anime: ['Summer', 'Promise', 'Station'],
  'cinematic-anime': ['Requiem', 'Skyline', 'Ember'],
  tokusatsu: ['Guardian', 'Storm', 'Impact'],
  superhero: ['Signal', 'Shield', 'Rise'],
  fantasy: ['Covenant', 'Ash', 'Crown'],
  'sci-fi': ['Vector', 'Orbit', 'Signal'],
  adventure: ['Passage', 'River', 'Ridge'],
  horror: ['Hollow', 'Lamp', 'Door'],
  action: ['Run', 'Break', 'Fuse'],
  drama: ['Kitchen', 'Winter', 'Return'],
  'animation-2d': ['Colors', 'Hill', 'Paper'],
  'animation-3d': ['Workshop', 'Island', 'Gear'],
  'realistic-cinematic': ['Road', 'Station', 'Tide'],
};

/** Reasonable scene count for a target length. */
export function scenesForDuration(durationMinutes: number): number {
  return Math.max(4, Math.min(12, Math.round(durationMinutes * 2)));
}

export function estimatedRuntime(scenes: Array<{ durationSeconds: number }>): number {
  return round(scenes.reduce((sum, scene) => sum + scene.durationSeconds, 0) / 60, 1);
}
