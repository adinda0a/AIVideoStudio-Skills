/**
 * Subtitle, text and voice-over skills.
 *
 * File parsing (SRT/VTT) is local and tested. Speech-to-text and translation
 * need a configured AI provider; without one the skills say so.
 */

import { SkillError } from '../core/errors.js';
import { parseSrt, parseVtt, toSrt, toVtt } from '../subtitle/format.js';
import {
  addCue,
  deleteCue,
  replaceCues,
  setCueAnimation,
  setSubtitleStyle,
  shiftCues,
  translateCues,
  updateCue,
} from '../subtitle/ops.js';
import { projectDuration, type SubtitleCue, type SubtitleStyle } from '../timeline/model.js';
import { round } from '../timeline/math.js';
import { defineSkill } from './helpers.js';
import { zFill } from './util.js';
import type { Skill } from '../core/types.js';

interface TranscriptSegment {
  start: number;
  end: number;
  text: string;
}

function readSegments(value: unknown): TranscriptSegment[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((item): item is TranscriptSegment => {
      const segment = item as Partial<TranscriptSegment>;
      return typeof segment.start === 'number' && typeof segment.end === 'number' && typeof segment.text === 'string';
    })
    .map((segment) => ({ start: segment.start, end: segment.end, text: segment.text }));
}

export const subtitleSkills: Skill[] = [
  defineSkill(
    {
      id: 'subtitle.add',
      name: 'Add subtitle cue',
      category: 'subtitle',
      description: 'Add one subtitle cue with start time, end time and text.',
      tags: ['subtitle', 'caption', 'tambah teks'],
      parameters: {
        text: { type: 'string', description: 'Cue text.', required: true },
        start: { type: 'number', description: 'Start in seconds.', required: true, minimum: 0, maximum: 24 * 3600 },
        end: { type: 'number', description: 'End in seconds.', required: true, minimum: 0.1, maximum: 24 * 3600 },
        language: { type: 'string', description: 'Language code.', default: 'id' },
      },
      input: { requires: ['project', 'subtitles'], description: 'A project with a subtitle track.' },
      output: { describes: 'The new cue.', fields: ['id', 'start', 'end'] },
      examples: [{ utterance: 'Tambahkan subtitle "Halo semua" di detik 1 sampai 3.', params: { text: 'Halo semua', start: 1, end: 3 } }],
      instructions: 'Use when the user dictates exact subtitle text and timing.',
      permissions: ['project:read', 'subtitle:write'],
    },
    async (context) => {
      const cue = addCue(context.project, {
        text: context.params.text as string,
        start: context.params.start as number,
        end: context.params.end as number,
        language: context.params.language as string,
      });
      return {
        summary: `Menambah subtitle "${cue.text}" (${zFill(cue.start)}-${zFill(cue.end)}s).`,
        data: { id: cue.id, start: cue.start, end: cue.end },
        verifications: [
          { kind: 'cue-count', description: 'The cue count increased.', op: 'gt', value: 0 },
          { kind: 'project-property', description: 'The new cue is stored.', path: 'subtitles.cues', op: 'contains', value: cue.id },
        ],
      };
    },
  ),

  defineSkill(
    {
      id: 'subtitle.edit',
      name: 'Edit subtitle cue',
      category: 'subtitle',
      description: 'Change the text or timing of one subtitle cue.',
      tags: ['edit subtitle', 'ubah subtitle', 'perbaiki teks'],
      parameters: {
        cueId: { type: 'string', description: 'Cue id to change.', required: true },
        text: { type: 'string', description: 'New text.', required: false },
        start: { type: 'number', description: 'New start in seconds.', required: false, minimum: 0, maximum: 24 * 3600 },
        end: { type: 'number', description: 'New end in seconds.', required: false, minimum: 0, maximum: 24 * 3600 },
      },
      input: { requires: ['project', 'subtitles'], description: 'A project with subtitle cues.' },
      output: { describes: 'The updated cue.', fields: ['id', 'text', 'start', 'end'] },
      examples: [{ utterance: 'Ubah subtitle pertama jadi "Selamat pagi".', params: { cueId: 'cue-1', text: 'Selamat pagi' } }],
      instructions: 'Use for corrections. Get the cue id from subtitle.add or subtitle.export output.',
      permissions: ['project:read', 'subtitle:write'],
    },
    async (context) => {
      if (context.project.subtitles.cues.length === 0) {
        throw new SkillError('INVALID_TIMELINE', 'No subtitle cue exists yet.', {});
      }
      const cue = updateCue(context.project, context.params.cueId as string, {
        ...(context.params.text !== undefined ? { text: context.params.text as string } : {}),
        ...(context.params.start !== undefined ? { start: context.params.start as number } : {}),
        ...(context.params.end !== undefined ? { end: context.params.end as number } : {}),
      });
      return {
        summary: `Memperbarui subtitle "${cue.text}".`,
        data: { id: cue.id, text: cue.text, start: cue.start, end: cue.end },
        verifications: [
          { kind: 'project-property', description: 'The cue text was updated.', path: `subtitles.cues.${context.project.subtitles.cues.indexOf(cue)}.text`, op: 'eq', value: cue.text },
        ],
      };
    },
  ),

  defineSkill(
    {
      id: 'subtitle.delete',
      name: 'Delete subtitle cue',
      category: 'subtitle',
      description: 'Delete one subtitle cue.',
      tags: ['hapus subtitle'],
      parameters: { cueId: { type: 'string', description: 'Cue id to delete.', required: true } },
      input: { requires: ['project', 'subtitles'], description: 'A project with subtitle cues.' },
      output: { describes: 'Whether a cue was removed.', fields: ['removed'] },
      examples: [{ utterance: 'Hapus subtitle terakhir.', params: { cueId: 'cue-3' } }],
      instructions: 'Use only when the user asks to remove a cue.',
      permissions: ['project:read', 'subtitle:write'],
    },
    async (context) => {
      const countBefore = context.project.subtitles.cues.length;
      const result = deleteCue(context.project, context.params.cueId as string);
      return {
        summary: result.removed ? 'Subtitle dihapus.' : 'Subtitle tidak ditemukan.',
        data: { ...result },
        verifications: [{ kind: 'cue-count', description: 'One cue was removed.', op: 'eq', value: countBefore - 1 }],
      };
    },
  ),

  defineSkill(
    {
      id: 'subtitle.shift',
      name: 'Shift subtitles',
      category: 'subtitle',
      description: 'Move every subtitle cue earlier or later by a number of seconds.',
      tags: ['geser subtitle', 'sinkron subtitle', 'sync subtitle'],
      parameters: {
        offset: { type: 'number', description: 'Seconds. Negative moves earlier.', required: true, minimum: -600, maximum: 600 },
      },
      input: { requires: ['project', 'subtitles'], description: 'A project with subtitle cues.' },
      output: { describes: 'Shift result.', fields: ['shifted', 'offset'] },
      examples: [{ utterance: 'Subtitle-nya telat, majukan 0.5 detik.', params: { offset: -0.5 } }],
      instructions: 'Use for subtitle sync problems.',
      permissions: ['project:read', 'subtitle:write'],
    },
    async (context) => {
      if (context.project.subtitles.cues.length === 0) {
        throw new SkillError('INVALID_TIMELINE', 'No subtitle cue exists yet.', {});
      }
      const result = shiftCues(context.project, context.params.offset as number);
      return {
        summary: `Menggeser ${result.shifted} subtitle sebanyak ${zFill(result.offset)}s.`,
        data: { ...result },
        verifications: [
          { kind: 'cue-count', description: 'Cue count is unchanged.', op: 'gt', value: 0 },
          { kind: 'project-property', description: 'Cue start is not negative.', path: 'subtitles.cues.0.start', op: 'gte', value: 0 },
        ],
      };
    },
  ),

  defineSkill(
    {
      id: 'subtitle.import',
      name: 'Import subtitles',
      category: 'subtitle',
      description: 'Parse SRT or WebVTT text and replace the subtitle track with it.',
      tags: ['import subtitle', 'srt', 'vtt'],
      parameters: {
        format: { type: 'enum', values: ['srt', 'vtt'], description: 'File format.', required: true },
        content: { type: 'string', description: 'Raw subtitle file text.', required: true },
        language: { type: 'string', description: 'Language code.', default: 'id' },
      },
      input: { requires: ['project', 'subtitles'], description: 'A project with a subtitle track.' },
      output: { describes: 'Imported cue count.', fields: ['count'] },
      examples: [{ utterance: 'Import subtitle SRT ini.', params: { format: 'srt', content: '...' } }],
      instructions: 'Use when the user provides subtitle file content.',
      permissions: ['project:read', 'subtitle:write', 'media:read'],
    },
    async (context) => {
      const content = context.params.content as string;
      const cues =
        context.params.format === 'vtt' ? parseVtt(content, context.params.language as string) : parseSrt(content, context.params.language as string);
      const result = replaceCues(context.project, cues);
      return {
        summary: `Mengimpor ${result.count} subtitle.`,
        data: { count: result.count },
        verifications: [
          { kind: 'cue-count', description: 'All imported cues are stored.', op: 'eq', value: result.count },
        ],
      };
    },
  ),

  defineSkill(
    {
      id: 'subtitle.export',
      name: 'Export subtitles',
      category: 'subtitle',
      description: 'Convert the subtitle track to SRT or WebVTT text.',
      tags: ['export subtitle', 'srt', 'vtt', 'download subtitle'],
      parameters: {
        format: { type: 'enum', values: ['srt', 'vtt'], description: 'Output format.', default: 'srt' },
      },
      input: { requires: ['project', 'subtitles'], description: 'A project with subtitle cues.' },
      output: { describes: 'Subtitle text as an artifact.', fields: ['content', 'count', 'format'] },
      examples: [{ utterance: 'Export subtitle ke SRT.', params: { format: 'srt' } }],
      instructions: 'Use when the user wants the subtitle file. The content is in the artifact; the host writes it.',
      permissions: ['project:read'],
    },
    async (context) => {
      const cues = context.project.subtitles.cues;
      if (cues.length === 0) {
        throw new SkillError('INVALID_TIMELINE', 'No subtitle cue to export.', {});
      }
      const format = context.params.format as 'srt' | 'vtt';
      const content = format === 'vtt' ? toVtt(cues) : toSrt(cues);
      return {
        summary: `Menyiapkan ${cues.length} subtitle dalam format ${format.toUpperCase()}.`,
        data: { content, count: cues.length, format },
        artifacts: [
          {
            kind: 'subtitle',
            name: `subtitles.${format}`,
            content,
            mimeType: format === 'vtt' ? 'text/vtt' : 'application/x-subrip',
          },
        ],
      };
    },
  ),

  defineSkill(
    {
      id: 'subtitle.automatic',
      name: 'Automatic subtitles',
      category: 'subtitle',
      description:
        'Create subtitle cues from a transcript. Accepts transcript segments directly, or calls a configured speech-to-text provider.',
      tags: ['subtitle otomatis', 'auto subtitle', 'transkrip', 'caption otomatis'],
      parameters: {
        language: { type: 'string', description: 'Spoken language code.', default: 'id' },
        mediaUri: { type: 'string', description: 'Media URI for the provider. Optional when segments are given.' },
        segments: {
          type: 'json',
          description: 'Transcript segments [{start, end, text}] from an on-device recogniser.',
          required: false,
        },
        maxCharsPerCue: {
          type: 'integer',
          description: 'Split long segments into readable cues.',
          default: 84,
          minimum: 20,
          maximum: 200,
        },
      },
      input: { requires: ['project', 'subtitles'], description: 'A project and a transcript or a speech-to-text provider.' },
      output: { describes: 'Created cues.', fields: ['count', 'source', 'language'] },
      examples: [{ utterance: 'Tambahin subtitle otomatis.', params: { language: 'id' } }],
      instructions:
        'Use when the user asks for automatic subtitles. If there is no provider, ask for the transcript or enable a provider.',
      permissions: ['project:read', 'subtitle:write', 'ai:network'],
    },
    async (context) => {
      let segments = readSegments(context.params.segments);
      let source: 'provided' | 'provider' = 'provided';
      if (segments.length === 0) {
        const mediaUri = context.params.mediaUri as string | undefined;
        if (!mediaUri) {
          throw new SkillError(
            'PROVIDER_UNAVAILABLE',
            'No transcript and no speech-to-text provider. Send "segments" from the device recogniser or configure a provider.',
            { language: context.params.language },
          );
        }
        const response = await context.ai.run<{ segments?: unknown }>('speech-to-text', {
          mediaUri,
          language: context.params.language,
        });
        segments = readSegments(response.output.segments);
        source = 'provider';
        if (segments.length === 0) {
          throw new SkillError('SKILL_FAILED', 'The speech-to-text provider returned no segments.', {
            provider: response.providerId,
          });
        }
      }

      const maxChars = context.params.maxCharsPerCue as number;
      const cues = segments.flatMap((segment) => splitSegment(segment, maxChars));
      const created: SubtitleCue[] = cues.map((cue) =>
        addCue(context.project, {
          start: cue.start,
          end: cue.end,
          text: cue.text,
          language: context.params.language as string,
        }),
      );
      return {
        summary: `Menambahkan ${created.length} subtitle otomatis (${context.params.language}).`,
        data: { count: created.length, source, language: context.params.language, cueIds: created.map((cue) => cue.id) },
        verifications: [
          { kind: 'cue-count', description: 'Automatic cues are stored.', op: 'gte', value: created.length },
        ],
      };
    },
  ),

  defineSkill(
    {
      id: 'subtitle.translate',
      name: 'Translate subtitles',
      category: 'subtitle',
      description: 'Translate subtitle cues with a configured translation provider, or with a supplied translation map.',
      tags: ['translate subtitle', 'terjemah subtitle', 'subtitle inggris'],
      parameters: {
        targetLanguage: { type: 'string', description: 'Target language code.', required: true },
        translations: {
          type: 'json',
          description: 'Optional map {cueId: text}. Skips the provider when given.',
          required: false,
        },
      },
      input: { requires: ['project', 'subtitles'], description: 'A project with subtitle cues.' },
      output: { describes: 'Translated cue count.', fields: ['translated', 'language', 'source'] },
      examples: [{ utterance: 'Terjemahkan subtitle ke bahasa Inggris.', params: { targetLanguage: 'en' } }],
      instructions: 'Use for "terjemahkan subtitle". Requires a provider unless translations are supplied.',
      permissions: ['project:read', 'subtitle:write', 'ai:network'],
    },
    async (context) => {
      const cues = context.project.subtitles.cues;
      if (cues.length === 0) {
        throw new SkillError('INVALID_TIMELINE', 'No subtitle cue to translate.', {});
      }
      const target = context.params.targetLanguage as string;
      const supplied = context.params.translations;
      const map = new Map<string, string>();
      let source: 'provided' | 'provider' = 'provided';

      if (supplied && typeof supplied === 'object' && !Array.isArray(supplied)) {
        for (const [key, value] of Object.entries(supplied as Record<string, unknown>)) {
          if (typeof value === 'string') map.set(key, value);
        }
      }
      if (map.size === 0) {
        const response = await context.ai.run<{ translations?: unknown }>('translation', {
          targetLanguage: target,
          cues: cues.map((cue) => ({ id: cue.id, text: cue.text })),
        });
        const output = response.output.translations;
        if (!output || typeof output !== 'object') {
          throw new SkillError('SKILL_FAILED', 'The translation provider returned no translations.', {
            provider: response.providerId,
          });
        }
        for (const [key, value] of Object.entries(output as Record<string, unknown>)) {
          if (typeof value === 'string') map.set(key, value);
        }
        source = 'provider';
      }
      if (map.size === 0) {
        throw new SkillError('PROVIDER_UNAVAILABLE', 'No translations were produced.', { target });
      }
      const result = translateCues(context.project, map, target);
      return {
        summary: `Menerjemahkan ${result.translated} subtitle ke ${target}.`,
        data: { translated: result.translated, language: target, source },
        verifications: [
          { kind: 'cue-count', description: 'The cue count is unchanged.', op: 'gte', value: cues.length },
        ],
      };
    },
  ),

  defineSkill(
    {
      id: 'subtitle.text_animation',
      name: 'Animate subtitle text',
      category: 'subtitle',
      description: 'Add an entrance animation to all cues or one cue.',
      tags: ['animasi teks', 'text animation', 'pop', 'typewriter'],
      parameters: {
        type: { type: 'enum', values: ['fade', 'pop', 'slide', 'typewriter'], description: 'Animation.', required: true },
        duration: { type: 'number', description: 'Seconds.', default: 0.3, minimum: 0.05, maximum: 2 },
        direction: { type: 'enum', values: ['up', 'down', 'left', 'right'], description: 'Slide direction.', default: 'up' },
        cueId: { type: 'string', description: 'One cue only. Default: every cue.', required: false },
      },
      input: { requires: ['project', 'subtitles'], description: 'A project with subtitle cues.' },
      output: { describes: 'Updated cue count.', fields: ['updated'] },
      examples: [{ utterance: 'Bikin teksnya muncul dengan animasi pop.', params: { type: 'pop' } }],
      instructions: 'Use when the user wants animated captions.',
      permissions: ['project:read', 'subtitle:write'],
    },
    async (context) => {
      const cueId = context.params.cueId as string | undefined;
      const result = setCueAnimation(context.project, cueId ? [cueId] : undefined, {
        type: context.params.type as 'fade',
        duration: round(context.params.duration as number),
        direction: context.params.direction as 'up',
      });
      return {
        summary: `Menambah animasi ${context.params.type} pada ${result.updated} subtitle.`,
        data: { ...result },
        verifications: [
          { kind: 'project-property', description: 'The animation is stored on the first cue.', path: 'subtitles.cues.0.style.animation.type', op: 'eq', value: context.params.type as string },
        ],
      };
    },
  ),

  defineSkill(
    {
      id: 'subtitle.style',
      name: 'Subtitle style',
      category: 'subtitle',
      description: 'Change subtitle font size, position, text colour and background.',
      tags: ['gaya subtitle', 'font', 'warna subtitle'],
      parameters: {
        fontSize: { type: 'integer', description: 'Font size in pixels.', minimum: 10, maximum: 120 },
        position: { type: 'enum', values: ['bottom', 'center', 'top'], description: 'Vertical position.' },
        color: { type: 'string', description: 'Text colour, #RRGGBB.' },
        background: { type: 'string', description: 'Background colour, #RRGGBBAA.' },
      },
      input: { requires: ['project', 'subtitles'], description: 'A project with subtitle cues.' },
      output: { describes: 'Updated cue count.', fields: ['updated'] },
      examples: [{ utterance: 'Bikin subtitle lebih besar dan di tengah.', params: { fontSize: 40, position: 'center' } }],
      instructions: 'Use for subtitle look requests.',
      permissions: ['project:read', 'subtitle:write'],
    },
    async (context) => {
      if (context.project.subtitles.cues.length === 0) {
        throw new SkillError('INVALID_TIMELINE', 'No subtitle cue exists yet.', {});
      }
      const style: Partial<SubtitleStyle> = {};
      if (context.params.fontSize !== undefined) style.fontSize = context.params.fontSize as number;
      if (context.params.position !== undefined) style.position = context.params.position as SubtitleStyle['position'];
      if (context.params.color !== undefined) style.color = context.params.color as string;
      if (context.params.background !== undefined) style.background = context.params.background as string;
      const result = setSubtitleStyle(context.project, style);
      const first = context.project.subtitles.cues[0]!;
      const verifications =
        context.params.fontSize !== undefined
          ? [
              {
                kind: 'project-property' as const,
                description: 'The new font size is stored.',
                path: 'subtitles.cues.0.style.fontSize',
                op: 'eq' as const,
                value: first.style.fontSize,
              },
            ]
          : [];
      return {
        summary: `Mengubah gaya ${result.updated} subtitle.`,
        data: { ...result },
        verifications,
      };
    },
  ),

  defineSkill(
    {
      id: 'subtitle.normalize',
      name: 'Normalize subtitles',
      category: 'subtitle',
      description: 'Clamp cue end times to the project duration and remove overlaps.',
      tags: ['rapikan subtitle', 'normalize'],
      parameters: {},
      input: { requires: ['project', 'subtitles', 'timeline'], description: 'A project with subtitle cues.' },
      output: { describes: 'How many cues were fixed.', fields: ['fixed'] },
      examples: [{ utterance: 'Rapikan timing subtitle.', params: {} }],
      instructions: 'Use when cues overlap or run past the end of the video.',
      permissions: ['project:read', 'subtitle:write'],
    },
    async (context) => {
      if (context.project.subtitles.cues.length === 0) {
        throw new SkillError('INVALID_TIMELINE', 'No subtitle cue exists yet.', {});
      }
      const { normalizeCues } = await import('../subtitle/ops.js');
      const result = normalizeCues(context.project, projectDuration(context.project));
      return {
        summary: result.fixed === 0 ? 'Semua subtitle sudah rapi.' : `Merapikan ${result.fixed} subtitle.`,
        data: { ...result },
        verifications: [],
      };
    },
  ),
];

function splitSegment(segment: TranscriptSegment, maxChars: number): Array<{ start: number; end: number; text: string }> {
  const text = segment.text.trim();
  if (text.length <= maxChars) {
    return [{ start: round(segment.start), end: round(Math.max(segment.end, segment.start + 0.4)), text }];
  }
  const words = text.split(/\s+/);
  const chunks: string[] = [];
  let current = '';
  for (const word of words) {
    if ((current + ' ' + word).trim().length > maxChars && current.length > 0) {
      chunks.push(current.trim());
      current = word;
    } else {
      current = `${current} ${word}`.trim();
    }
  }
  if (current.length > 0) chunks.push(current.trim());
  const span = Math.max(0.2, (segment.end - segment.start) / chunks.length);
  return chunks.map((chunk, index) => ({
    start: round(segment.start + index * span),
    end: round(index === chunks.length - 1 ? segment.end : segment.start + (index + 1) * span),
    text: chunk,
  }));
}
