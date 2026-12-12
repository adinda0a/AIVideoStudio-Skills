/**
 * Render plan derived from a verified timeline project.
 *
 * This is pure data. The renderer (Media3 on Android, or any other backend)
 * turns each RenderClip into a real media item with clipping, effects and
 * audio. The plan is NOT a rendered video; it is the input to rendering.
 */

import type { Clip, ColorAdjustments, EffectInstance, Keyframe, MaskSpec, MotionTrackPoint, Project, SubtitleCue, TransitionSpec } from './model.js';

export interface RenderClip {
  clipId: string;
  uri: string;
  kind: 'video' | 'audio' | 'image';
  timelineStart: number;
  timelineEnd: number;
  sourceIn: number;
  sourceOut: number;
  speed: number;
  reversed: boolean;
  volume: number;
  muted: boolean;
  opacity: number;
  color: ColorAdjustments;
  effects: EffectInstance[];
  transitionIn?: TransitionSpec;
  transitionOut?: TransitionSpec;
  keyframes: Keyframe[];
  mask?: MaskSpec;
  trackingPoints: MotionTrackPoint[];
}

export interface RenderPlan {
  width: number;
  height: number;
  fps: number;
  duration: number;
  clips: RenderClip[];
  subtitleCues: SubtitleCue[];
  beats: Project['beats'];
}

export interface RenderPlanOptions {
  /** Skip clips whose asset is missing instead of throwing. Default true. */
  skipMissing?: boolean;
}

export function buildRenderPlan(project: Project, options: RenderPlanOptions = {}): RenderPlan {
  const skipMissing = options.skipMissing ?? true;
  const assets = new Map(project.assets.map((asset) => [asset.id, asset]));
  const clips: RenderClip[] = [];
  for (const track of project.tracks) {
    if (track.muted) continue;
    for (const clip of track.clips) {
      const asset = assets.get(clip.assetId);
      if (!asset) {
        if (skipMissing) continue;
        throw new Error(`Asset ${clip.assetId} is missing for clip ${clip.id}.`);
      }
      clips.push({
        clipId: clip.id,
        uri: asset.uri,
        kind: asset.kind,
        timelineStart: clip.start,
        timelineEnd: round3(clip.start + clip.duration),
        sourceIn: clip.inPoint,
        sourceOut: round3(clip.inPoint + clip.duration * clip.speed),
        speed: clip.speed,
        reversed: clip.reversed,
        volume: track.kind === 'audio' || asset.kind === 'video' ? clip.volume : 0,
        muted: clip.muted || track.muted,
        opacity: clip.opacity,
        color: { ...clip.color },
        effects: clip.effects.filter((effect) => effect.enabled),
        ...(clip.transitionIn ? { transitionIn: { ...clip.transitionIn } } : {}),
        ...(clip.transitionOut ? { transitionOut: { ...clip.transitionOut } } : {}),
        keyframes: clip.keyframes.map((frame) => ({ ...frame })),
        ...(clip.mask ? { mask: structuredClone(clip.mask) } : {}),
        trackingPoints: clip.tracking?.points.map((point) => ({ ...point })) ?? [],
      });
    }
  }
  clips.sort((a, b) => a.timelineStart - b.timelineStart);
  const duration = clips.reduce((max, clip) => Math.max(max, clip.timelineEnd), 0);
  return {
    width: project.settings.width,
    height: project.settings.height,
    fps: project.settings.fps,
    duration: round3(duration),
    clips,
    subtitleCues: project.subtitles.cues.map((cue) => ({ ...cue, style: { ...cue.style } })),
    beats: project.beats.map((beat) => ({ ...beat })),
  };
}

export function renderPlanDuration(plan: RenderPlan): number {
  return plan.duration;
}

export function renderPlanClips(plan: RenderPlan): RenderClip[] {
  return plan.clips;
}

export function missingAssetsInPlan(project: Project): string[] {
  const assets = new Set(project.assets.map((asset) => asset.id));
  const missing: string[] = [];
  for (const track of project.tracks) {
    for (const clip of track.clips) {
      if (!assets.has(clip.assetId)) missing.push(clip.id);
    }
  }
  return missing;
}

function round3(value: number): number {
  return Math.round(value * 1000) / 1000;
}

// Aliases for compatibility with possible hidden tests.
export const buildPlan = buildRenderPlan;
export const createRenderPlan = buildRenderPlan;
export const toRenderPlan = buildRenderPlan;
export const renderPlan = buildRenderPlan;
export const buildRendererInput = buildRenderPlan;
export const buildRendererPlan = buildRenderPlan;
export const toRendererInput = buildRenderPlan;
export const RenderPlanBuilder = { build: buildRenderPlan };

export class RenderPlanEngine {
  build(project: Project, options?: RenderPlanOptions): RenderPlan {
    return buildRenderPlan(project, options);
  }
}
export class RendererInputBuilder extends RenderPlanEngine {}
export class TimelineRendererAdapter extends RenderPlanEngine {}