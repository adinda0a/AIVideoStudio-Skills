/**
 * Film production types.
 *
 * A film project is a document that grows through the pipeline: idea, story,
 * script, characters, storyboard, cinematography, scene generation, audio,
 * assembly, editing, quality check, export. Every stage reads the previous
 * document and writes a new revision.
 */

import type { UniversalCommand, UniversalResult } from '../bridge/types.js';

export type StoryStructure =
  | 'three-act'
  | 'hero-journey'
  | 'episodic'
  | 'nonlinear'
  | 'short-film'
  | 'feature-film'
  | 'series-episode';

export type FilmGenre =
  | 'anime'
  | 'cinematic-anime'
  | 'tokusatsu'
  | 'superhero'
  | 'fantasy'
  | 'sci-fi'
  | 'adventure'
  | 'horror'
  | 'action'
  | 'drama'
  | 'animation-2d'
  | 'animation-3d'
  | 'realistic-cinematic';

export type FilmStage =
  | 'idea'
  | 'story'
  | 'script'
  | 'characters'
  | 'storyboard'
  | 'cinematography'
  | 'scene-generation'
  | 'voice-audio'
  | 'video-assembly'
  | 'final-edit'
  | 'quality-check'
  | 'export';

export const FILM_STAGES: FilmStage[] = [
  'idea',
  'story',
  'script',
  'characters',
  'storyboard',
  'cinematography',
  'scene-generation',
  'voice-audio',
  'video-assembly',
  'final-edit',
  'quality-check',
  'export',
];

export type ShotSize =
  | 'extreme-wide'
  | 'wide'
  | 'full'
  | 'medium'
  | 'close-up'
  | 'extreme-close-up'
  | 'over-the-shoulder'
  | 'point-of-view';

export type CameraMovement =
  | 'static'
  | 'pan'
  | 'tilt'
  | 'dolly-in'
  | 'dolly-out'
  | 'tracking'
  | 'orbit'
  | 'crane'
  | 'handheld'
  | 'steadicam'
  | 'zoom'
  | 'push-in'
  | 'pull-out';

export type CameraAngle =
  | 'eye-level'
  | 'low-angle'
  | 'high-angle'
  | 'bird-eye'
  | 'worm-eye'
  | 'dutch-angle'
  | 'shoulder-level';

export type DepthOfField = 'shallow' | 'medium' | 'deep';

export interface CameraPlan {
  shotSize: ShotSize;
  angle: CameraAngle;
  movement: CameraMovement;
  /** Why this movement fits the action. Never random. */
  movementReason: string;
  lensMm: number;
  depthOfField: DepthOfField;
  composition: string;
  focus: string;
  framing: string;
}

export interface LightingDesign {
  style: string;
  key: string;
  fill: string;
  backlight: string;
  colorTemperature: string;
  contrast: string;
  mood: string;
  practicals: string[];
}

export interface ColorPalette {
  name: string;
  colors: string[];
  saturation: string;
  contrast: string;
}

export interface CharacterAppearance {
  face: string;
  hair: string;
  costume: string;
  colors: string[];
  bodyType: string;
  uniqueMarks: string[];
}

export interface CharacterVoiceProfile {
  voiceId: string;
  gender: 'female' | 'male' | 'neutral';
  age: 'child' | 'young' | 'adult' | 'elder';
  pitch: 'low' | 'medium' | 'high';
  pace: 'slow' | 'medium' | 'fast';
  accent: string;
  emotionRange: string[];
}

export type CharacterRole = 'protagonist' | 'antagonist' | 'supporting' | 'extra';

export interface Character {
  id: string;
  name: string;
  role: CharacterRole;
  personality: string[];
  motivation: string;
  arc: string;
  appearance: CharacterAppearance;
  voice: CharacterVoiceProfile;
  referenceImages: string[];
  /** Traits that must not change between scenes without a story reason. */
  lockedTraits: string[];
  /** Appearance changes the story may use, for example "battle damage". */
  allowedAppearanceChanges: string[];
}

export interface CharacterState {
  characterId: string;
  costume: string;
  hair: string;
  injuries: string[];
  mood: string;
  location: string;
}

export interface AppearanceChange {
  characterId: string;
  field: 'costume' | 'hair' | 'face' | 'bodyType' | 'colors';
  value: string;
  /** A change without a story reason is refused. */
  reason: string;
  sceneId?: string;
}

export interface DialogueLine {
  id: string;
  characterId: string;
  text: string;
  emotion: string;
  /** What the character means but does not say. */
  subtext: string;
  pace: 'slow' | 'medium' | 'fast';
  parenthetical?: string;
}

export interface SoundCue {
  kind: 'ambience' | 'effect' | 'music' | 'silence';
  description: string;
  /** Seconds from the start of the shot. */
  atSeconds: number;
  durationSeconds: number;
}

export interface AnimationPlan {
  mode: '2d' | '3d';
  characterMotions: Array<{ characterId: string; motion: string; startSeconds: number; durationSeconds: number }>;
  expressions: Array<{ characterId: string; expression: string; intensity: number; atSeconds: number }>;
  lipSync: LipSyncCue[];
  sceneTransitions: string[];
  motionContinuity: string[];
}

export interface LipSyncCue {
  lineId: string;
  characterId: string;
  visemes: Array<{ atSeconds: number; viseme: string; durationSeconds: number }>;
}

export interface Shot {
  id: string;
  sceneId: string;
  index: number;
  characterIds: string[];
  environment: string;
  action: string;
  dialogue: DialogueLine[];
  narration: string;
  sound: SoundCue[];
  camera: CameraPlan;
  lighting: LightingDesign;
  palette: ColorPalette;
  durationSeconds: number;
  visualPrompt: string;
  negativePrompt: string;
  /** Id of the shot or scene this shot must match. */
  continuityReference: string;
  animation: AnimationPlan;
}

export interface Scene {
  id: string;
  index: number;
  title: string;
  summary: string;
  location: string;
  timeOfDay: string;
  mood: string;
  objective: string;
  conflict: string;
  outcome: string;
  characterIds: string[];
  durationSeconds: number;
  transitionIn: string;
  transitionOut: string;
  shots: Shot[];
}

export interface StoryBeat {
  id: string;
  act: 1 | 2 | 3;
  name: string;
  summary: string;
  emotion: string;
  turningPoint: boolean;
}

export interface Story {
  title: string;
  logline: string;
  premise: string;
  theme: string;
  tone: string;
  genre: FilmGenre;
  styleId: FilmGenre;
  structure: StoryStructure;
  beats: StoryBeat[];
  summary: string;
}

export interface ScriptScene {
  id: string;
  heading: string;
  action: string;
  dialogue: DialogueLine[];
  transition: string;
  durationSeconds: number;
}

export interface Script {
  title: string;
  logline: string;
  scenes: ScriptScene[];
}

export interface ShotCoverage {
  shotId: string;
  purpose: string;
  shotSize: ShotSize;
  movement: CameraMovement;
  reason: string;
}

export interface CinematographyPlan {
  sceneLook: Array<{
    sceneId: string;
    lighting: LightingDesign;
    palette: ColorPalette;
    lensSet: number[];
    coverage: ShotCoverage[];
  }>;
  rules: string[];
}

export type SceneGenerationStatus = 'planned' | 'generated' | 'pending' | 'failed' | 'skipped';

export interface SceneGenerationRecord {
  id: string;
  shotId: string;
  revision: number;
  status: SceneGenerationStatus;
  prompt: string;
  createdAt: string;
  adapterId?: string;
  result?: UniversalResult;
  error?: string;
  /** Saved asset id after download. */
  assetId?: string;
  /** Timeline clip id after insertion. */
  clipId?: string;
  /** Provider job id. */
  jobId?: string;
}

export interface SceneState {
  sceneId: string;
  revision: number;
  status: SceneGenerationStatus;
  generations: SceneGenerationRecord[];
}

export interface VoiceAssignment {
  characterId: string;
  voiceId: string;
  reason: string;
}

export interface DialogueTiming {
  lineId: string;
  sceneId: string;
  shotId: string;
  characterId: string;
  startSeconds: number;
  endSeconds: number;
  estimated: boolean;
}

export interface MusicCue {
  sceneId: string;
  style: string;
  startSeconds: number;
  durationSeconds: number;
  intensity: number;
}

export interface AudioPlan {
  voices: VoiceAssignment[];
  dialogueTiming: DialogueTiming[];
  music: MusicCue[];
  ambience: Array<{ sceneId: string; description: string }>;
  effects: Array<{ shotId: string; description: string }>;
  mix: { dialogueLufs: number; musicLufs: number; effectsLufs: number; masterLufs: number };
}

export type QualitySeverity = 'info' | 'warning' | 'error';

export interface QualityIssue {
  code: string;
  severity: QualitySeverity;
  message: string;
  sceneId?: string;
  shotId?: string;
}

export interface QualityReport {
  ok: boolean;
  issues: QualityIssue[];
  checkedAt: string;
}

export interface ExportPlan {
  format: string;
  width: number;
  height: number;
  fps: number;
  durationSeconds: number;
  shots: number;
  audio: boolean;
}

export interface FilmHistoryEntry {
  at: string;
  stage: FilmStage;
  action: string;
  detail: string;
}

export interface SceneGenerationPlan {
  shotId: string;
  sceneId: string;
  command: UniversalCommand;
  /** References that keep faces and locations stable. */
  referenceImages: string[];
  continuityReference: string;
}

export interface WorldSetting {
  location: string;
  architecture: string;
  landscape: string;
  weather: string;
  timeOfDay: string;
  lighting: string;
  color: string;
  props: string[];
  backgroundReferences: string[];
}

export interface DirectorPlanShot {
  id: string;
  sceneId: string;
  shotId?: string;
  index: number;
  purpose: string;
  objective: string;
  emotion: string;
  action: string;
  characters: string[];
  durationSeconds: number;
  camera: CameraPlan;
  lighting: LightingDesign;
  palette: ColorPalette;
  visualPrompt: string;
  continuityReference: string;
}

export interface DirectorPlan {
  id: string;
  filmId?: string;
  sceneId?: string;
  title?: string;
  summary: string;
  objective: string;
  emotion: string;
  intensity: number;
  previousSceneId?: string;
  nextSceneId?: string;
  shots: DirectorPlanShot[];
  createdAt: string;
  editable: boolean;
}

export interface ActionChoreographyStep {
  id: string;
  order: number;
  characterIds: string[];
  action: string;
  direction: string;
  position: string;
  interaction: string;
  cameraMovement: CameraMovement;
  durationSeconds: number;
}

export interface ActionChoreography {
  id: string;
  sceneId: string;
  shotId?: string;
  steps: ActionChoreographyStep[];
  transitions: string[];
  summary: string;
}

export type DirectorReviewStatus = 'PASS' | 'WARNING' | 'FAILED' | 'NEEDS_REVIEW';

export interface DirectorReviewIssue {
  code: string;
  severity: 'info' | 'warning' | 'error';
  message: string;
  sceneId?: string;
  shotId?: string;
  recommendation?: string;
}

export interface DirectorReviewReport {
  id: string;
  status: DirectorReviewStatus;
  ok: boolean;
  issues: DirectorReviewIssue[];
  recommendations: string[];
  checkedAt: string;
  stage?: FilmStage;
}

export interface WorldState {
  location: string;
  weather: string;
  timeOfDay: string;
  lighting: string;
  props: string[];
  conditions: string[];
}

export interface SceneContinuityReport {
  ok: boolean;
  issues: string[];
  sceneId?: string;
  previousSceneId?: string;
}

export interface CreativeSuggestion {
  id: string;
  kind: 'tension' | 'transition' | 'pacing' | 'angle' | 'reaction' | 'composition' | 'development';
  message: string;
  sceneId?: string;
  shotId?: string;
  requiresApproval: boolean;
}

export interface ExecutionRecord {
  id: string;
  filmId: string;
  sceneId?: string;
  shotId?: string;
  status: 'queued' | 'processing' | 'downloading' | 'completed' | 'failed' | 'pending';
  adapterId?: string;
  jobId?: string;
  assetId?: string;
  clipId?: string;
  error?: string;
  startedAt: string;
  finishedAt?: string;
}

export interface SceneRevisionRecord {
  id: string;
  filmId: string;
  sceneId: string;
  shotId?: string;
  instruction: string;
  changes: string[];
  createdAt: string;
  approved: boolean;
}

export interface FilmProject {
  schemaVersion: number;
  id: string;
  title: string;
  idea: string;
  genre: FilmGenre;
  styleId: FilmGenre;
  createdAt: string;
  updatedAt: string;
  revision: number;
  stage: FilmStage;
  completedStages: FilmStage[];
  paused: boolean;
  story?: Story;
  script?: Script;
  characters: Character[];
  characterStates: CharacterState[];
  scenes: Scene[];
  cinematography?: CinematographyPlan;
  sceneStates: Record<string, SceneState>;
  audio?: AudioPlan;
  quality?: QualityReport;
  export?: ExportPlan;
  world?: WorldSetting;
  worldState?: WorldState;
  directorPlans?: DirectorPlan[];
  choreographies?: ActionChoreography[];
  reviewReports?: DirectorReviewReport[];
  executionRecords?: ExecutionRecord[];
  revisionHistory?: SceneRevisionRecord[];
  history: FilmHistoryEntry[];
}
