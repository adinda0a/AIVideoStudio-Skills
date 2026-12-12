/**
 * Film production workspace management.
 *
 * Thin wrapper over FilmProjectStore for project lifecycle operations.
 */

import { FilmStudio } from './pipeline.js';
import type { FilmProject } from './types.js';
import type { FilmStudioOptions } from './pipeline.js';

export class FilmProjectWorkspace {
  readonly studio: FilmStudio;
  constructor(options: FilmStudioOptions) {
    this.studio = new FilmStudio(options);
  }
  create(input: Parameters<FilmStudio['create']>[0]) { return this.studio.create(input); }
  load(id: string) { return this.studio.load(id); }
  list() { return this.studio.list(); }
  save(id: string) { return this.studio.save(id); }
  rename(id: string, title: string) { return this.studio.rename(id, title); }
  duplicate(id: string) { return this.studio.duplicate(id); }
  delete(id: string, approved = false) { return this.studio.delete(id, approved); }
  pause(id: string) { return this.studio.pause(id); }
  resume(id: string) { return this.studio.resume(id); }
  get(id: string): FilmProject { return this.studio.get(id); }
}

export class FilmProductionWorkspace extends FilmProjectWorkspace {}
export class ProjectManager extends FilmProjectWorkspace {}
export class FilmWorkspace extends FilmProjectWorkspace {}

export function createWorkspace(options: FilmStudioOptions): FilmProjectWorkspace {
  return new FilmProjectWorkspace(options);
}