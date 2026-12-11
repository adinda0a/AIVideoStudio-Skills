/**
 * Timeline data model.
 *
 * This is the single source of truth for an edit session. The Android app
 * holds the same shape (see android/.../SkillModels.kt) and renders it with
 * Media3 Transformer. All numbers are seconds unless stated otherwise.
 */

export const PROJECT_SCHEMA_VERSION = 1;

export interface MediaAsset {
  id: string;
  uri: string;
  kind: 'video' | 'audio' | 'image';
  duration: number;
  width?: number;
  height?: number;
  hasAudio?: boolean;
  label?: string;
}

export interface CropRect {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface ClipTransform {
  positionX: number;
  positionY: number;
  scaleX: number;
  scaleY: number;
  rotation: number;
  flipH: boolean;
  flipV: boolean;
  crop: CropRect;
}

export interface ColorAdjustments {
  /** -1..1, 0 = unchanged. */
  brightness: number;
  /** -1..1, 0 = unchanged. */
  contrast: number;
  /** -1..1, 0 = unchanged. */
  saturation: number;
  /** -1..1, negative = cooler, positive = warmer. */
  temperature: number;
  /** -1..1. */
  exposure: number;
  /** 0.5..3, 1 = unchanged. */
  gamma: number;
}

export interface EffectInstance {
  id: string;
  type: string;
  params: Record<string, number | string | boolean>;
  enabled: boolean;
}

export type EasingKind = 'linear' | 'ease-in' | 'ease-out' | 'ease-in-out';

export interface Keyframe {
  /** Seconds from the start of the clip. */
  time: number;
  property: 'opacity' | 'scale' | 'positionX' | 'positionY' | 'rotation' | 'volume' | 'brightness';
  value: number;
  easing: EasingKind;
}

export interface TransitionSpec {
  type: string;
  duration: number;
  easing: EasingKind;
}

export interface MaskSpec {
  type: 'rectangle' | 'ellipse' | 'linear';
  feather: number;
  inverted: boolean;
  bounds: { x: number; y: number; width: number; height: number };
}

export interface MotionTrackPoint {
  time: number;
  x: number;
  y: number;
  scale: number;
}

export interface MotionTracking {
  targetLabel: string;
  points: MotionTrackPoint[];
  smoothing: number;
}

export interface Clip {
  id: string;
  name: string;
  assetId: string;
  /** Timeline position of the first frame. */
  start: number;
  /** Length on the timeline. */
  duration: number;
  /** Offset inside the source asset. */
  inPoint: number;
  speed: number;
  reversed: boolean;
  preservePitch: boolean;
  volume: number;
  muted: boolean;
  opacity: number;
  transform: ClipTransform;
  color: ColorAdjustments;
  effects: EffectInstance[];
  transitionIn?: TransitionSpec;
  transitionOut?: TransitionSpec;
  keyframes: Keyframe[];
  mask?: MaskSpec;
  tracking?: MotionTracking;
}

export type TrackKind = 'video' | 'audio' | 'overlay' | 'text';

export interface Track {
  id: string;
  name: string;
  kind: TrackKind;
  locked: boolean;
  muted: boolean;
  clips: Clip[];
}

export interface SubtitleStyle {
  fontFamily: string;
  fontSize: number;
  color: string;
  background: string;
  position: 'bottom' | 'center' | 'top';
  animation?: {
    type: 'none' | 'fade' | 'pop' | 'slide' | 'typewriter';
    duration: number;
    direction?: 'up' | 'down' | 'left' | 'right';
  };
}

export interface SubtitleCue {
  id: string;
  start: number;
  end: number;
  text: string;
  language: string;
  style: SubtitleStyle;
}

export interface SubtitleTrack {
  language: string;
  cues: SubtitleCue[];
}

export interface BeatMarker {
  time: number;
  strength: number;
}

export interface ProjectSettings {
  width: number;
  height: number;
  fps: number;
  aspectRatio: string;
  colorSpace: string;
}

export interface Project {
  schemaVersion: number;
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  revision: number;
  settings: ProjectSettings;
  assets: MediaAsset[];
  tracks: Track[];
  subtitles: SubtitleTrack;
  beats: BeatMarker[];
  /** Names of preset styles already applied, so AI plans stay predictable. */
  appliedPresets: string[];
}

export const DEFAULT_SUBTITLE_STYLE: SubtitleStyle = {
  fontFamily: 'sans-serif',
  fontSize: 24,
  color: '#FFFFFF',
  background: '#00000099',
  position: 'bottom',
};

export function createProject(name = 'Untitled project', overrides: Partial<ProjectSettings> = {}): Project {
  const now = new Date().toISOString();
  return {
    schemaVersion: PROJECT_SCHEMA_VERSION,
    id: `proj-${Math.random().toString(36).slice(2, 10)}`,
    name,
    createdAt: now,
    updatedAt: now,
    revision: 1,
    settings: {
      width: 1920,
      height: 1080,
      fps: 30,
      aspectRatio: '16:9',
      colorSpace: 'sdr',
      ...overrides,
    },
    assets: [],
    tracks: [
      { id: 'track-video-1', name: 'Video 1', kind: 'video', locked: false, muted: false, clips: [] },
      { id: 'track-audio-1', name: 'Audio 1', kind: 'audio', locked: false, muted: false, clips: [] },
    ],
    subtitles: { language: 'id', cues: [] },
    beats: [],
    appliedPresets: [],
  };
}

export function createClip(assetId: string, start: number, duration: number, name = 'Clip'): Clip {
  return {
    id: `clip-${Math.random().toString(36).slice(2, 10)}`,
    name,
    assetId,
    start,
    duration,
    inPoint: 0,
    speed: 1,
    reversed: false,
    preservePitch: true,
    volume: 1,
    muted: false,
    opacity: 1,
    transform: {
      positionX: 0,
      positionY: 0,
      scaleX: 1,
      scaleY: 1,
      rotation: 0,
      flipH: false,
      flipV: false,
      crop: { top: 0, right: 0, bottom: 0, left: 0 },
    },
    color: { brightness: 0, contrast: 0, saturation: 0, temperature: 0, exposure: 0, gamma: 1 },
    effects: [],
    keyframes: [],
  };
}

/** Longest timeline position covered by a track. */
export function trackDuration(track: Track): number {
  return track.clips.reduce((max, clip) => Math.max(max, clip.start + clip.duration), 0);
}

/** Longest track in the project: the render duration. */
export function projectDuration(project: Project): number {
  return project.tracks.reduce((max, track) => Math.max(max, trackDuration(track)), 0);
}

export function allClips(project: Project): Clip[] {
  return project.tracks.flatMap((track) => track.clips);
}

export function findClip(project: Project, clipId: string): { track: Track; clip: Clip } | undefined {
  for (const track of project.tracks) {
    const clip = track.clips.find((candidate) => candidate.id === clipId);
    if (clip) return { track, clip };
  }
  return undefined;
}

export function findAsset(project: Project, assetId: string): MediaAsset | undefined {
  return project.assets.find((asset) => asset.id === assetId);
}

/** Stable fingerprint used to detect real changes. Ignores bookkeeping fields. */
export function projectFingerprint(project: Project): string {
  const clone = structuredClone(project);
  delete (clone as Partial<Project>).updatedAt;
  delete (clone as Partial<Project>).revision;
  return JSON.stringify(clone);
}

export function cloneProject(project: Project): Project {
  return structuredClone(project);
}

export function nextId(prefix: string): string {
  return `${prefix}-${Math.random().toString(36).slice(2, 10)}`;
}
