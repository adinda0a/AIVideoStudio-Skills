/**
 * System skills: undo, redo, save, load and project information.
 */

import { SkillError } from '../core/errors.js';
import { projectDuration, allClips } from '../timeline/model.js';
import { round } from '../timeline/math.js';
import { defineSkill } from './helpers.js';
import { zFill } from './util.js';
import type { Skill } from '../core/types.js';

export const systemSkills: Skill[] = [
  defineSkill(
    {
      id: 'system.undo',
      name: 'Undo',
      category: 'system',
      description: 'Undo the last committed change on the timeline or in the project.',
      tags: ['undo', 'batalkan', 'kembalikan'],
      parameters: {},
      input: { requires: ['project'], description: 'An open project with history.' },
      output: { describes: 'The change that was undone.', fields: ['undone'] },
      examples: [{ utterance: 'Undo perubahan terakhir.', params: {} }],
      instructions: 'Use for "undo", "batalkan", "kembalikan seperti tadi".',
      permissions: ['project:read'],
    },
    async (context) => {
      const undone = context.engine.undo();
      if (!undone) {
        throw new SkillError('NOTHING_TO_UNDO', 'No change is left to undo.', {});
      }
      return {
        summary: `Membatalkan perubahan terakhir (${undone.undone}).`,
        data: { undone: undone.undone, revision: context.engine.snapshot().revision },
      };
    },
  ),

  defineSkill(
    {
      id: 'system.redo',
      name: 'Redo',
      category: 'system',
      description: 'Redo the change that was undone last.',
      tags: ['redo', 'ulangi'],
      parameters: {},
      input: { requires: ['project'], description: 'An open project with an undone change.' },
      output: { describes: 'The change that was redone.', fields: ['redone'] },
      examples: [{ utterance: 'Redo.', params: {} }],
      instructions: 'Use for "redo", "ulangi lagi".',
      permissions: ['project:read'],
    },
    async (context) => {
      const redone = context.engine.redo();
      if (!redone) {
        throw new SkillError('NOTHING_TO_REDO', 'No change is left to redo.', {});
      }
      return {
        summary: `Mengulang perubahan (${redone.redone}).`,
        data: { redone: redone.redone, revision: context.engine.snapshot().revision },
      };
    },
  ),

  defineSkill(
    {
      id: 'system.save_project',
      name: 'Save project',
      category: 'system',
      description: 'Write the project to a JSON file in the workspace. Media files are not moved or deleted.',
      tags: ['simpan', 'save', 'save project'],
      parameters: {
        name: { type: 'string', description: 'Optional project name for the file.', required: false },
      },
      input: { requires: ['project'], description: 'An open project.' },
      output: { describes: 'Saved file path.', fields: ['path', 'name'] },
      examples: [{ utterance: 'Simpan project ini.', params: {} }],
      instructions: 'Use for "simpan", "save". This creates or overwrites a project file with the same name.',
      permissions: ['project:read', 'project:save'],
    },
    async (context) => {
      const name = context.params.name as string | undefined;
      const saved = name ? await context.engine.saveAs(name) : await context.engine.save();
      return {
        summary: `Project disimpan ke ${saved.path}.`,
        data: { path: saved.path, name: context.project.name },
        verifications: [{ kind: 'data-field', description: 'The save returned a path.', path: 'path', op: 'exists' }],
      };
    },
  ),

  defineSkill(
    {
      id: 'system.load_project',
      name: 'Load project',
      category: 'system',
      description: 'Replace the open project with a saved project file. This needs approval.',
      tags: ['buka project', 'load', 'open project'],
      parameters: {
        path: { type: 'path', description: 'Path of the .aivs.json project file.', required: true },
      },
      input: { requires: ['project'], description: 'A saved project file.' },
      output: { describes: 'Loaded project summary.', fields: ['path', 'name', 'clips'] },
      examples: [{ utterance: 'Buka project aku yang tadi.', params: { path: '/tmp/edit.aivs.json' } }],
      instructions: 'Use only when the user asks to open another project. The current project is replaced.',
      permissions: ['project:read'],
      requiresApproval: true,
    },
    async (context) => {
      const loaded = await context.engine.load(context.params.path as string);
      const clips = allClips(loaded.project).length;
      return {
        summary: `Membuka project "${loaded.project.name}" (${clips} klip).`,
        data: { path: loaded.path, name: loaded.project.name, clips },
      };
    },
  ),

  defineSkill(
    {
      id: 'system.history',
      name: 'History',
      category: 'system',
      description: 'Report how many undo and redo steps are available.',
      tags: ['history', 'riwayat', 'undo redo'],
      parameters: {},
      input: { requires: ['project'], description: 'An open project.' },
      output: { describes: 'Undo and redo depth.', fields: ['undo', 'redo'] },
      examples: [{ utterance: 'Masih bisa undo berapa kali?', params: {} }],
      instructions: 'Use when the user asks about undo history.',
      permissions: ['project:read'],
    },
    async (context) => {
      const depth = context.engine.historyDepth();
      return {
        summary: `${depth.undo} langkah bisa di-undo, ${depth.redo} langkah bisa di-redo.`,
        data: { ...depth },
      };
    },
  ),

  defineSkill(
    {
      id: 'system.project_info',
      name: 'Project info',
      category: 'system',
      description: 'Report the project name, duration, revision, frame and policy facts.',
      tags: ['info project', 'project info', 'status'],
      parameters: {},
      input: { requires: ['project', 'timeline'], description: 'An open project.' },
      output: { describes: 'Project facts.', fields: ['name', 'duration', 'revision', 'clips', 'saved'] },
      examples: [{ utterance: 'Status project sekarang?', params: {} }],
      instructions: 'Use for project status questions.',
      permissions: ['project:read'],
    },
    async (context) => {
      const { project } = context;
      return {
        summary: `Project "${project.name}", ${zFill(round(projectDuration(project)))}s, ${allClips(project).length} klip, revisi ${project.revision}.`,
        data: {
          name: project.name,
          duration: round(projectDuration(project)),
          revision: project.revision,
          clips: allClips(project).length,
          resolution: `${project.settings.width}x${project.settings.height}`,
          saved: false,
        },
      };
    },
  ),
];
