/**
 * Editor service: owns the live project, undo/redo history and project files.
 *
 * The engine hands a draft to each skill. Only a verified draft is committed
 * here, which keeps manual edits safe when an AI skill fails.
 */

import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { SkillError } from '../core/errors.js';
import { cloneProject, PROJECT_SCHEMA_VERSION, type Project } from '../timeline/model.js';

export interface HistoryEntry {
  label: string;
  at: string;
  project: Project;
}

export interface EditorOptions {
  /** Directory where project JSON files are saved. */
  baseDir?: string;
  /** Maximum number of undo steps kept in memory. */
  historyLimit?: number;
}

export class EditorService {
  private current: Project;
  private undoStack: HistoryEntry[] = [];
  private redoStack: HistoryEntry[] = [];
  private readonly baseDir: string;
  private readonly historyLimit: number;
  private savedPath?: string;

  constructor(project: Project, options: EditorOptions = {}) {
    this.current = project;
    this.baseDir = resolve(options.baseDir ?? process.env.AIVS_WORKSPACE ?? '.aivs');
    this.historyLimit = options.historyLimit ?? 100;
  }

  get project(): Project {
    return this.current;
  }

  get lastSavedPath(): string | undefined {
    return this.savedPath;
  }

  get workspace(): string {
    return this.baseDir;
  }

  snapshot(): Project {
    return cloneProject(this.current);
  }

  /** Replace the project (for example after loading a file). Clears history. */
  replace(project: Project): void {
    assertProjectShape(project);
    this.current = project;
    this.undoStack = [];
    this.redoStack = [];
  }

  /** Commit a verified draft. */
  commit(draft: Project, label: string): void {
    assertProjectShape(draft);
    this.undoStack.push({ label, at: new Date().toISOString(), project: cloneProject(this.current) });
    if (this.undoStack.length > this.historyLimit) this.undoStack.shift();
    this.redoStack = [];
    draft.revision = this.current.revision + 1;
    draft.updatedAt = new Date().toISOString();
    this.current = draft;
  }

  /** Undo the last committed change. */
  undo(): { label: string; revision: number } | null {
    const entry = this.undoStack.pop();
    if (!entry) return null;
    this.redoStack.push({ label: entry.label, at: new Date().toISOString(), project: cloneProject(this.current) });
    this.current = entry.project;
    this.current.revision += 1;
    this.current.updatedAt = new Date().toISOString();
    return { label: entry.label, revision: this.current.revision };
  }

  redo(): { label: string; revision: number } | null {
    const entry = this.redoStack.pop();
    if (!entry) return null;
    this.undoStack.push({ label: entry.label, at: new Date().toISOString(), project: cloneProject(this.current) });
    this.current = entry.project;
    this.current.revision += 1;
    this.current.updatedAt = new Date().toISOString();
    return { label: entry.label, revision: this.current.revision };
  }

  history(): { undo: HistoryEntry[]; redo: HistoryEntry[] } {
    return { undo: this.undoStack.map(stripProject), redo: this.redoStack.map(stripProject) };
  }

  depth(): { undo: number; redo: number } {
    return { undo: this.undoStack.length, redo: this.redoStack.length };
  }

  /** Put a project back after a failed verification and drop the bad commit. */
  rollback(previous: Project): void {
    this.undoStack.pop();
    this.current = previous;
  }

  /** Save the current project to the workspace as JSON. */
  async save(): Promise<{ path: string }> {
    const target = this.savedPath ?? joinPath(this.baseDir, `${slugify(this.current.name)}.aivs.json`);
    return this.writeTo(target);
  }

  async saveAs(name: string): Promise<{ path: string }> {
    const target = joinPath(this.baseDir, `${slugify(name)}.aivs.json`);
    return this.writeTo(target);
  }

  async load(path: string): Promise<{ project: Project; path: string }> {
    const absolute = resolve(path);
    let raw: string;
    try {
      raw = await readFile(absolute, 'utf8');
    } catch (error) {
      throw new SkillError('IO_ERROR', `Cannot read project file: ${(error as Error).message}`, { path: absolute });
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch (error) {
      throw new SkillError('IO_ERROR', `Project file is not valid JSON: ${(error as Error).message}`, {
        path: absolute,
      });
    }
    const project = parsed as Project;
    assertProjectShape(project);
    this.current = project;
    this.savedPath = absolute;
    this.undoStack = [];
    this.redoStack = [];
    return { project, path: absolute };
  }

  private async writeTo(target: string): Promise<{ path: string }> {
    const absolute = resolve(target);
    const payload = JSON.stringify(this.current, null, 2);
    try {
      await mkdir(dirname(absolute), { recursive: true });
      const temporary = `${absolute}.tmp`;
      await writeFile(temporary, payload, 'utf8');
      await rename(temporary, absolute);
    } catch (error) {
      throw new SkillError('IO_ERROR', `Cannot save the project: ${(error as Error).message}`, {
        path: absolute,
      });
    }
    this.savedPath = absolute;
    return { path: absolute };
  }
}

export function assertProjectShape(project: unknown): asserts project is Project {
  const candidate = project as Partial<Project> | null;
  if (!candidate || typeof candidate !== 'object') {
    throw new SkillError('INVALID_PROJECT', 'Project must be an object.', {});
  }
  if (typeof candidate.id !== 'string' || typeof candidate.name !== 'string') {
    throw new SkillError('INVALID_PROJECT', 'Project needs a string id and name.', {});
  }
  if (!Array.isArray(candidate.tracks)) {
    throw new SkillError('INVALID_PROJECT', 'Project needs a tracks array.', {});
  }
  if (!candidate.settings || typeof candidate.settings.width !== 'number') {
    throw new SkillError('INVALID_PROJECT', 'Project needs settings with width and height.', {});
  }
  if (candidate.schemaVersion !== undefined && candidate.schemaVersion > PROJECT_SCHEMA_VERSION) {
    throw new SkillError(
      'INVALID_PROJECT',
      `Project schema ${candidate.schemaVersion} is newer than this host (${PROJECT_SCHEMA_VERSION}).`,
      { schemaVersion: candidate.schemaVersion },
    );
  }
  if (!Array.isArray(candidate.assets)) candidate.assets = [];
  if (!Array.isArray(candidate.beats)) candidate.beats = [];
  if (!candidate.subtitles || !Array.isArray(candidate.subtitles.cues)) {
    candidate.subtitles = { language: 'id', cues: [] };
  }
  if (!Array.isArray(candidate.appliedPresets)) candidate.appliedPresets = [];
}

function stripProject(entry: HistoryEntry): HistoryEntry {
  return { label: entry.label, at: entry.at, project: entry.project };
}

function slugify(value: string): string {
  const slug = value
    .normalize('NFKD')
    .replace(/[^\w\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .toLowerCase();
  return slug.length > 0 ? slug : 'project';
}

function joinPath(directory: string, file: string): string {
  return `${directory.replace(/\/$/, '')}/${file}`;
}
