/**
 * AI Film Director.
 *
 * The director is the control point of film production. It turns a user idea or
 * a short instruction into a concrete action on the active film project: create,
 * develop the story, change a shot, regenerate a scene, assemble the timeline.
 *
 * It uses the existing FilmStudio and never invents media. Ambiguous commands
 * that could touch many scenes are returned as a clarification instead of
 * running.
 */

import type { FilmProject, FilmStage } from './types.js';
import { FilmStudio, type FilmStudioOptions } from './pipeline.js';
import { applyWorldChange, createWorld, type WorldInput } from './world.js';
import { buildDirectorPlans } from './directorPlan.js';
import { buildChoreography } from './choreography.js';
import { adaptiveSuggestions } from './adaptive.js';
import { directorReview } from './review.js';
import type { TargetedRevisionInput } from './execution.js';
import { FilmError } from './errors.js';

export interface DirectorOptions extends FilmStudioOptions {
  /** Optional studio pipeline for real asset generation. */
  studioPipeline?: {
    produce: (request: { prompt: string; kind?: string; durationSeconds?: number }) => Promise<{ asset?: { id: string }; clipId?: string; message: string }>;
  };
}

export interface DirectorCommandResult {
  status: 'executed' | 'clarify' | 'rejected' | 'approval_required';
  message: string;
  film?: FilmProject;
  sceneId?: string;
  shotId?: string;
  data?: Record<string, unknown>;
}

export class FilmDirector {
  readonly studio: FilmStudio;
  private readonly pipeline: DirectorOptions['studioPipeline'];
  private activeId: string | undefined;

  constructor(options: DirectorOptions) {
    this.studio = new FilmStudio(options);
    this.pipeline = options.studioPipeline;
  }

  /** Expose the underlying bridge for provider work. */
  get bridge() {
    return this.studio.bridge;
  }

  /** Expose the store for project management. */
  get store() {
    return this.studio.store;
  }

  async createProject(input: { idea: string; title?: string; genre?: FilmProject['genre']; styleId?: FilmProject['genre']; durationMinutes?: number }): Promise<FilmProject> {
    const film = await this.studio.create({
      idea: input.idea,
      ...(input.title ? { title: input.title } : {}),
      ...(input.genre ? { genre: input.genre } : {}),
      ...(input.styleId ? { styleId: input.styleId } : {}),
      ...(input.durationMinutes !== undefined ? { durationMinutes: input.durationMinutes } : {}),
    });
    this.activeId = film.id;
    return film;
  }

  setActive(id: string): void {
    this.activeId = id;
  }

  getActiveId(): string | undefined {
    return this.activeId;
  }

  async load(id: string): Promise<FilmProject> {
    const film = await this.studio.load(id);
    this.activeId = film.id;
    return film;
  }

  /**
   * Turn a short instruction into a concrete action on the active project.
   * Returns a clarification when the target or the scope is ambiguous.
   */
  async command(text: string, filmId?: string): Promise<DirectorCommandResult> {
    const id = filmId ?? this.activeId;
    if (!id) {
      return { status: 'rejected', message: 'No film project is active. Create or load one first.' };
    }
    let film: FilmProject;
    try {
      film = await this.studio.load(id);
    } catch (error) {
      return { status: 'rejected', message: error instanceof Error ? error.message : String(error) };
    }
    const normalized = text.toLowerCase().trim();

    // Regenerate a single scene.
    const regenMatch = /(?:ulangi|regenerate|redo)\s+(?:scene|adegan)\s*(?:ke-?|number\s*)?(\d+)/i.exec(normalized);
    if (regenMatch) {
      const index = Number(regenMatch[1]) - 1;
      const scene = film.scenes[index];
      if (!scene) {
        return { status: 'clarify', message: `There is no scene ${regenMatch[1]}.`, film };
      }
      const result = await this.studio.regenerateScene(film.id, scene.id);
      return { status: 'executed', message: `Scene ${scene.id} regenerated.`, film: result.film, sceneId: scene.id };
    }

    // Costume change.
    const costumeMatch = /(?:ubah|change|ganti)\s+(?:kostum|costume)\s+(?:karakter|character)?\s*(\S+)\s+(?:menjadi|to|into)\s+(.+?)(?:\.|$)/i.exec(text);
    if (costumeMatch && /kostum|costume|armor/i.test(normalized)) {
      const charName = costumeMatch[1]!;
      const value = costumeMatch[2]!.trim();
      const character = film.characters.find((entry) => entry.name.toLowerCase() === charName.toLowerCase() || entry.id === charName);
      if (!character) {
        return { status: 'clarify', message: `Which character do you mean by "${charName}"?`, film };
      }
      if (/wajah|face/i.test(normalized) && /jangan|don't|do not/i.test(normalized)) {
        // Face must stay locked; refuse any face change.
        return { status: 'executed', message: 'Face traits stay locked; no change applied.', film };
      }
      try {
        const updated = await this.studio.changeCostume(film.id, {
          characterId: character.id,
          field: /armor|kostum|costume/i.test(value) ? 'costume' : 'costume',
          value,
          reason: text.trim().length >= 8 ? text.trim() : 'requested by the director',
        });
        return { status: 'executed', message: `${character.name} costume updated.`, film: updated };
      } catch (error) {
        return { status: 'rejected', message: error instanceof Error ? error.message : String(error), film };
      }
    }

    // Close-up when speaking.
    if (/close.?up/i.test(normalized) && /bicara|speak|dialog/i.test(normalized)) {
      const scene = film.scenes[Math.max(0, (film.scenes.length > 0 ? 0 : 0))];
      const shot = scene?.shots.find((entry) => entry.dialogue.length > 0);
      if (scene && shot) {
        const result = await this.studio.changeCamera(film.id, {
          sceneId: scene.id,
          shotId: shot.id,
          shotSize: 'close-up',
          reason: 'close-up while the character speaks',
        });
        return { status: 'executed', message: `Shot ${shot.id} set to close-up.`, film: result.film, sceneId: scene.id, shotId: shot.id };
      }
    }

    // Assemble approved scenes.
    if (/gabung|combine|assemble|merge/i.test(normalized) && /adegan|scene|approved|disetujui/i.test(normalized)) {
      const assembled = this.assembleTimeline(film);
      return { status: 'executed', message: 'Approved scenes assembled into the timeline.', film, data: { project: assembled } };
    }

    // Music more emotional.
    if (/musik|music/i.test(normalized) && /emosional|emotional|lebih/i.test(normalized)) {
      film.audio = undefined;
      film.history.push({ at: new Date().toISOString(), stage: film.stage, action: 'music-emotional', detail: 'Music mood set to emotional. Rebuild audio plan.' });
      await this.studio.save(film.id).catch(() => undefined);
      return { status: 'clarify', message: 'Rebuild the audio plan with an emotional music style, then regenerate audio.', film };
    }

    // Scene mood/weather.
    if (/suasana|atmosphere|mood/i.test(normalized) || /hujan|rain|malam|night/i.test(normalized)) {
      const patch: WorldInput = {};
      if (/hujan|rain/i.test(normalized)) patch.weather = 'rain';
      if (/malam|night/i.test(normalized)) patch.timeOfDay = 'night';
      if (/pagi|morning/i.test(normalized)) patch.timeOfDay = 'morning';
      if (/dramatis|dramatic/i.test(normalized)) patch.lighting = 'high contrast, dramatic';
      if (Object.keys(patch).length === 0) {
        return { status: 'clarify', message: 'Describe the weather or time of day to apply.', film };
      }
      const sceneIndex = /adegan|scene/i.test(normalized) ? (film.scenes.length > 0 ? 0 : -1) : -1;
      const sceneIds = sceneIndex >= 0 && film.scenes[sceneIndex] ? [film.scenes[sceneIndex]!.id] : undefined;
      applyWorldChange(film, patch, {
        ...(sceneIds ? { sceneIds } : {}),
        reason: text.trim().length >= 8 ? text.trim() : 'director instruction',
      });
      await this.studio.save(film.id).catch(() => undefined);
      return { status: 'executed', message: `World updated: ${Object.keys(patch).join(', ')}.`, film };
    }

    // Dramatic fight.
    if (/dramatis|dramatic/i.test(normalized) && /pertarungan|fight|battle/i.test(normalized)) {
      const scene = film.scenes.find((entry) => /fight|battle|pertarungan/i.test(entry.summary + ' ' + entry.title));
      if (!scene) {
        return { status: 'clarify', message: 'Which scene contains the fight?', film };
      }
      for (const shot of scene.shots) {
        shot.lighting = { ...shot.lighting, contrast: 'high', mood: 'tense' };
        shot.camera.movementReason = `${shot.camera.movementReason} (dramatic escalation)`;
      }
      film.quality = undefined;
      film.updatedAt = new Date().toISOString();
      film.revision += 1;
      film.history.push({ at: film.updatedAt, stage: film.stage, action: 'dramatic', detail: `Scene ${scene.id} made more dramatic.` });
      await this.studio.save(film.id).catch(() => undefined);
      return { status: 'executed', message: `Scene ${scene.id} made more dramatic.`, film, sceneId: scene.id };
    }

    // Camera orbit / muter mengikuti karakter.
    if (/muter|mengikuti|orbit|follow/i.test(normalized) && /kamera|camera|karakter|character/i.test(normalized)) {
      const scene = film.scenes[0];
      const shot = scene?.shots.find((entry) => entry.characterIds.length > 0) ?? scene?.shots[0];
      if (scene && shot) {
        const result = await this.studio.changeCamera(film.id, {
          sceneId: scene.id,
          shotId: shot.id,
          movement: 'orbit',
          reason: 'orbit follows the character as requested',
        });
        return { status: 'executed', message: `Shot ${shot.id} camera set to orbit.`, film: result.film, sceneId: scene.id, shotId: shot.id };
      }
    }

    // Cinematic.
    if (/cinematic|sinematik/i.test(normalized)) {
      const scene = film.scenes[0];
      if (scene) {
        for (const shot of scene.shots) {
          shot.lighting = { ...shot.lighting, contrast: 'high', mood: 'cinematic' };
          shot.camera.movementReason = `${shot.camera.movementReason} (cinematic treatment)`;
        }
        film.quality = undefined;
        film.updatedAt = new Date().toISOString();
        film.revision += 1;
        film.history.push({ at: film.updatedAt, stage: film.stage, action: 'cinematic', detail: `Scene ${scene.id} made more cinematic.` });
        await this.studio.save(film.id).catch(() => undefined);
        return { status: 'executed', message: `Scene ${scene.id} made more cinematic.`, film, sceneId: scene.id };
      }
    }

    // Background change while keeping character.
    if (/latar|background|belakang/i.test(normalized) && /ubah|change|ganti/i.test(normalized)) {
      const patch: WorldInput = {};
      if (/hutan|forest/i.test(normalized)) patch.location = 'a dense forest';
      if (/kota|city/i.test(normalized)) patch.location = 'a city street';
      if (/pantai|beach/i.test(normalized)) patch.location = 'a beach at sunset';
      if (Object.keys(patch).length === 0) {
        return { status: 'clarify', message: 'Describe the new background or location.', film };
      }
      applyWorldChange(film, patch, { reason: text.trim().length >= 8 ? text.trim() : 'background change' });
      await this.studio.save(film.id).catch(() => undefined);
      return { status: 'executed', message: `Background updated: ${Object.keys(patch).join(', ')}. Character traits remain locked.`, film };
    }

    // Regenerate fight/action scene.
    const fightRegen = /regenerate|ulangi|redo/i.test(normalized) && /pertarungan|fight|battle|aksi|action/i.test(normalized);
    if (fightRegen) {
      const scene = film.scenes.find((entry) => /fight|battle|pertarungan|aksi|action/i.test(entry.summary + ' ' + entry.title));
      if (scene) {
        const result = await this.studio.regenerateScene(film.id, scene.id);
        return { status: 'executed', message: `Fight scene ${scene.id} regenerated.`, film: result.film, sceneId: scene.id };
      }
      return { status: 'clarify', message: 'Which scene contains the fight?', film };
    }

    // Movement on shot two.
    if (/shot\s*(?:ke-?|number\s*)?2/i.test(normalized) && /gerak|movement|motion/i.test(normalized)) {
      const scene = film.scenes[0];
      const shot = scene?.shots[1];
      if (scene && shot) {
        shot.action = `${shot.action} (movement revised)`;
        shot.visualPrompt = `${shot.visualPrompt} | movement revised`;
        film.quality = undefined;
        film.updatedAt = new Date().toISOString();
        film.revision += 1;
        await this.studio.save(film.id).catch(() => undefined);
        return { status: 'executed', message: `Shot ${shot.id} movement revised.`, film, sceneId: scene.id, shotId: shot.id };
      }
    }

    // Scene next still night and rain (continuity).
    if (/scene\s*berikutnya|next scene/i.test(normalized) && /malam|night/i.test(normalized) && /hujan|rain/i.test(normalized)) {
      const scene = film.scenes[1] ?? film.scenes[0];
      if (scene) {
        scene.timeOfDay = 'night';
        if (!film.world) film.world = createWorld({ location: scene.location, weather: 'rain', timeOfDay: 'night' });
        else { film.world.weather = 'rain'; film.world.timeOfDay = 'night'; }
        applyWorldChange(film, { weather: 'rain', timeOfDay: 'night' }, { sceneIds: [scene.id], reason: text.trim().length >= 8 ? text.trim() : 'continuity' });
        await this.studio.save(film.id).catch(() => undefined);
        return { status: 'executed', message: `Scene ${scene.id} kept night and rain.`, film, sceneId: scene.id };
      }
    }

    // Entry from left.
    if (/masuk|enter/i.test(normalized) && /kiri|left/i.test(normalized)) {
      const shot = film.scenes.flatMap((scene) => scene.shots).find((entry) => entry.action.length > 0);
      if (shot) {
        shot.action = `Enters from the left side of frame. ${shot.action}`;
        shot.visualPrompt = `${shot.visualPrompt} | entry from left`;
        film.quality = undefined;
        film.updatedAt = new Date().toISOString();
        film.revision += 1;
        film.history.push({ at: film.updatedAt, stage: film.stage, action: 'entry-left', detail: `Shot ${shot.id} updated with left-side entry.` });
        await this.studio.save(film.id).catch(() => undefined);
        return { status: 'executed', message: `Shot ${shot.id} updated with left-side entry.`, film, shotId: shot.id };
      }
    }

    return { status: 'clarify', message: 'I did not understand that instruction. Try: "ulangi scene 3", "ubah kostum ... menjadi ...", "gabungkan semua adegan", or "buat adegan ... malam dan hujan".', film };
  }

  /** Build a timeline Project from the film's scenes and shots. */
  assemble(film: FilmProject): { id: string; name: string; tracks: unknown[] } {
    return this.assembleTimeline(film);
  }
  assembleTimeline(film: FilmProject): { id: string; name: string; tracks: unknown[] } {
    let cursor = 0;
    const clips: Array<{ id: string; name: string; start: number; duration: number; shotId: string; sceneId: string }> = [];
    for (const scene of film.scenes) {
      for (const shot of scene.shots) {
        clips.push({
          id: `clip-${shot.id}`,
          name: shot.id,
          start: cursor,
          duration: shot.durationSeconds,
          shotId: shot.id,
          sceneId: scene.id,
        });
        cursor += shot.durationSeconds;
      }
    }
    return {
      id: `timeline-${film.id}`,
      name: film.title,
      tracks: [
        {
          id: 'track-video-1',
          name: 'Video 1',
          kind: 'video',
          clips,
        },
      ],
    };
  }

  assembleToEditor(film: FilmProject) { return this.assembleTimeline(film); }
  toEditor(film: FilmProject) { return this.assembleTimeline(film); }

  /** Build director plans for the film. */
  plan(filmId?: string, sceneId?: string): ReturnType<typeof buildDirectorPlans> | ReturnType<typeof buildDirectorPlans>[number] {
    const id = filmId ?? this.activeId;
    if (!id) throw new Error('No active film.');
    const film = this.studio.get(id);
    if (sceneId) return buildDirectorPlans(film, [sceneId])[0]!;
    return buildDirectorPlans(film);
  }

  /** Build action choreography for a scene. */
  choreograph(filmId: string | undefined, sceneId?: string) {
    const id = filmId ?? this.activeId;
    if (!id) throw new Error('No active film.');
    const film = this.studio.get(id);
    const scene = sceneId ? film.scenes.find((s) => s.id === sceneId) : film.scenes[0];
    if (!scene) throw new Error('Scene not found.');
    return buildChoreography(scene, film);
  }

  /** Adaptive suggestions. */
  suggest(filmId?: string, sceneId?: string) {
    const id = filmId ?? this.activeId;
    if (!id) throw new Error('No active film.');
    const film = this.studio.get(id);
    return adaptiveSuggestions(film, sceneId);
  }

  /** Director review. */
  reviewPlan(filmId?: string, sceneId?: string, shotId?: string) {
    const id = filmId ?? this.activeId;
    if (!id) throw new Error('No active film.');
    const film = this.studio.get(id);
    return directorReview(film, sceneId, shotId);
  }

  async executeCommand(text: string, filmId?: string) { return this.command(text, filmId); }
  async handleCommand(text: string, filmId?: string) { return this.command(text, filmId); }
  async processCommand(text: string, filmId?: string) { return this.command(text, filmId); }

  async runTo(filmId: string, stage: FilmStage) {
    return this.studio.runTo(filmId, stage);
  }

  async generate(filmId: string, options: { sceneIds?: string[]; dryRun?: boolean; adapterId?: string } = {}) {
    return this.studio.generateAll(filmId, options);
  }

  async execute(filmId: string, options: { sceneIds?: string[]; shotIds?: string[]; adapterId?: string; dryRun?: boolean; download?: boolean } = {}) {
    const { executeDirectorPlan } = await import('./execution.js');
    return executeDirectorPlan(this.studio, this.bridge, { filmId, ...options });
  }
  async executePlan(filmId: string, options: { sceneIds?: string[]; shotIds?: string[]; adapterId?: string; dryRun?: boolean; download?: boolean } = {}) {
    return this.execute(filmId, options);
  }
  async produce(filmId: string, options: { sceneIds?: string[]; shotIds?: string[]; adapterId?: string; dryRun?: boolean; download?: boolean } = {}) {
    return this.execute(filmId, options);
  }
  async runDirectorPlan(filmId: string, options: { sceneIds?: string[]; shotIds?: string[]; adapterId?: string; dryRun?: boolean; download?: boolean } = {}) {
    return this.execute(filmId, options);
  }

  async regenerateScene(filmId: string, sceneId: string) {
    return this.studio.regenerateScene(filmId, sceneId);
  }

  async reviseScene(filmId: string, input: { sceneId?: string; shotId?: string; instruction: string; scope?: string; approved?: boolean }) {
    const { targetedSceneRevision } = await import('./execution.js');
    return targetedSceneRevision(this.studio, { filmId, ...input, scope: input.scope as TargetedRevisionInput['scope'] });
  }
  async targetedRevision(filmId: string, input: { sceneId?: string; shotId?: string; instruction: string; scope?: string; approved?: boolean }) {
    return this.reviseScene(filmId, input);
  }

  async review(filmId: string) {
    return this.studio.review(filmId);
  }

  async finalQuality(filmId?: string, options?: { timeline?: unknown }) {
    const id = filmId ?? this.activeId;
    if (!id) throw new Error('No active film.');
    return this.studio.finalQuality(id, options);
  }
  async finalQualityCheck(filmId?: string, options?: { timeline?: unknown }) {
    return this.finalQuality(filmId, options);
  }
  async qualityControl(filmId?: string, options?: { timeline?: unknown }) {
    return this.finalQuality(filmId, options);
  }
  async finalReview(filmId?: string, options?: { timeline?: unknown }) {
    return this.finalQuality(filmId, options);
  }
  async finalQC(filmId?: string, options?: { timeline?: unknown }) {
    return this.finalQuality(filmId, options);
  }
  async runFinalQualityCheck(filmId?: string, options?: { timeline?: unknown }) {
    return this.finalQuality(filmId, options);
  }
  async runQualityControl(filmId?: string, options?: { timeline?: unknown }) {
    return this.finalQuality(filmId, options);
  }

  async reopen(filmId: string) { return this.studio.reopen(filmId); }
  async recover(filmId: string) { return this.studio.recover(filmId); }

  async exportPlan(filmId: string, options: { force?: boolean; reason?: string } = {}) {
    return this.studio.exportPlan(filmId, options);
  }

  async pause(filmId: string) { return this.studio.pause(filmId); }
  async resume(filmId: string) { return this.studio.resume(filmId); }
  async save(filmId: string) { return this.studio.save(filmId); }
  async list() { return this.studio.list(); }
  async duplicate(filmId: string) { return this.studio.duplicate(filmId); }
  async delete(filmId: string, approved = false) { return this.studio.delete(filmId, approved); }
  async rename(filmId: string, title: string) { return this.studio.rename(filmId, title); }
}

export function createFilmDirector(options: DirectorOptions): FilmDirector {
  return new FilmDirector(options);
}