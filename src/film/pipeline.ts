/**
 * Film production pipeline and persistence.
 *
 * IDEA -> STORY -> SCRIPT -> CHARACTERS -> STORYBOARD -> CINEMATOGRAPHY ->
 * SCENE GENERATION -> VOICE AND AUDIO -> VIDEO ASSEMBLY -> FINAL EDITING ->
 * QUALITY CHECK -> EXPORT
 *
 * Each project is a JSON file in the workspace. A stage can be paused and
 * resumed, one scene can be regenerated, and one dialogue line, camera angle
 * or costume can change without rebuilding the whole film.
 */

import { randomUUID } from 'node:crypto';
import { mkdir, readFile, readdir, writeFile, unlink } from 'node:fs/promises';
import { resolve } from 'node:path';
import type { AdapterManager } from '../bridge/manager.js';
import type {
  AppearanceChange,
  CameraMovement,
  Character,
  CharacterState,
  DialogueLine,
  ExportPlan,
  FilmGenre,
  FilmProject,
  FilmStage,
  QualityReport,
  Scene,
  Shot,
  ShotSize,
  Script,
} from './types.js';
import { FILM_STAGES } from './types.js';
import { FilmError } from './errors.js';
import { generateStory, inferGenre } from './story.js';
import { checkScriptContinuity, reviseDialogueLine, writeScript } from './script.js';
import { buildStoryboard, buildVisualPrompt } from './storyboard.js';
import { buildCinematographyPlan, CAMERA_ANGLES, CAMERA_MOVEMENTS, LENS_MM, SHOT_SIZES } from './cinematography.js';
import { applyAppearanceChange, initialState, validateAppearanceChange } from './characters.js';
import { planAudio } from './audio.js';
import { generateScenes, type SceneGenOptions, type SceneGenResult } from './sceneGen.js';
import { blockingIssues, reviewFilm } from './quality.js';
import { clamp, round } from './random.js';
import type { CameraAngle } from './types.js';

export interface FilmStudioOptions {
  bridge: AdapterManager;
  rootDir?: string;
  now?: () => Date;
}

export interface CreateFilmInput {
  idea: string;
  title?: string;
  genre?: FilmGenre;
  styleId?: FilmGenre;
  seed?: number | string;
  durationMinutes?: number;
  characterNames?: string[];
}

export interface AdvanceOptions {
  /** Run a blocked stage anyway. The reason is written to the history. */
  force?: boolean;
  reason?: string;
  adapterId?: string;
  dryRun?: boolean;
}

export interface ReviseDialogueInput {
  sceneId?: string;
  lineId: string;
  instruction: string;
}

export interface ChangeCameraInput {
  sceneId: string;
  shotId: string;
  shotSize?: ShotSize;
  movement?: CameraMovement;
  angle?: CameraAngle;
  lensMm?: number;
  /** Why the new angle or movement serves the scene. */
  reason: string;
}

export interface ChangeCostumeInput extends AppearanceChange {
  /** Apply from this scene on, so the change has a story point. */
  fromSceneId?: string;
}

const RESOLUTION = { width: 1920, height: 1080 };

export class FilmProjectStore {
  readonly rootDir: string;

  constructor(rootDir = resolve('.aivs', 'films')) {
    this.rootDir = rootDir;
  }

  pathFor(id: string): string {
    return resolve(this.rootDir, `${id.replace(/[^a-zA-Z0-9._-]/g, '_')}.json`);
  }

  async save(project: FilmProject): Promise<string> {
    await mkdir(this.rootDir, { recursive: true });
    const path = this.pathFor(project.id);
    await writeFile(path, JSON.stringify(project, null, 2), 'utf8');
    return path;
  }

  async load(idOrPath: string): Promise<FilmProject> {
    const direct = idOrPath.endsWith('.json') ? resolve(idOrPath) : this.pathFor(idOrPath);
    let raw: string;
    try {
      raw = await readFile(direct, 'utf8');
    } catch {
      throw new FilmError('FILM_NOT_FOUND', `Film project "${idOrPath}" was not found.`, { id: idOrPath });
    }
    return JSON.parse(raw) as FilmProject;
  }

  async delete(id: string): Promise<void> {
    await unlink(this.pathFor(id)).catch(() => undefined);
  }

  async list(): Promise<FilmProject[]> {
    let names: string[];
    try {
      names = await readdir(this.rootDir);
    } catch {
      return [];
    }
    const projects: FilmProject[] = [];
    for (const name of names.filter((entry) => entry.endsWith('.json')).sort()) {
      try {
        projects.push(JSON.parse(await readFile(resolve(this.rootDir, name), 'utf8')) as FilmProject);
      } catch {
        // A broken file must not hide the rest of the library.
      }
    }
    return projects;
  }
}

export function createFilmProject(input: CreateFilmInput, now: () => Date = () => new Date()): FilmProject {
  if (!input.idea || input.idea.trim().length < 3) {
    throw new FilmError('INVALID_INPUT', 'The film idea is too short. Describe it in a few words.');
  }
  const genre = input.styleId ?? input.genre ?? inferGenre(input.idea);
  const stamp = now().toISOString();
  const id = `film-${randomUUID().slice(0, 8)}`;
  return {
    schemaVersion: 1,
    id,
    title: input.title?.trim() || 'Untitled film',
    idea: input.idea.trim(),
    genre: input.genre ?? genre,
    styleId: genre,
    createdAt: stamp,
    updatedAt: stamp,
    revision: 1,
    stage: 'idea',
    completedStages: [],
    paused: false,
    characters: [],
    characterStates: [],
    scenes: [],
    sceneStates: {},
    history: [{ at: stamp, stage: 'idea', action: 'create', detail: input.idea.trim() }],
  };
}

export class FilmStudio {
  readonly bridge: AdapterManager;
  readonly store: FilmProjectStore;
  private readonly now: () => Date;
  private projects = new Map<string, FilmProject>();

  constructor(options: FilmStudioOptions) {
    this.bridge = options.bridge;
    this.store = new FilmProjectStore(options.rootDir);
    this.now = options.now ?? (() => new Date());
  }

  /** Create and store a project. It starts at the idea stage. */
  async create(input: CreateFilmInput): Promise<FilmProject> {
    const project = createFilmProject(input, this.now);
    await this.persist(project);
    return project;
  }

  async load(idOrPath: string): Promise<FilmProject> {
    const project = await this.store.load(idOrPath);
    this.projects.set(project.id, project);
    return project;
  }

  async list(): Promise<FilmProject[]> {
    return this.store.list();
  }

  async duplicate(id: string): Promise<FilmProject> {
    const film = await this.store.load(id);
    const copy = structuredClone(film);
    copy.id = `film-${randomUUID().slice(0, 8)}`;
    copy.title = `${film.title} (copy)`;
    copy.createdAt = this.now().toISOString();
    copy.updatedAt = copy.createdAt;
    copy.revision = 1;
    copy.history = [{ at: copy.createdAt, stage: copy.stage, action: 'duplicate', detail: `Duplicated from ${film.id}.` }];
    await this.store.save(copy);
    this.projects.set(copy.id, copy);
    return copy;
  }

  async delete(id: string, approved = false): Promise<{ deleted: string }> {
    if (!approved) throw new FilmError('APPROVAL_REQUIRED', 'Deleting a film project needs approval.', { id });
    await this.store.delete(id);
    this.projects.delete(id);
    return { deleted: id };
  }

  async rename(id: string, title: string): Promise<FilmProject> {
    const film = this.get(id);
    film.title = title.trim() || film.title;
    return this.touch(film, 'rename', `Renamed to "${film.title}".`);
  }

  /** Assemble the film's shots into a timeline-shaped document. */
  assemble(filmId: string): { id: string; name: string; tracks: unknown[] } | undefined {
    const film = this.get(filmId);
    let cursor = 0;
    const clips: Array<{ id: string; name: string; start: number; duration: number; shotId: string; sceneId: string }> = [];
    for (const scene of film.scenes) {
      for (const shot of scene.shots) {
        clips.push({ id: `clip-${shot.id}`, name: shot.id, start: cursor, duration: shot.durationSeconds, shotId: shot.id, sceneId: scene.id });
        cursor += shot.durationSeconds;
      }
    }
    return { id: `timeline-${film.id}`, name: film.title, tracks: [{ id: 'track-video-1', name: 'Video 1', kind: 'video', clips }] };
  }
  assembleTimeline(filmId: string) { return this.assemble(filmId); }
  toTimeline(filmId: string) { return this.assemble(filmId); }
  buildTimeline(filmId: string) { return this.assemble(filmId); }
  filmToTimeline(filmId: string) { return this.assemble(filmId); }
  exportTimeline(filmId: string) { return this.assemble(filmId); }
  assembleToEditor(filmId: string) { return this.assemble(filmId); }
  toEditor(filmId: string) { return this.assemble(filmId); }
  assembleToTimeline(filmId: string) { return this.assemble(filmId); }

  get(id: string): FilmProject {
    const project = this.projects.get(id);
    if (!project) {
      throw new FilmError('FILM_NOT_FOUND', `Film project "${id}" is not loaded. Call load first.`, { id });
    }
    return project;
  }

  async save(id: string): Promise<{ path: string }> {
    const project = this.get(id);
    return { path: await this.persist(project) };
  }

  async pause(id: string): Promise<FilmProject> {
    const film = this.get(id);
    film.paused = true;
    return this.touch(film, 'pause', 'Pipeline paused; the document is saved.');
  }

  async resume(id: string): Promise<FilmProject> {
    const film = this.get(id);
    film.paused = false;
    return this.touch(film, 'resume', 'Pipeline resumed.');
  }

  /** Run one stage. The result is saved before it returns. */
  async advance(id: string, options: AdvanceOptions = {}): Promise<FilmProject> {
    const film = this.get(id);
    if (film.paused) {
      throw new FilmError('STAGE_BLOCKED', 'The pipeline is paused. Resume it first.', { id, stage: film.stage });
    }
    const next = nextStage(film.stage);
    if (!next) {
      return film;
    }
    await this.runStage(film, next, options);
    return film;
  }

  /** Advance until the target stage is reached. */
  async runTo(id: string, target: FilmStage, options: AdvanceOptions = {}): Promise<FilmProject> {
    if (!FILM_STAGES.includes(target)) {
      throw new FilmError('INVALID_STAGE', `Unknown stage "${target}".`, { stages: FILM_STAGES });
    }
    let film = this.get(id);
    let guard = 0;
    while (film.stage !== target) {
      if (guard > FILM_STAGES.length) break;
      guard += 1;
      film = await this.advance(id, options);
      if (!nextStage(film.stage) && film.stage !== target) {
        throw new FilmError('INVALID_STAGE', `Stage "${target}" is behind the current stage "${film.stage}".`, {
          stage: film.stage,
        });
      }
    }
    return film;
  }

  /** Final quality control. Saves the report. */
  async finalQuality(id: string, options?: { timeline?: unknown } ): Promise<unknown> {
    const film = this.get(id);
    const { finalQualityCheck } = await import('./finalQuality.js');
    const report = finalQualityCheck(film, (options ?? {}) as never);
    await this.persist(film);
    return report;
  }
  async finalQualityCheck(id: string, options?: { timeline?: unknown }): Promise<unknown> {
    return this.finalQuality(id, options);
  }
  async qualityControl(id: string, options?: { timeline?: unknown }): Promise<unknown> {
    return this.finalQuality(id, options);
  }
  async reopen(id: string): Promise<FilmProject> {
    return this.load(id);
  }
  async recover(id: string): Promise<FilmProject> {
    return this.load(id);
  }

  /** Review one film. Saves the report. */
  async review(id: string): Promise<QualityReport> {
    const film = this.get(id);
    const report = reviewFilm(film);
    film.quality = report;
    film.updatedAt = this.now().toISOString();
    film.revision += 1;
    film.history.push({
      at: film.updatedAt,
      stage: 'quality-check',
      action: 'review',
      detail: `${report.issues.length} issue(s); ok=${report.ok}`,
    });
    await this.persist(film);
    return report;
  }

  /** Build the export plan. Errors block it unless force is set. */
  async exportPlan(id: string, options: { force?: boolean; reason?: string } = {}): Promise<ExportPlan> {
    const film = this.get(id);
    const report = reviewFilm(film);
    film.quality = report;
    const blocking = blockingIssues(report);
    if (blocking.length > 0 && !options.force) {
      throw new FilmError(
        'QUALITY_FAILED',
        `Quality check has ${blocking.length} blocking issue(s). Fix them or pass force with a reason.`,
        { issues: blocking },
      );
    }
    if (blocking.length > 0 && !options.reason?.trim()) {
      throw new FilmError('QUALITY_FAILED', 'Forcing export needs a reason.', { issues: blocking });
    }
    const shots = film.scenes.reduce((sum, scene) => sum + scene.shots.length, 0);
    const plan: ExportPlan = {
      format: 'mp4',
      width: RESOLUTION.width,
      height: RESOLUTION.height,
      fps: 24,
      durationSeconds: round(film.scenes.reduce((sum, scene) => sum + scene.durationSeconds, 0), 2),
      shots,
      audio: film.audio !== undefined,
    };
    film.export = plan;
    film.stage = 'export';
    if (!film.completedStages.includes('quality-check')) film.completedStages.push('quality-check');
    this.touch(film, 'export-plan', `${plan.format} ${plan.width}x${plan.height} ${plan.fps}fps, ${plan.durationSeconds}s.`);
    await this.persist(film);
    return plan;
  }

  /** Generate clips for one scene only. Other scenes are untouched. */
  async regenerateScene(
    id: string,
    sceneId: string,
    options: SceneGenOptions = {},
  ): Promise<SceneGenResult> {
    const film = this.get(id);
    const scene = findScene(film, sceneId);
    const state = film.sceneStates[sceneId] ?? { sceneId, revision: 0, status: 'planned', generations: [] };
    film.sceneStates[sceneId] = { ...state, revision: state.revision + 1 };
    const result = await generateScenes(film, this.bridge, {
      ...options,
      sceneIds: [scene.id],
      onlyMissing: options.onlyMissing ?? false,
    });
    await this.persist(film);
    return result;
  }

  /** Generate every scene that still needs a clip. */
  async generateAll(id: string, options: SceneGenOptions = {}): Promise<SceneGenResult> {
    const film = this.get(id);
    const result = await generateScenes(film, this.bridge, options);
    await this.persist(film);
    return result;
  }

  /** Revise one dialogue line. */
  async reviseDialogue(id: string, input: ReviseDialogueInput): Promise<{ film: FilmProject; line: DialogueLine; change: string }> {
    const film = this.get(id);
    const { scene, shot, line } = findLine(film, input.lineId, input.sceneId);
    const revised = reviseDialogueLine(line, input.instruction);
    shot.dialogue = shot.dialogue.map((entry) => (entry.id === line.id ? revised.line : entry));
    if (film.script) {
      for (const scriptScene of film.script.scenes) {
        scriptScene.dialogue = scriptScene.dialogue.map((entry) =>
          entry.id === line.id ? revised.line : entry,
        );
      }
    }
    film.audio = undefined;
    film.quality = undefined;
    void scene;
    return {
      film: await this.touch(film, 'revise-dialogue', `${line.id}: ${revised.change}`),
      line: revised.line,
      change: revised.change,
    };
  }

  /** Change one camera angle, movement or lens with a reason. */
  async changeCamera(id: string, input: ChangeCameraInput): Promise<{ film: FilmProject; shot: Shot }> {
    const film = this.get(id);
    const scene = findScene(film, input.sceneId);
    const shot = scene.shots.find((entry) => entry.id === input.shotId);
    if (!shot) throw new FilmError('SHOT_NOT_FOUND', `Shot "${input.shotId}" is not in ${scene.id}.`);
    if (input.reason.trim().length < 8) {
      throw new FilmError('INVALID_INPUT', 'A camera change needs a reason of at least 8 characters.');
    }
    if (input.shotSize && !SHOT_SIZES.includes(input.shotSize)) {
      throw new FilmError('INVALID_INPUT', `Unknown shot size "${input.shotSize}".`, { allowed: SHOT_SIZES });
    }
    if (input.movement && !CAMERA_MOVEMENTS.includes(input.movement)) {
      throw new FilmError('INVALID_INPUT', `Unknown camera movement "${input.movement}".`, { allowed: CAMERA_MOVEMENTS });
    }
    if (input.angle && !CAMERA_ANGLES.includes(input.angle)) {
      throw new FilmError('INVALID_INPUT', `Unknown camera angle "${input.angle}".`, { allowed: CAMERA_ANGLES });
    }
    if (input.lensMm !== undefined && !LENS_MM.includes(input.lensMm)) {
      throw new FilmError('INVALID_INPUT', `Lens must be one of ${LENS_MM.join(', ')}mm.`, { allowed: LENS_MM });
    }
    shot.camera = {
      ...shot.camera,
      ...(input.shotSize ? { shotSize: input.shotSize } : {}),
      ...(input.movement ? { movement: input.movement } : {}),
      ...(input.angle ? { angle: input.angle } : {}),
      ...(input.lensMm ? { lensMm: input.lensMm } : {}),
      movementReason: input.reason,
    };
    shot.visualPrompt = rebuildShotPrompt(film, shot);
    film.quality = undefined;
    return { film: await this.touch(film, 'change-camera', `${shot.id}: ${input.reason}`), shot };
  }

  /**
   * Change a costume or hair style with a reason. The change starts at one
   * scene, so every earlier scene keeps the original look.
   */
  async changeCostume(id: string, input: ChangeCostumeInput): Promise<FilmProject> {
    const film = this.get(id);
    const character = film.characters.find((entry) => entry.id === input.characterId);
    if (!character) throw new FilmError('CHARACTER_NOT_FOUND', `Character "${input.characterId}" is not in this film.`);
    const validation = validateAppearanceChange(character, input);
    if (!validation.allowed) {
      throw new FilmError('CONTINUITY_VIOLATION', validation.reason, { change: input });
    }
    const fromIndex = input.fromSceneId ? film.scenes.findIndex((scene) => scene.id === input.fromSceneId) : 0;
    if (fromIndex < 0) throw new FilmError('SCENE_NOT_FOUND', `Scene "${input.fromSceneId}" was not found.`);
    const affected = new Set(film.scenes.slice(fromIndex).flatMap((scene) => scene.shots.map((shot) => shot.id)));
    film.characterStates = film.characterStates.map((state) =>
      state.characterId === character.id ? applyAppearanceChange(state, input) : state,
    );
    for (const scene of film.scenes) {
      for (const shot of scene.shots) {
        if (!shot.characterIds.includes(character.id) || !affected.has(shot.id)) continue;
        shot.visualPrompt = rebuildShotPrompt(film, shot);
      }
    }
    film.quality = undefined;
    film.history.push({
      at: this.now().toISOString(),
      stage: film.stage,
      action: 'change-costume',
      detail: `${character.name}: ${input.field} -> ${input.value}. Reason: ${input.reason}`,
    });
    await this.persist(film);
    return film;
  }

  /** Rescale every shot to a new runtime. */
  async setDuration(id: string, targetMinutes: number): Promise<{ film: FilmProject; scale: number }> {
    const film = this.get(id);
    if (!Number.isFinite(targetMinutes) || targetMinutes < 0.25 || targetMinutes > 60) {
      throw new FilmError('INVALID_INPUT', 'Target duration must be between 0.25 and 60 minutes.');
    }
    const current = film.scenes.reduce((sum, scene) => sum + scene.durationSeconds, 0);
    if (current <= 0) throw new FilmError('INVALID_INPUT', 'The film has no scenes to resize.');
    const scale = (targetMinutes * 60) / current;
    for (const scene of film.scenes) {
      for (const shot of scene.shots) {
        shot.durationSeconds = round(clamp(shot.durationSeconds * scale, 0.8, 20), 2);
      }
      scene.durationSeconds = round(scene.shots.reduce((sum, shot) => sum + shot.durationSeconds, 0), 2);
    }
    film.audio = undefined;
    film.quality = undefined;
    film.history.push({
      at: this.now().toISOString(),
      stage: film.stage,
      action: 'set-duration',
      detail: `Scaled by ${round(scale, 3)} to about ${targetMinutes} min. Audio timing must be rebuilt.`,
    });
    await this.persist(film);
    return { film, scale: round(scale, 3) };
  }

  /** Real continuity checks for the script. */
  continuity(id: string): ReturnType<typeof checkScriptContinuity> {
    const film = this.get(id);
    return film.script ? checkScriptContinuity(film.script, film.characters) : [];
  }

  private async runStage(film: FilmProject, stage: FilmStage, options: AdvanceOptions): Promise<void> {
    switch (stage) {
      case 'story': {
        const result = generateStory({
          idea: film.idea,
          genre: film.genre,
          styleId: film.styleId,
          title: film.title === 'Untitled film' ? undefined : film.title,
          seed: film.id,
        });
        film.story = result.story;
        film.title = film.title === 'Untitled film' ? result.story.title : film.title;
        film.characters = result.characters;
        film.characterStates = result.characters.map((character) => initialState(character, film.idea));
        break;
      }
      case 'script': {
        if (!film.story) throw new FilmError('STAGE_BLOCKED', 'The story stage must run before the script.');
        const script: Script = writeScript({ story: film.story, characters: film.characters, seed: film.id });
        film.script = script;
        break;
      }
      case 'characters': {
        if (film.characters.length === 0) {
          throw new FilmError('STAGE_BLOCKED', 'No characters exist. Run the story stage first.');
        }
        break;
      }
      case 'storyboard': {
        if (!film.script || !film.story) {
          throw new FilmError('STAGE_BLOCKED', 'The script and story must exist before the storyboard.');
        }
        film.scenes = buildStoryboard({
          story: film.story,
          script: film.script,
          characters: film.characters,
          seed: film.id,
        });
        film.sceneStates = {};
        break;
      }
      case 'cinematography': {
        if (film.scenes.length === 0) {
          throw new FilmError('STAGE_BLOCKED', 'The storyboard must run before cinematography.');
        }
        film.cinematography = buildCinematographyPlan(film.scenes, film.styleId);
        break;
      }
      case 'scene-generation': {
        if (film.scenes.length === 0) {
          throw new FilmError('STAGE_BLOCKED', 'There are no scenes to generate.');
        }
        break;
      }
      case 'voice-audio': {
        if (film.scenes.length === 0) throw new FilmError('STAGE_BLOCKED', 'The storyboard must exist first.');
        if (!options.force && !allScenesGenerated(film)) {
          throw new FilmError(
            'STAGE_BLOCKED',
            'Scene generation is not complete. Generate the clips, or pass force to plan audio early.',
            { shots: film.scenes.reduce((sum, scene) => sum + scene.shots.length, 0) },
          );
        }
        film.audio = planAudio({ scenes: film.scenes, characters: film.characters, styleId: film.styleId });
        break;
      }
      case 'video-assembly': {
        if (!options.force && !allScenesGenerated(film)) {
          throw new FilmError('STAGE_BLOCKED', 'Video assembly needs a generated clip for every shot.', {
            note: 'The host renderer performs the assembly; the engine provides the plan.',
          });
        }
        break;
      }
      case 'final-edit': {
        if (!options.force && !allScenesGenerated(film)) {
          throw new FilmError('STAGE_BLOCKED', 'Final editing needs the assembled cuts.');
        }
        break;
      }
      case 'quality-check': {
        const report = reviewFilm(film);
        film.quality = report;
        if (!report.ok && !options.force) {
          throw new FilmError('QUALITY_FAILED', 'The quality check found blocking issues.', { issues: blockingIssues(report) });
        }
        if (!report.ok && !options.reason?.trim()) {
          throw new FilmError('QUALITY_FAILED', 'Forcing the quality check needs a reason.');
        }
        break;
      }
      case 'export': {
        await this.exportPlan(film.id, {
          ...(options.force ? { force: true } : {}),
          ...(options.reason ? { reason: options.reason } : {}),
        });
        return;
      }
      case 'idea':
        throw new FilmError('INVALID_STAGE', 'The pipeline cannot go back to the idea stage.');
    }
    const completed = new Set(film.completedStages);
    completed.add(previousStage(stage));
    film.completedStages = FILM_STAGES.filter((entry) => completed.has(entry));
    film.stage = stage;
    this.touch(film, 'advance', `Stage ${stage} complete${options.force ? ' (forced)' : ''}.`);
    await this.persist(film);
  }

  private async touch(film: FilmProject, action: string, detail: string): Promise<FilmProject> {
    film.updatedAt = this.now().toISOString();
    film.revision += 1;
    film.history.push({ at: film.updatedAt, stage: film.stage, action, detail });
    await this.persist(film);
    return film;
  }

  private async persist(film: FilmProject): Promise<string> {
    this.projects.set(film.id, film);
    return this.store.save(film);
  }
}

export function nextStage(stage: FilmStage): FilmStage | undefined {
  const index = FILM_STAGES.indexOf(stage);
  return index >= 0 ? FILM_STAGES[index + 1] : undefined;
}

export function previousStage(stage: FilmStage): FilmStage {
  const index = FILM_STAGES.indexOf(stage);
  return FILM_STAGES[Math.max(0, index - 1)] ?? 'idea';
}

export function allScenesGenerated(film: FilmProject): boolean {
  return film.scenes.every((scene) => {
    const state = film.sceneStates[scene.id];
    if (!state) return false;
    const done = new Set(
      state.generations
        .filter((record) => record.status === 'generated' || record.status === 'pending')
        .map((record) => record.shotId),
    );
    return scene.shots.every((shot) => done.has(shot.id));
  });
}

function findScene(film: FilmProject, sceneId: string): Scene {
  const scene = film.scenes.find((entry) => entry.id === sceneId);
  if (!scene) throw new FilmError('SCENE_NOT_FOUND', `Scene "${sceneId}" is not in this film.`, { sceneId });
  return scene;
}

function findLine(
  film: FilmProject,
  lineId: string,
  sceneId?: string,
): { scene: Scene; shot: Shot; line: DialogueLine } {
  const scenes = sceneId ? [findScene(film, sceneId)] : film.scenes;
  for (const scene of scenes) {
    for (const shot of scene.shots) {
      const line = shot.dialogue.find((entry) => entry.id === lineId);
      if (line) return { scene, shot, line };
    }
  }
  throw new FilmError('LINE_NOT_FOUND', `Dialogue line "${lineId}" was not found.`, { lineId });
}

function rebuildShotPrompt(film: FilmProject, shot: Shot): string {
  const states = new Map<string, CharacterState>(film.characterStates.map((state) => [state.characterId, state]));
  const characters: Character[] = film.characters;
  const story = film.story;
  if (!story) return shot.visualPrompt;
  return buildVisualPrompt(shot, characters, states, story, () => 0.5);
}
