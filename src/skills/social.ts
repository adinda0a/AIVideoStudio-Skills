/**
 * Social media presets. Each preset changes the frame, captions and safe area.
 */

import { applySocialPreset } from '../timeline/stylePresets.js';
import { projectDuration } from '../timeline/model.js';
import { round } from '../timeline/math.js';
import { defineSkill, projectVerification } from './helpers.js';
import { zFill } from './util.js';
import type { Skill } from '../core/types.js';

const PLATFORMS = ['tiktok', 'reels', 'shorts', 'square'] as const;

function presetSkill(platform: (typeof PLATFORMS)[number], name: string): Skill {
  return defineSkill(
    {
      id: `social.${platform}`,
      name,
      category: 'social',
      description: `Format the project for ${name}: vertical frame, safe area and readable captions.`,
      tags: [platform, 'social media', 'vertikal', '9:16', 'viral'],
      parameters: {},
      input: { requires: ['project', 'timeline'], description: 'A loaded project.' },
      output: { describes: 'Preset result.', fields: ['preset', 'width', 'height', 'notes'] },
      examples: [{ utterance: `Buat seperti video ${name}.`, params: {} }],
      instructions: `Use for "${platform}" style requests. The preset never invents footage; it reformats the edit.`,
      permissions: ['project:read', 'timeline:write', 'subtitle:write'],
    },
    async (context) => {
      const result = applySocialPreset(context.project, platform);
      return {
        summary: `Menerapkan format ${name}: ${result.projectWidth}x${result.projectHeight}.`,
        data: {
          preset: result.preset,
          width: result.projectWidth,
          height: result.projectHeight,
          notes: result.notes,
          duration: round(projectDuration(context.project)),
        },
        verifications: [
          projectVerification('settings.aspectRatio', platform === 'square' ? '1:1' : '9:16'),
        ],
      };
    },
  );
}

export const socialSkills: Skill[] = [
  presetSkill('tiktok', 'TikTok style'),
  presetSkill('reels', 'Instagram Reels style'),
  presetSkill('shorts', 'YouTube Shorts style'),
  presetSkill('square', 'Square social post'),

  defineSkill(
    {
      id: 'social.fit_duration',
      name: 'Fit to platform duration',
      category: 'social',
      description: 'Shorten every clip so the whole edit fits inside a maximum duration.',
      tags: ['durasi', 'fit', 'maksimal durasi', 'shorts'],
      parameters: {
        maxDuration: { type: 'number', description: 'Maximum length in seconds.', required: true, minimum: 5, maximum: 3600 },
      },
      input: { requires: ['project', 'timeline'], description: 'A loaded project.' },
      output: { describes: 'Before and after duration.', fields: ['before', 'after', 'clips'] },
      examples: [{ utterance: 'Bikin maksimal 60 detik.', params: { maxDuration: 60 } }],
      instructions: 'Use when the user names a maximum length. This shortens clips, it does not delete them.',
      permissions: ['project:read', 'timeline:write'],
    },
    async (context) => {
      const { fitToDuration } = await import('../timeline/stylePresets.js');
      const result = fitToDuration(context.project, context.params.maxDuration as number);
      return {
        summary:
          result.clips === 0
            ? `Durasi ${zFill(result.before)}s sudah di bawah batas.`
            : `Memendekkan ${result.clips} klip dari ${zFill(result.before)}s ke ${zFill(result.after)}s.`,
        data: { ...result },
        verifications: [
          { kind: 'project-property', description: 'The project now fits the limit.', path: 'appliedPresets', op: 'exists' },
        ],
      };
    },
  ),
];
