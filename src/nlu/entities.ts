/**
 * Entity extraction from normalised command text.
 *
 * Pulls out amounts, seconds, percentages, positions, style words and
 * politeness or caution markers ("jangan terlalu terang").
 */

export type AmountScale = 'small' | 'medium' | 'large';

export interface Entities {
  numbers: number[];
  seconds?: number;
  percent?: number;
  scale?: AmountScale;
  position?: 'top' | 'bottom' | 'left' | 'right' | 'center';
  edge?: 'start' | 'end';
  axis?: 'horizontal' | 'vertical';
  preset?: string;
  platform?: 'tiktok' | 'reels' | 'shorts' | 'square';
  effectType?: string;
  language?: string;
  subject?: string;
  direction?: 'increase' | 'decrease';
  gentle: boolean;
  smoother: boolean;
  explicitTime?: number;
  path?: string;
}

const NUMBER_WORDS: Record<string, number> = {
  nol: 0,
  satu: 1,
  dua: 2,
  tiga: 3,
  empat: 4,
  lima: 5,
  enam: 6,
  tujuh: 7,
  delapan: 8,
  sembilan: 9,
  sepuluh: 10,
  sebelas: 11,
  'dua belas': 12,
  setengah: 0.5,
  seperempat: 0.25,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  half: 0.5,
};

const SCALE_WORDS: Record<AmountScale, string[]> = {
  small: ['sedikit', 'dikit', 'aja', 'slight', 'slightly', 'a bit', 'little', 'tipis', 'kecil', 'minor'],
  medium: ['sedang', 'medium', 'cukup', 'moderate'],
  large: ['banyak', 'besar', 'banget', 'strong', 'kuat', 'much', 'banyak'],
};

const EFFECT_NAMES: Record<string, string> = {
  vignette: 'vignette',
  grain: 'film-grain',
  'film grain': 'film-grain',
  glitch: 'glitch',
  vhs: 'vhs',
  retro: 'vhs',
  glow: 'glow',
  'light leak': 'light-leak',
  leak: 'light-leak',
  shake: 'shake',
  getar: 'shake',
  letterbox: 'letterbox',
  'chromatic aberration': 'chromatic-aberration',
};

const PRESETS: Record<string, string> = {
  vintage: 'vintage',
  retro: 'vintage',
  'teal orange': 'teal-orange',
  'teal-orange': 'teal-orange',
  warm: 'warm',
  hangat: 'warm',
  cool: 'cool',
  dingin: 'cool',
  'hitam putih': 'bw',
  'black and white': 'bw',
  bw: 'bw',
  grayscale: 'bw',
};

const LANGUAGES: Record<string, string> = {
  inggris: 'en',
  english: 'en',
  indonesia: 'id',
  indonesian: 'id',
  jepang: 'ja',
  japanese: 'ja',
  korea: 'ko',
  korean: 'ko',
  arab: 'ar',
  arabic: 'ar',
  spanyol: 'es',
  spanish: 'es',
  mandarin: 'zh',
  china: 'zh',
};

export function extractEntities(text: string): Entities {
  const entities: Entities = { numbers: [], gentle: false, smoother: false };

  const numbers: number[] = [];
  for (const match of text.matchAll(/(\d+(?:\.\d+)?)\s*(detik|second|seconds|sec|s|menit|minute|minutes|m|x|kali|%|persen)?/g)) {
    const raw = Number(match[1]);
    if (!Number.isFinite(raw)) continue;
    if (match[0].includes(':') || match[0].includes('-')) continue;
    numbers.push(raw);
    const unit = match[2];
    if (unit === '%' || unit === 'persen') entities.percent = raw;
    if (unit === 'menit' || unit === 'minute' || unit === 'minutes') {
      entities.seconds = raw * 60;
    } else if (unit === 'detik' || unit === 'second' || unit === 'seconds' || unit === 'sec' || unit === 's') {
      entities.seconds = raw;
    }
    if (unit === 'x' || unit === 'kali') entities.numbers.push(raw);
  }
  for (const [word, value] of Object.entries(NUMBER_WORDS)) {
    if (new RegExp(`(^|\\s)${word}(\\s|$)`).test(text)) numbers.push(value);
  }
  entities.numbers = numbers;

  for (const [scale, words] of Object.entries(SCALE_WORDS) as Array<[AmountScale, string[]]>) {
    if (words.some((word) => text.includes(word))) entities.scale = scale;
  }

  if (/\b(jangan|not|tidak)\b/.test(text) && /(terlalu|too|kebanyakan|berlebihan|over)/.test(text)) {
    entities.gentle = true;
  }
  if (/(lebih halus|halus|smoother|smooth)/.test(text)) entities.smoother = true;

  if (/(turunkan|turunin|kurangi|kecilkan|decrease|lower|reduce|kurang)/.test(text)) entities.direction = 'decrease';
  else if (/(naikkan|naikin|tambah|increase|boost|raise|lebih|up)/.test(text)) entities.direction = 'increase';

  if (/(awal|depan|beginning|start|muka)/.test(text)) entities.edge = 'start';
  if (/(akhir|belakang|end|tail|ujung)/.test(text)) entities.edge = 'end';

  if (/(atas|top)/.test(text)) entities.position = 'top';
  else if (/(bawah|bottom)/.test(text)) entities.position = 'bottom';
  else if (/(kiri|left)/.test(text)) entities.position = 'left';
  else if (/(kanan|right)/.test(text)) entities.position = 'right';
  else if (/(tengah|center|centre|middle)/.test(text)) entities.position = 'center';

  if (/(vertikal|vertical|potrait|portrait)/.test(text)) entities.axis = 'vertical';
  if (/(horizontal)/.test(text)) entities.axis = 'horizontal';

  if (text.includes('tiktok')) entities.platform = 'tiktok';
  else if (/(reels|instagram)/.test(text)) entities.platform = 'reels';
  else if (/(shorts|youtube)/.test(text)) entities.platform = 'shorts';
  else if (/(kotak|square|1 1|1:1)/.test(text)) entities.platform = 'square';

  for (const [name, type] of Object.entries(EFFECT_NAMES)) {
    if (text.includes(name)) {
      entities.effectType = type;
      break;
    }
  }
  for (const [name, preset] of Object.entries(PRESETS)) {
    if (text.includes(name)) {
      entities.preset = preset;
      break;
    }
  }
  for (const [name, code] of Object.entries(LANGUAGES)) {
    if (text.includes(name)) {
      entities.language = code;
      break;
    }
  }

  const timeMatch = /(?:di|at|pada|detik|second|seconds)\s+(\d+(?:\.\d+)?)/.exec(text);
  if (timeMatch) entities.explicitTime = Number(timeMatch[1]);
  const pathMatch = /(\/[^\s]+|file:\/\/[^\s]+|content:\/\/[^\s]+)/.exec(text);
  if (pathMatch) entities.path = pathMatch[1];

  const subjectMatch = /(?:subjek|subject|objek|object|orang)\s+([\p{L}\s]{3,30})/u.exec(text);
  if (subjectMatch) entities.subject = subjectMatch[1]!.trim();

  return entities;
}

/** Seconds for a scale word, with the explicit number taking priority. */
export function secondsFrom(entities: Entities, fallbackSmall = 0.5, fallbackMedium = 1, fallbackLarge = 2): number {
  if (entities.seconds !== undefined) return entities.seconds;
  if (entities.scale === 'small') return fallbackSmall;
  if (entities.scale === 'large') return fallbackLarge;
  return fallbackMedium;
}
