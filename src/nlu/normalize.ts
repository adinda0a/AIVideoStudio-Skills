/**
 * Text normalisation for Indonesian, English and mixed commands.
 *
 * Handles lowercase, punctuation, informal abbreviations and common typos.
 * Unknown words are matched to the closest known word with edit distance, so
 * "brigthness", "transtion" and "subs" still work.
 */

export interface NormalizedText {
  original: string;
  text: string;
  tokens: string[];
}

const ABBREVIATIONS: Record<string, string> = {
  vdo: 'video',
  vidio: 'video',
  'vidio-nya': 'video',
  subs: 'subtitle',
  sub: 'subtitle',
  capt: 'subtitle',
  bgt: 'banget',
  bngt: 'banget',
  dikit: 'sedikit',
  dkit: 'sedikit',
  aja: 'saja',
  ajah: 'saja',
  gak: 'tidak',
  ga: 'tidak',
  nggak: 'tidak',
  ngga: 'tidak',
  gk: 'tidak',
  udah: 'sudah',
  udh: 'sudah',
  dgn: 'dengan',
  yg: 'yang',
  tdk: 'tidak',
  bikin: 'buat',
  bkin: 'buat',
  tambahin: 'tambahkan',
  tambah: 'tambahkan',
  naikin: 'naikkan',
  naik: 'naikkan',
  turunin: 'turunkan',
  kecilin: 'kecilkan',
  gedein: 'besarkan',
  besarin: 'besarkan',
  cepetin: 'percepat',
  lambatin: 'perlambat',
  potongin: 'potong',
  ngasih: 'kasih',
  ksh: 'kasih',
  transisi: 'transisi',
  'slow-mo': 'slowmo',
  'slow-motion': 'slowmo',
  'slow motion': 'slowmo',
  'tik-tok': 'tiktok',
  'tik tok': 'tiktok',
  simpen: 'simpan',
  batalkan: 'batalkan',
  batalin: 'batalkan',
  ulangin: 'ulangi',
  '9:16': 'vertikal',
  '16:9': 'horizontal',
};

const SPELLINGS: Record<string, string> = {
  brigthness: 'brightness',
  brightnes: 'brightness',
  britness: 'brightness',
  bright: 'brightness',
  contrastt: 'contrast',
  kontras: 'contrast',
  contras: 'contrast',
  saturasi: 'saturation',
  saturat: 'saturation',
  transtion: 'transition',
  transision: 'transition',
  transistion: 'transition',
  transitions: 'transition',
  sutitle: 'subtitle',
  subtittle: 'subtitle',
  subtitles: 'subtitle',
  sinematic: 'cinematic',
  sinematik: 'cinematic',
  cinematics: 'cinematic',
  slowmotion: 'slowmo',
  slowmo: 'slowmo',
  slomo: 'slowmo',
  vo: 'voiceover',
  'voice-over': 'voiceover',
  'voice over': 'voiceover',
  revers: 'reverse',
  rotatee: 'rotate',
  rotasi: 'rotate',
  keyframes: 'keyframe',
  effect: 'efek',
  effects: 'efek',
  blurr: 'blur',
  sharpenning: 'sharpen',
  volume: 'volume',
};

export function normalize(input: string): NormalizedText {
  const original = input;
  let text = input
    .normalize('NFKD')
    .toLowerCase()
    .replace(/(\d),(\d)/g, '$1.$2')
    .replace(/[^\p{L}\p{N}\s.:%-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  for (const [from, to] of Object.entries(ABBREVIATIONS)) {
    text = replacePhrase(text, from, to);
  }
  for (const [from, to] of Object.entries(SPELLINGS)) {
    text = replacePhrase(text, from, to);
  }
  // Drop percentages join: "50 %" -> "50%"
  text = text.replace(/(\d)\s+%/g, '$1%').replace(/\s+/g, ' ').trim();

  return { original, text, tokens: text.split(' ').filter((token) => token.length > 0) };
}

function replacePhrase(text: string, from: string, to: string): string {
  const escaped = from.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const pattern = new RegExp(`(^|[^\\p{L}\\p{N}])${escaped}(?=$|[^\\p{L}\\p{N}])`, 'gu');
  return text.replace(pattern, (_match, prefix: string) => `${prefix}${to}`);
}

export function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (a.length === 0) return b.length;
  if (b.length === 0) return a.length;
  let previous = Array.from({ length: b.length + 1 }, (_value, index) => index);
  for (let i = 1; i <= a.length; i += 1) {
    const current = [i];
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      current[j] = Math.min(current[j - 1]! + 1, previous[j]! + 1, previous[j - 1]! + cost);
    }
    previous = current;
  }
  return previous[b.length]!;
}

/**
 * Replace a token with the closest vocabulary word.
 * Short words need distance 1, longer words allow 2.
 */
export function fuzzyFix(token: string, vocabulary: Set<string>, maxDistance = 2): string {
  if (vocabulary.has(token) || token.length < 4) return token;
  const limit = token.length <= 5 ? 1 : maxDistance;
  let best: { word: string; distance: number } | undefined;
  for (const word of vocabulary) {
    if (Math.abs(word.length - token.length) > limit) continue;
    const distance = levenshtein(token, word);
    if (distance <= limit && (!best || distance < best.distance)) {
      best = { word, distance };
      if (distance === 1) break;
    }
  }
  return best ? best.word : token;
}
