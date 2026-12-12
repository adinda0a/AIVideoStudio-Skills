/**
 * Indonesian and English command lexicon.
 *
 * One rule per user intent. A rule names the skill and builds its parameters
 * from the extracted entities and the conversation context.
 */

import type { Project } from '../timeline/model.js';
import { allClips, projectDuration } from '../timeline/model.js';
import { round } from '../timeline/math.js';
import type { ConversationContext } from './context.js';
import type { Entities } from './entities.js';
import { secondsFrom } from './entities.js';
import type { ParamValues } from '../core/types.js';

export interface BuildContext {
  project: Project;
  entities: Entities;
  context: ConversationContext;
  text: string;
}

export interface IntentRule {
  intent: string;
  skillId: string;
  phrases: string[];
  /** What the skill changes: one clip, every clip, or nothing. */
  clipTarget: 'single' | 'all' | 'none';
  build: (build: BuildContext) => ParamValues;
  /** Return a question when required information is missing. */
  needs?: (build: BuildContext) => { question: string; options: string[] } | undefined;
  /** Words that make this rule inapplicable, for example an editing verb. */
  conflicts?: string[];
  description: string;
}

function rule(
  intent: string,
  skillId: string,
  phrases: string[],
  options: {
    clipTarget?: 'single' | 'all' | 'none';
    build?: (build: BuildContext) => ParamValues;
    needs?: (build: BuildContext) => { question: string; options: string[] } | undefined;
    conflicts?: string[];
    description: string;
  },
): IntentRule {
  return {
    intent,
    skillId,
    phrases,
    clipTarget: options.clipTarget ?? 'single',
    build: options.build ?? (() => ({})),
    ...(options.needs ? { needs: options.needs } : {}),
    ...(options.conflicts ? { conflicts: options.conflicts } : {}),
    description: options.description,
  };
}

function delta(entities: Entities, small = 0.1, medium = 0.18, large = 0.35): number {
  if (entities.percent !== undefined) return round(entities.percent / 100, 3);
  if (entities.scale === 'small') return small;
  if (entities.scale === 'large') return large;
  return medium;
}

function signed(entities: Entities, value: number): number {
  return entities.direction === 'decrease' ? -Math.abs(value) : Math.abs(value);
}

function aspectPreset(entities: Entities): string {
  if (entities.platform === 'square') return '1:1';
  if (/4:5/.test(entities.preset ?? '')) return '4:5';
  return '9:16';
}

function firstVideoClip(build: BuildContext): { id: string; duration: number; name: string } | undefined {
  const track = build.project.tracks.find((candidate) => candidate.kind !== 'audio');
  const clip = track?.clips[0];
  return clip ? { id: clip.id, duration: clip.duration, name: clip.name } : undefined;
}

function smoothDuration(build: BuildContext): number {
  const previous = build.context.lastParam('duration');
  const base = typeof previous === 'number' ? previous + 0.4 : 0.8;
  return round(Math.min(2, Math.max(0.4, base)), 2);
}

function targetClipName(build: BuildContext): string {
  return firstVideoClip(build)?.name ?? '';
}

export const INTENT_RULES: IntentRule[] = [
  rule('undo', 'system.undo', ['undo', 'undo perubahan', 'batalkan perubahan', 'batalkan', 'batalin', 'urungkan', 'kembalikan seperti tadi'], {
    clipTarget: 'none',
    description: 'Undo the last change.',
  }),
  rule('redo', 'system.redo', ['redo', 'ulangi perubahan', 'ulangi', 'redoing'], {
    clipTarget: 'none',
    description: 'Redo the last undone change.',
  }),
  rule('save', 'system.save_project', ['simpan project', 'simpan proyek', 'simpan', 'save project', 'save'], {
    clipTarget: 'none',
    description: 'Save the project file.',
  }),
  rule('load', 'system.load_project', ['buka project', 'buka proyek', 'load project', 'open project'], {
    clipTarget: 'none',
    build: (build) => (build.entities.path ? { path: build.entities.path } : {}),
    needs: (build) =>
      build.entities.path
        ? undefined
        : { question: 'File project mana yang harus dibuka?', options: ['Berikan path file project', 'Batalkan'] },
    description: 'Open another project file.',
  }),
  rule('project_info', 'system.project_info', ['info project', 'status project', 'project info', 'status editing'], {
    clipTarget: 'none',
    description: 'Report project status.',
  }),
  rule('history', 'system.history', ['riwayat', 'history', 'masih bisa undo', 'undo berapa'], {
    clipTarget: 'none',
    description: 'Report undo history depth.',
  }),

  rule('video_summary', 'analysis.video_summary', ['info video', 'ringkasan video', 'durasi video', 'berapa lama', 'summary', 'analisa video', 'analisis video', 'video ini isinya'], {
    clipTarget: 'none',
    description: 'Summarise the project.',
  }),
  rule('clip_info', 'analysis.clip_info', ['detail klip', 'info klip', 'klip ini apa'], {
    clipTarget: 'single',
    description: 'Describe one clip.',
  }),
  rule('gaps', 'analysis.timeline_gaps', ['celah', 'gap', 'bagian kosong'], {
    clipTarget: 'none',
    description: 'List empty spaces.',
  }),
  rule('suggestions', 'analysis.edit_suggestions', ['saran', 'suggestions', 'ide editing', 'masukan', 'saran editing'], {
    clipTarget: 'none',
    description: 'Give rule-based suggestions.',
  }),
  rule('beats_report', 'analysis.beats', ['bpm', 'data beat', 'beat report', 'berapa bpm'], {
    clipTarget: 'none',
    description: 'Report beat markers.',
  }),

  rule('cinematic', 'video.cinematic_edit', ['cinematic', 'sinematik', 'film look', 'seperti film', 'nuansa film'], {
    clipTarget: 'all',
    build: () => ({ intensity: 0.8 }),
    description: 'Apply a cinematic look.',
  }),
  rule(
    'trim_start',
    'video.trim',
    ['potong bagian awal', 'potong awal', 'potong depan', 'trim bagian awal', 'trim awal', 'trim start', 'cut the beginning', 'hilangkan awal', 'buang awal'],
    {
      build: (build) => ({ edge: 'start', amount: secondsFrom(build.entities, 0.5, 1, 2) }),
      description: 'Remove the beginning of a clip.',
    },
  ),
  rule(
    'trim_generic',
    'video.trim',
    ['trim', 'potong', 'cut', 'pangkas durasi'],
    {
      build: (build) => ({
        edge: build.entities.edge ?? 'start',
        amount: secondsFrom(build.entities, 0.5, 1, 2),
      }),
      description: 'Trim a clip.',
    },
  ),
  rule(
    'trim_end',
    'video.trim',
    ['potong bagian akhir', 'potong akhir', 'potong belakang', 'trim bagian akhir', 'trim akhir', 'trim end', 'cut the end', 'hilangkan akhir', 'buang akhir'],
    {
      build: (build) => ({ edge: 'end', amount: secondsFrom(build.entities, 0.5, 1, 2) }),
      description: 'Remove the end of a clip.',
    },
  ),
  rule('split', 'video.split', ['split', 'potong jadi dua', 'bagi jadi dua', 'potong di', 'cut at'], {
    build: (build) => {
      const clip = firstVideoClip(build);
      const at = build.entities.explicitTime ?? (clip ? round(clip.duration / 2) : 1);
      return { at };
    },
    description: 'Split one clip in two.',
  }),
  rule(
    'slow_motion',
    'video.slow_motion',
    ['slowmo', 'perlambat', 'slow down', 'efek lambat', 'lambatkan', 'slow motion'],
    {
      build: (build) => ({ speed: build.entities.percent !== undefined ? round(build.entities.percent / 100, 2) : 0.5 }),
      description: 'Slow a clip down.',
    },
  ),
  rule(
    'speed',
    'video.speed',
    ['percepat', 'speed up', 'fast forward', 'kecepatan', 'percepat video', 'lebih cepat'],
    {
      build: (build) => ({ speed: build.entities.percent !== undefined ? round(build.entities.percent / 100, 2) : 2 }),
      description: 'Change playback speed.',
    },
  ),
  rule(
    'transition_smoother',
    'video.transition',
    ['transisi lebih halus', 'transisinya lebih halus', 'transisi halus', 'lebih halus', 'smoother transition', 'transisi lebih mulus', 'lebih mulus'],
    {
      build: (build) => ({ type: 'crossfade', duration: smoothDuration(build), edge: 'in' }),
      description: 'Make the transition smoother.',
    },
  ),
  rule(
    'transition',
    'video.transition',
    ['transisi', 'transition', 'tambahkan transisi', 'crossfade', 'fade antar klip'],
    {
      build: (build) => ({ type: 'crossfade', duration: build.entities.seconds ?? 0.6, edge: 'in' }),
      description: 'Set a transition.',
    },
  ),
  rule(
    'brightness',
    'video.brightness',
    ['brightness', 'kecerahan', 'lebih terang', 'naikkan terang', 'exposure', 'terlalu gelap'],
    {
      clipTarget: 'all',
      build: (build) => ({
        value: signed(build.entities, delta(build.entities)),
        limit: build.entities.gentle ? 0.35 : 0.9,
      }),
      description: 'Change brightness.',
    },
  ),
  rule(
    'contrast',
    'video.contrast',
    ['contrast', 'kontras'],
    {
      clipTarget: 'all',
      build: (build) => ({
        value: signed(build.entities, delta(build.entities)),
        limit: build.entities.gentle ? 0.4 : 0.9,
      }),
      description: 'Change contrast.',
    },
  ),
  rule(
    'saturation',
    'video.saturation',
    ['saturation', 'saturasi', 'warna lebih hidup', 'vivid', 'warna lebih keluar'],
    {
      clipTarget: 'all',
      build: (build) => ({ value: signed(build.entities, delta(build.entities)) }),
      description: 'Change saturation.',
    },
  ),
  rule(
    'color_grade',
    'video.color_grade',
    ['color grade', 'grade warna', 'teal orange', 'vintage', 'hitam putih', 'black and white', 'warna cinematic', 'warna'],
    {
      clipTarget: 'all',
      build: (build) => (build.entities.preset ? { preset: build.entities.preset } : { preset: 'teal-orange' }),
      description: 'Apply a colour preset.',
    },
  ),
  rule('resize', 'video.resize', ['resize', 'ubah ukuran', 'ganti resolusi', 'ukuran video', 'buat vertikal', 'jadi vertikal', 'vertikal'], {
    clipTarget: 'none',
    build: (build) => ({ preset: aspectPreset(build.entities) }),
    description: 'Change the frame size.',
  }),
  rule(
    'crop',
    'video.crop',
    ['crop', 'pangkas', 'potong bingkai'],
    {
      build: (build) => {
        const size = build.entities.scale === 'large' ? 0.2 : 0.08;
        const params: ParamValues = {};
        const position = build.entities.position ?? 'top';
        params[position] = size;
        return params;
      },
      description: 'Crop the frame.',
    },
  ),
  rule('rotate', 'video.rotate', ['rotate', 'putar', 'miringkan', 'rotasi'], {
    build: (build) => ({ degrees: build.entities.numbers[0] ?? 90 }),
    description: 'Rotate the clip.',
  }),
  rule('flip', 'video.flip', ['flip', 'mirror', 'cermin'], {
    build: (build) => ({ axis: build.entities.axis === 'vertical' ? 'vertical' : 'horizontal' }),
    description: 'Mirror the clip.',
  }),
  rule('reverse', 'video.reverse', ['reverse', 'balik', 'putar mundur', 'backward'], {
    description: 'Play the clip backwards.',
  }),
  rule('blur', 'video.blur', ['blur', 'buram', 'background blur'], {
    build: () => ({ radius: 16 }),
    description: 'Blur the clip.',
  }),
  rule('sharpen', 'video.sharpen', ['sharpen', 'tajam', 'lebih detail'], {
    build: (build) => ({ amount: build.entities.scale === 'large' ? 0.7 : 0.4 }),
    description: 'Sharpen the clip.',
  }),
  rule('effect', 'video.effect', ['vignette', 'glitch', 'vhs', 'retro', 'glow', 'light leak', 'shake', 'letterbox'], {
    build: (build) => ({ type: build.entities.effectType ?? 'vignette', intensity: 0.6 }),
    description: 'Add a visual effect.',
  }),
  rule('keyframe_zoom', 'video.keyframe', ['zoom', 'animasi', 'keyframe', 'gerakkan'], {
    build: (build) => ({
      property: 'scale',
      time: 0,
      value: build.entities.scale === 'large' ? 1.4 : 1.15,
    }),
    description: 'Animate a property with a keyframe.',
  }),
  rule('mask', 'video.mask', ['mask', 'masking'], {
    build: () => ({ type: 'ellipse', x: 0.15, y: 0.15, width: 0.7, height: 0.7 }),
    description: 'Mask the clip.',
  }),
  rule('delete_clip', 'video.clip_delete', ['hapus klip', 'delete clip', 'buang klip'], {
    description: 'Delete a clip.',
  }),
  rule('duplicate', 'video.duplicate_clip', ['duplikat', 'duplicate', 'copy klip'], {
    description: 'Duplicate a clip.',
  }),
  rule('move_clip', 'video.move_clip', ['geser klip', 'pindah klip', 'move clip'], {
    build: (build) => ({ start: build.entities.explicitTime ?? 0 }),
    description: 'Move a clip in time.',
  }),
  rule('close_gaps', 'video.close_gaps', ['rapatkan', 'hilangkan celah', 'close gap', 'rapatkan klip'], {
    clipTarget: 'none',
    description: 'Close empty gaps.',
  }),

  rule('volume', 'audio.volume', ['volume', 'suara musik', 'kecilkan suara', 'besarkan suara', 'volume musik'], {
    build: (build) => {
      let volume = 0.5;
      if (build.entities.percent !== undefined) volume = round(build.entities.percent / 100, 2);
      else if (build.entities.direction === 'decrease') volume = 0.4;
      else if (build.entities.direction === 'increase') volume = 1.4;
      return { volume };
    },
    description: 'Set clip volume.',
  }),
  rule('fade_in', 'audio.fade_in', ['fade in', 'masuk halus', 'mulai halus'], {
    build: (build) => ({ duration: build.entities.seconds ?? 1 }),
    description: 'Fade in.',
  }),
  rule('fade_out', 'audio.fade_out', ['fade out', 'keluar halus', 'akhir halus'], {
    build: (build) => ({ duration: build.entities.seconds ?? 1 }),
    description: 'Fade out.',
  }),
  rule('noise_reduction', 'audio.noise_reduction', ['noise', 'bising', 'kurangi noise', 'noise reduction', 'suara angin'], {
    build: () => ({ reductionDb: 12 }),
    description: 'Reduce noise.',
  }),
  rule('voice_enhance', 'audio.voice_enhance', ['vokal', 'suara lebih jelas', 'voice enhance', 'jernihkan suara'], {
    build: (build) => ({ strength: build.entities.scale === 'large' ? 0.8 : 0.6 }),
    description: 'Enhance voice.',
  }),
  rule('beat_sync', 'audio.beat_sync', ['ikuti beat musik', 'ikuti beat', 'beat sync', 'sinkron beat', 'sesuai musik', 'ikutin beat', 'samakan dengan beat', 'ketukan'], {
    clipTarget: 'none',
    build: () => ({ maxShift: 0.35 }),
    description: 'Sync cuts to beats.',
  }),
  rule(
    'beat_detect',
    'audio.beat_detect',
    ['deteksi beat', 'beat detection', 'cari beat', 'detect beat'],
    {
      clipTarget: 'none',
      needs: () => ({
        question:
          'Saya butuh sampel audio (PCM) untuk mendeteksi beat. Aplikasi Android mengirim sampel itu lewat parameter "samples".',
        options: ['Kirim samples dari aplikasi', 'Batalkan'],
      }),
      description: 'Detect beats from PCM samples.',
    },
  ),
  rule('duck_music', 'audio.duck_music', ['ducking', 'musik turun saat bicara', 'turunkan musik saat ada suara'], {
    clipTarget: 'none',
    needs: (build) => {
      const audioClips = build.project.tracks.filter((track) => track.kind === 'audio').flatMap((track) => track.clips);
      return audioClips.length < 2
        ? { question: 'Butuh dua klip audio: musik dan suara. Tambahkan keduanya dulu.', options: ['Batalkan'] }
        : undefined;
    },
    description: 'Duck music under speech.',
  }),
  rule('voice_over', 'audio.voice_over', ['voice over', 'voiceover', 'rekam suara', 'narasi', 'rekam narasi'], {
    clipTarget: 'none',
    needs: () => ({
      question: 'Berapa file rekaman dan durasinya? Kirim uri dan durasi lewat API.',
      options: ['Kirim uri dan durasi', 'Batalkan'],
    }),
    description: 'Add a voice over.',
  }),

  rule('subtitle_auto', 'subtitle.automatic', ['subtitle otomatis', 'auto subtitle', 'automatic subtitle', 'caption otomatis', 'subtitle automatis', 'tambahkan subtitle', 'bikin subtitle'], {
    clipTarget: 'none',
    build: (build) => ({ language: build.entities.language ?? 'id' }),
    description: 'Create automatic subtitles.',
  }),
  rule('subtitle_translate', 'subtitle.translate', ['terjemahkan subtitle', 'translate subtitle', 'subtitle bahasa inggris', 'terjemah subtitle'], {
    clipTarget: 'none',
    build: (build) => ({ targetLanguage: build.entities.language ?? 'en' }),
    description: 'Translate subtitles.',
  }),
  rule('subtitle_style', 'subtitle.style', ['subtitle lebih besar', 'font subtitle', 'gaya subtitle', 'subtitle di tengah', 'subtitle kecil'], {
    clipTarget: 'none',
    build: (build) => ({
      fontSize: build.entities.scale === 'small' ? 28 : 40,
      ...(build.entities.position === 'center' ? { position: 'center' } : {}),
    }),
    description: 'Change subtitle style.',
  }),
  rule('text_animation', 'subtitle.text_animation', ['animasi teks', 'text animation', 'subtitle pop', 'animasi subtitle', 'typewriter'], {
    clipTarget: 'none',
    build: (build) => ({ type: build.text.includes('typewriter') ? 'typewriter' : 'pop', duration: 0.3, direction: 'up' }),
    description: 'Animate subtitle text.',
  }),
  rule('subtitle_export', 'subtitle.export', ['export subtitle', 'simpan subtitle srt', 'download subtitle'], {
    clipTarget: 'none',
    build: (build) => ({ format: build.text.includes('vtt') ? 'vtt' : 'srt' }),
    description: 'Export subtitle text.',
  }),

  rule('tiktok', 'social.tiktok', ['tiktok', 'seperti tiktok', 'video tiktok', 'gaya tiktok'], {
    clipTarget: 'none',
    description: 'Format for TikTok.',
  }),
  rule('reels', 'social.reels', ['reels', 'instagram reels', 'seperti reels'], {
    clipTarget: 'none',
    description: 'Format for Reels.',
  }),
  rule('shorts', 'social.shorts', ['shorts', 'youtube shorts', 'seperti shorts'], {
    clipTarget: 'none',
    description: 'Format for Shorts.',
  }),
  rule('fit_duration', 'social.fit_duration', ['maksimal', 'fit duration', 'maksimal durasi', 'di bawah', 'durasi maksimal'], {
    clipTarget: 'none',
    build: (build) => ({ maxDuration: build.entities.seconds ?? 60 }),
    description: 'Fit inside a maximum duration.',
  }),

  rule(
    'studio_video',
    'studio.produce',
    ['buat video', 'bikin video', 'buat klip video', 'generate video', 'buat video anime', 'video dari prompt'],
    {
      clipTarget: 'none',
      build: (build) => ({
        kind: 'text-to-video',
        prompt: stripCommandWords(build.text),
        durationSeconds: build.entities.seconds ?? 10,
      }),
      needs: (build) =>
        stripCommandWords(build.text).length < 3
          ? { question: 'Video apa yang harus dibuat?', options: ['Tulis deskripsi video', 'Batalkan'] }
          : undefined,
      conflicts: [
        'cinematic',
        'sinematik',
        'tiktok',
        'reels',
        'shorts',
        'transisi',
        'potong',
        'trim',
        'volume',
        'subtitle',
        'warna',
        'slowmo',
        'zoom',
        'crop',
        'rotate',
        'flip',
        'fade',
        'brightness',
        'kontras',
        'saturasi',
        'undo',
        'simpan',
      ],
      description: 'Generate a real video with a provider and add it to the timeline.',
    },
  ),
  rule('ai_image', 'ai.image_generate', ['generate gambar', 'buat gambar', 'gambar ai', 'image generation', 'buatkan gambar'], {
    clipTarget: 'none',
    build: (build) => ({ prompt: build.text.replace(/.*(gambar|image)\s*/i, '').trim() || 'abstract background', duration: 3 }),
    description: 'Generate an image with AI.',
  }),
  rule('ai_video', 'ai.video_generate', ['generate video', 'buat video ai', 'video ai', 'buatkan video'], {
    clipTarget: 'none',
    build: (build) => ({ prompt: build.text.replace(/.*(video)\s*/i, '').trim() || 'cinematic b-roll', duration: 5 }),
    description: 'Generate a video with AI.',
  }),
  rule('background_remove', 'ai.background_remove', ['hapus background', 'background removal', 'green screen', 'hapus latar'], {
    description: 'Remove the background.',
  }),
  rule('object_remove', 'ai.object_remove', ['hapus objek', 'object removal', 'hilangkan orang', 'hapus orang'], {
    build: (build) => ({ description: build.entities.subject ?? 'object' }),
    description: 'Remove an object.',
  }),
  rule('ai_enhance', 'ai.video_enhance', ['enhance', 'jernihkan', 'upscale', 'tingkatkan kualitas'], {
    build: () => ({ strength: 0.6 }),
    description: 'Enhance with AI.',
  }),
  rule('scene_detect', 'ai.scene_detect', ['deteksi scene', 'scene detection', 'potong per scene'], {
    description: 'Detect scenes and split.',
  }),
  rule('subject_detect', 'ai.subject_detect', ['ada siapa', 'subjek di video', 'deteksi orang'], {
    description: 'Detect subjects.',
  }),
  rule('track_subject', 'ai.track_subject', ['tracking', 'ikuti objek', 'track subject', 'motion tracking'], {
    build: (build) => ({ label: build.entities.subject ?? 'person', smoothing: 0.5 }),
    description: 'Track a subject.',
  }),
  rule('creative_ai', 'ai.creative_suggestions', ['ide kreatif', 'creative suggestion', 'saran ai'], {
    clipTarget: 'none',
    description: 'Ask AI for creative ideas.',
  }),
];

/** Remove the command words so the provider receives the scene description. */
export function stripCommandWords(text: string): string {
  return text
    .replace(/^(tolong|please|coba|bisa)\s+/i, '')
    .replace(/\b(buat|bikin|buatkan|generate|hasilkan)\s+(sebuah\s+)?(video|klip)\b/gi, '')
    .replace(/\b(dengan\s+provider\s+ai|pakai\s+ai|dari\s+prompt)\b/gi, '')
    .replace(/\b(durasi|duration)\s*\d+([.,]\d+)?\s*(detik|second|seconds|s)\b/gi, '')
    .replace(/\s{2,}/g, ' ')
    .replace(/^[\s,.|-]+|[\s,.|-]+$/g, '')
    .trim();
}

export const VOCABULARY: Set<string> = (() => {
  const words = new Set<string>(['clip', 'subtitle', 'transition', 'brightness', 'contrast', 'saturation', 'volume', 'cinematic', 'slowmo', 'tiktok', 'beat', 'project', 'scene', 'mask', 'keyframe', 'zoom', 'blur', 'sharpen', 'reverse', 'rotate', 'crop', 'resize', 'enhance', 'tracking', 'undo', 'redo', 'simpan', 'potong', 'trim', 'volume', 'noise', 'fade']);
  for (const rule of INTENT_RULES) {
    for (const phrase of rule.phrases) {
      for (const word of phrase.split(' ')) {
        if (word.length >= 4) words.add(word);
      }
    }
  }
  return words;
})();

export function scoreRule(rule: IntentRule, text: string): { score: number; matched: string[] } {
  if (rule.conflicts?.some((word) => text.includes(word))) return { score: 0, matched: [] };
  let score = 0;
  const matched: string[] = [];
  for (const phrase of rule.phrases) {
    if (text.includes(phrase)) {
      const words = phrase.split(' ').length;
      score += words * 3 + 1;
      matched.push(phrase);
    }
  }
  return { score, matched };
}

export function describeIntent(intentId: string): string {
  return INTENT_RULES.find((rule) => rule.intent === intentId)?.description ?? intentId;
}

export function totalProjectSeconds(project: Project): number {
  return round(projectDuration(project));
}

export { targetClipName };
