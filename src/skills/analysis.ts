/**
 * Analysis skills. These read the project and report facts; they never change
 * the timeline, so the engine commits nothing for them.
 */

import { allClips, findAsset, projectDuration, trackDuration } from '../timeline/model.js';
import { findGaps } from '../timeline/ops.js';
import { round } from '../timeline/math.js';
import { defineSkill, resolveSingleClip } from './helpers.js';
import { zFill } from './util.js';
import type { Skill } from '../core/types.js';

export const analysisSkills: Skill[] = [
  defineSkill(
    {
      id: 'analysis.video_summary',
      name: 'Video summary',
      category: 'analysis',
      description: 'Report duration, clip count, resolution, gaps, subtitles, beats and unused media for the current project.',
      tags: ['analisa', 'summary', 'ringkasan', 'durasi', 'info video'],
      parameters: {},
      input: { requires: ['project', 'timeline'], description: 'A loaded project.' },
      output: {
        describes: 'A factual summary of the project.',
        fields: ['duration', 'clipCount', 'trackCount', 'resolution', 'fps', 'gaps', 'subtitleCount', 'beatCount', 'unusedAssets'],
      },
      examples: [{ utterance: 'Video ini isinya apa saja?', params: {} }],
      instructions: 'Use when the user asks about the project: length, resolution, clips, subtitles.',
      permissions: ['project:read'],
    },
    async (context) => {
      const { project } = context;
      const clips = allClips(project);
      const usedAssets = new Set(clips.map((clip) => clip.assetId));
      const unusedAssets = project.assets.filter((asset) => !usedAssets.has(asset.id));
      const gaps = findGaps(project);
      const duration = round(projectDuration(project));
      return {
        summary:
          `Durasi ${zFill(duration)}s, ${clips.length} klip di ${project.tracks.length} track, ` +
          `${project.settings.width}x${project.settings.height} @ ${project.settings.fps}fps, ` +
          `${project.subtitles.cues.length} subtitle, ${project.beats.length} beat.`,
        data: {
          duration,
          clipCount: clips.length,
          trackCount: project.tracks.length,
          resolution: `${project.settings.width}x${project.settings.height}`,
          aspectRatio: project.settings.aspectRatio,
          fps: project.settings.fps,
          gaps: gaps.length,
          gapDetails: gaps,
          subtitleCount: project.subtitles.cues.length,
          beatCount: project.beats.length,
          unusedAssets: unusedAssets.map((asset) => ({ id: asset.id, uri: asset.uri })),
          presets: project.appliedPresets,
        },
      };
    },
  ),

  defineSkill(
    {
      id: 'analysis.clip_info',
      name: 'Clip details',
      category: 'analysis',
      description: 'Report the settings of one clip: timing, speed, colour, effects, transitions and keyframes.',
      tags: ['info klip', 'detail klip'],
      parameters: {
        clipId: { type: 'clipRef', description: 'Clip to inspect.', required: false },
      },
      output: { describes: 'Clip details.', fields: ['clip', 'asset'] },
      examples: [{ utterance: 'Detail klip ini apa?', params: {} }],
      instructions: 'Use when the user asks about one clip.',
      permissions: ['project:read'],
    },
    async (context) => {
      const clip = resolveSingleClip(context, { kinds: ['video'] });
      const asset = findAsset(context.project, clip.assetId);
      return {
        summary: `"${clip.name}" ${zFill(clip.duration)}s, speed ${clip.speed}x, ${clip.effects.length} efek, ${clip.keyframes.length} keyframe.`,
        data: {
          clip,
          asset: asset ?? null,
          clipId: clip.id,
          duration: clip.duration,
          start: clip.start,
        },
      };
    },
  ),

  defineSkill(
    {
      id: 'analysis.timeline_gaps',
      name: 'Find gaps',
      category: 'analysis',
      description: 'List empty spaces between clips on every track.',
      tags: ['celah', 'gap', 'kosong'],
      parameters: {},
      input: { requires: ['project', 'timeline'], description: 'A loaded project.' },
      output: { describes: 'Gap list.', fields: ['gaps', 'count'] },
      examples: [{ utterance: 'Ada bagian kosong di timeline?', params: {} }],
      instructions: 'Use when the user asks about empty parts of the timeline.',
      permissions: ['project:read'],
    },
    async (context) => {
      const gaps = findGaps(context.project);
      return {
        summary: gaps.length === 0 ? 'Tidak ada celah di timeline.' : `Ada ${gaps.length} celah di timeline.`,
        data: { gaps, count: gaps.length },
      };
    },
  ),

  defineSkill(
    {
      id: 'analysis.edit_suggestions',
      name: 'Editing suggestions',
      category: 'analysis',
      description: 'Give rule-based suggestions from the real project state: missing subtitles, long clips, unaligned cuts, wrong aspect ratio.',
      tags: ['saran', 'suggestions', 'saran editing'],
      parameters: {
        goal: {
          type: 'enum',
          values: ['general', 'engagement', 'cinematic', 'social'],
          description: 'What the suggestions should aim for.',
          default: 'general',
        },
      },
      input: { requires: ['project', 'timeline'], description: 'A loaded project.' },
      output: { describes: 'A list of suggestions with reasons.', fields: ['suggestions'] },
      examples: [{ utterance: 'Ada saran buat video ini?', params: {} }],
      instructions: 'Use when the user asks for ideas or feedback. Every suggestion cites a measured fact.',
      permissions: ['project:read'],
    },
    async (context) => {
      const { project } = context;
      const clips = allClips(project);
      const duration = projectDuration(project);
      const suggestions: Array<{ action: string; skillId: string; reason: string }> = [];
      if (project.subtitles.cues.length === 0) {
        suggestions.push({
          action: 'Tambahkan subtitle otomatis.',
          skillId: 'subtitle.automatic',
          reason: 'Belum ada subtitle, padahal mayoritas penonton menonton tanpa suara.',
        });
      }
      const longClips = clips.filter((clip) => clip.duration > 20);
      if (longClips.length > 0) {
        suggestions.push({
          action: 'Potong klip yang lebih dari 20 detik.',
          skillId: 'video.split',
          reason: `${longClips.length} klip lebih dari 20 detik; potongan pendek menjaga perhatian.`,
        });
      }
      if (project.beats.length > 0 && clips.every((clip) => Math.abs(clip.start % (60 / 120)) > 0.02)) {
        suggestions.push({
          action: 'Samakan potongan dengan beat musik.',
          skillId: 'audio.beat_sync',
          reason: 'Beat sudah terdeteksi, tetapi potongan belum menempel ke beat.',
        });
      }
      if (project.beats.length === 0) {
        suggestions.push({
          action: 'Deteksi beat musik untuk sinkronisasi cut.',
          skillId: 'audio.beat_detect',
          reason: 'Belum ada data beat pada project.',
        });
      }
      if (context.params.goal === 'social' && project.settings.height > project.settings.width) {
        suggestions.push({
          action: 'Video sudah vertikal, tambahkan safe area.',
          skillId: 'social.tiktok',
          reason: 'Frame vertikal cocok untuk TikTok, Reels dan Shorts.',
        });
      }
      if (context.params.goal === 'cinematic' && !project.appliedPresets.includes('cinematic')) {
        suggestions.push({
          action: 'Pakai gaya cinematic.',
          skillId: 'video.cinematic_edit',
          reason: 'Belum ada grade cinematic pada project ini.',
        });
      }
      if (duration > 180 && context.params.goal === 'engagement') {
        suggestions.push({
          action: 'Persingkat video di bawah 3 menit.',
          skillId: 'video.trim',
          reason: `Durasi sekarang ${zFill(duration)}s.`,
        });
      }
      if (clips.some((clip) => clip.transitionIn === undefined && clip.transitionOut === undefined) && clips.length > 1) {
        suggestions.push({
          action: 'Tambahkan transisi antar klip.',
          skillId: 'video.transition',
          reason: 'Ada perpindahan klip tanpa transisi.',
        });
      }
      return {
        summary: suggestions.length === 0 ? 'Project ini sudah rapi; belum ada saran baru.' : `${suggestions.length} saran editing berdasarkan isi project.`,
        data: { suggestions, measured: { duration: round(duration), clips: clips.length } },
      };
    },
  ),

  defineSkill(
    {
      id: 'analysis.beats',
      name: 'Beat report',
      category: 'analysis',
      description: 'Report detected beats and the current tempo of the project.',
      tags: ['beat', 'bpm', 'musik'],
      parameters: {},
      input: { requires: ['project'], description: 'A loaded project.' },
      output: { describes: 'Beat markers and tempo.', fields: ['beatCount', 'bpm', 'beats'] },
      examples: [{ utterance: 'Beat musiknya di mana saja?', params: {} }],
      instructions: 'Use when the user asks about beat data.',
      permissions: ['project:read'],
    },
    async (context) => {
      const beats = context.project.beats;
      const bpm = beats.length > 1 ? round(60 / (beats[1]!.time - beats[0]!.time), 1) : 0;
      return {
        summary: beats.length === 0 ? 'Belum ada beat terdeteksi.' : `${beats.length} beat terdeteksi, sekitar ${bpm} BPM.`,
        data: { beatCount: beats.length, bpm, beats: beats.slice(0, 200) },
      };
    },
  ),

  defineSkill(
    {
      id: 'analysis.track_stats',
      name: 'Track statistics',
      category: 'analysis',
      description: 'Report per-track length, clip count and lock state.',
      tags: ['track', 'statistik'],
      parameters: {},
      input: { requires: ['project', 'timeline'], description: 'A loaded project.' },
      output: { describes: 'Per-track statistics.', fields: ['tracks'] },
      examples: [{ utterance: 'Track mana yang paling panjang?', params: {} }],
      instructions: 'Use when the user asks about tracks.',
      permissions: ['project:read'],
    },
    async (context) => {
      const tracks = context.project.tracks.map((track) => ({
        id: track.id,
        name: track.name,
        kind: track.kind,
        clips: track.clips.length,
        duration: round(trackDuration(track)),
        locked: track.locked,
      }));
      return {
        summary: `${tracks.length} track: ${tracks.map((track) => `${track.name} (${zFill(track.duration)}s)`).join(', ')}.`,
        data: { tracks },
      };
    },
  ),
];
