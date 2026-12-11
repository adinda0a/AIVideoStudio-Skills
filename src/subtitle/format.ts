/**
 * Subtitle file formats: SRT and WebVTT, read and write.
 */

import { SkillError } from '../core/errors.js';
import type { SubtitleCue } from '../timeline/model.js';
import { DEFAULT_SUBTITLE_STYLE } from '../timeline/model.js';
import { round } from '../timeline/math.js';

export function formatTimestamp(seconds: number, separator = ','): string {
  const clamped = Math.max(0, seconds);
  const hours = Math.floor(clamped / 3600);
  const minutes = Math.floor((clamped % 3600) / 60);
  const secs = Math.floor(clamped % 60);
  const millis = Math.round((clamped - Math.floor(clamped)) * 1000);
  const pad = (value: number, size = 2) => String(value).padStart(size, '0');
  return `${pad(hours)}:${pad(minutes)}:${pad(secs)}${separator}${pad(millis, 3)}`;
}

export function parseTimestamp(input: string): number {
  const match = /^(?:(\d+):)?(\d{1,2}):(\d{1,2})[.,](\d{1,3})$/.exec(input.trim());
  if (!match) {
    throw new SkillError('INVALID_PARAMETERS', `Invalid subtitle timestamp: "${input}".`, { input });
  }
  const hours = Number(match[1] ?? 0);
  const minutes = Number(match[2]);
  const seconds = Number(match[3]);
  const millis = Number((match[4] ?? '0').padEnd(3, '0'));
  return round(hours * 3600 + minutes * 60 + seconds + millis / 1000);
}

export function toSrt(cues: SubtitleCue[]): string {
  return cues
    .map((cue, index) => {
      const body = `${index + 1}\n${formatTimestamp(cue.start)} --> ${formatTimestamp(cue.end)}\n${cue.text}`;
      return body;
    })
    .join('\n\n')
    .concat(cues.length > 0 ? '\n' : '');
}

export function parseSrt(input: string, language = 'id'): SubtitleCue[] {
  const blocks = input.replace(/\r\n/g, '\n').trim().split(/\n{2,}/);
  const cues: SubtitleCue[] = [];
  for (const [index, block] of blocks.entries()) {
    const lines = block.split('\n');
    const timeLineIndex = lines.findIndex((line) => line.includes('-->'));
    if (timeLineIndex === -1) continue;
    const [rawStart, rawEnd] = lines[timeLineIndex]!.split('-->');
    if (!rawStart || !rawEnd) continue;
    const start = parseTimestamp(rawStart);
    const end = parseTimestamp(rawEnd.replace(/[^\d:.,]/g, ''));
    const text = lines.slice(timeLineIndex + 1).join('\n').trim();
    cues.push({
      id: `cue-${index + 1}`,
      start,
      end,
      text,
      language,
      style: { ...DEFAULT_SUBTITLE_STYLE },
    });
  }
  if (cues.length === 0) {
    throw new SkillError('INVALID_PARAMETERS', 'The SRT text contains no cues.', {});
  }
  return cues;
}

export function toVtt(cues: SubtitleCue[]): string {
  const header = 'WEBVTT\n\n';
  const body = cues
    .map((cue) => `${formatTimestamp(cue.start, '.')} --> ${formatTimestamp(cue.end, '.')}\n${cue.text}`)
    .join('\n\n');
  return `${header}${body}\n`;
}

export function parseVtt(input: string, language = 'id'): SubtitleCue[] {
  const body = input.replace(/\r\n/g, '\n').replace(/^WEBVTT.*?\n/, '');
  const blocks = body.trim().split(/\n{2,}/);
  const cues: SubtitleCue[] = [];
  for (const [index, block] of blocks.entries()) {
    const lines = block.split('\n').filter((line) => !line.startsWith('NOTE'));
    const timeLineIndex = lines.findIndex((line) => line.includes('-->'));
    if (timeLineIndex === -1) continue;
    const [rawStart, rawEnd] = lines[timeLineIndex]!.split('-->');
    if (!rawStart || !rawEnd) continue;
    cues.push({
      id: `cue-${index + 1}`,
      start: parseTimestamp(rawStart),
      end: parseTimestamp(rawEnd.trim().split(/\s+/)[0] ?? ''),
      text: lines.slice(timeLineIndex + 1).join('\n').trim(),
      language,
      style: { ...DEFAULT_SUBTITLE_STYLE },
    });
  }
  if (cues.length === 0) {
    throw new SkillError('INVALID_PARAMETERS', 'The VTT text contains no cues.', {});
  }
  return cues;
}
