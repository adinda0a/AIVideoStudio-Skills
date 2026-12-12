export type {
  AnimationPlan,
  AudioPlan,
  CameraAngle,
  CameraMovement,
  CameraPlan,
  Character,
  CharacterAppearance,
  CharacterRole,
  CharacterState,
  CharacterVoiceProfile,
  CinematographyPlan,
  ColorPalette,
  DialogueLine,
  DialogueTiming,
  ExportPlan,
  FilmGenre,
  FilmProject,
  FilmStage,
  LightingDesign,
  LipSyncCue,
  MusicCue,
  QualityIssue,
  QualityReport,
  Scene,
  SceneGenerationPlan,
  SceneGenerationRecord,
  SceneState,
  Script,
  ScriptScene,
  Shot,
  ShotSize,
  SoundCue,
  Story,
  StoryBeat,
  VoiceAssignment,
} from './types.js';
export { FILM_STAGES } from './types.js';
export { FilmError } from './errors.js';
export type { FilmErrorCode } from './errors.js';
export { STYLE_PRESETS, STYLE_IDS, stylePreset } from './styles.js';
export type { StylePreset } from './styles.js';
export {
  CAMERA_ANGLES,
  CAMERA_MOVEMENTS,
  LENS_MM,
  SHOT_SIZES,
  angleFor,
  buildCinematographyPlan,
  cameraForShot,
  cameraPromptBlock,
  depthOfFieldFor,
  focusFor,
  lightingFor,
  movementFor,
  paletteFor,
  shotPurpose,
} from './cinematography.js';
export {
  applyAppearanceChange,
  characterPromptBlock,
  characterSheet,
  consistencyIssues,
  createCharacter,
  duplicateCharacters,
  initialState,
  validateAppearanceChange,
} from './characters.js';
export type { AppearanceChange } from './types.js';
export { generateStory, inferGenre, scenesForDuration } from './story.js';
export type { StoryOptions, StoryResult } from './story.js';
export { checkScriptContinuity, reviseDialogueLine, writeScript } from './script.js';
export type { ContinuityIssue, RevisedLine } from './script.js';
export {
  buildStoryboard,
  buildVisualPrompt,
  distributeDialogue,
  negativePromptFor,
  scenePrompts,
  shotCount,
  shotSizeFor,
  storyboardDuration,
} from './storyboard.js';
export type { ScenePrompt, StoryboardOptions } from './storyboard.js';
export {
  buildAnimationPlan,
  buildLipSync,
  checkMotionContinuity,
  estimateSpeechSeconds,
  expressionFor,
  motionFor,
  textToVisemes,
} from './animation.js';
export {
  castVoices,
  dialogueTotal,
  planAudio,
  recastVoice,
  timingIssues,
} from './audio.js';
export type { AudioPlanInput } from './audio.js';
export { generateVoiceLine, localLipSync, proposeVoiceCasting, transcribeMedia } from './voice.js';
export type { VoiceRequest } from './voice.js';
export { buildTokusatsuDesign, tokusatsuPromptBlock, transformationDuration } from './tokusatsu.js';
export type { TokusatsuDesign, TokusatsuInput } from './tokusatsu.js';
export { buildShotPlan, generateScenes, generationSummary, plannedDuration, planSceneGeneration } from './sceneGen.js';
export type { SceneGenOptions, SceneGenResult } from './sceneGen.js';
export { blockingIssues, qualitySummary, reviewFilm } from './quality.js';
export {
  FilmProjectStore,
  FilmStudio,
  allScenesGenerated,
  createFilmProject,
  nextStage,
  previousStage,
} from './pipeline.js';
export type {
  AdvanceOptions,
  ChangeCameraInput,
  ChangeCostumeInput,
  CreateFilmInput,
  FilmStudioOptions,
  ReviseDialogueInput,
} from './pipeline.js';
export { createRng, hashSeed } from './random.js';
