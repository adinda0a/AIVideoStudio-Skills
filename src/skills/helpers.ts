/**
 * Helpers shared by the built-in skills: manifest defaults, clip targeting and
 * small result builders. Keeping these here makes every skill short and keeps
 * the declared contract consistent.
 */

import { SkillError } from '../core/errors.js';
import type {
  ParamSpec,
  Permission,
  Skill,
  SkillCategory,
  SkillContext,
  SkillInputSpec,
  SkillManifest,
  SkillOutputSpec,
  SkillResult,
  VerificationSpec,
} from '../core/types.js';
import { allClips, findClip, type Clip, type Project } from '../timeline/model.js';

export interface SkillDefinition {
  id: string;
  name: string;
  category: SkillCategory;
  description: string;
  version?: string;
  parameters?: Record<string, ParamSpec>;
  input?: SkillInputSpec;
  output: SkillOutputSpec;
  dependencies?: { skills?: string[]; capabilities?: string[] };
  permissions?: Permission[];
  examples: Array<{ utterance: string; params: Record<string, unknown> }>;
  instructions: string;
  tags?: string[];
  requiresApproval?: boolean;
}

export function defineSkill(
  definition: SkillDefinition,
  execute: (context: SkillContext) => Promise<SkillResult>,
): Skill {
  const manifest: SkillManifest = {
    id: definition.id,
    name: definition.name,
    version: definition.version ?? '1.0.0',
    description: definition.description,
    category: definition.category,
    parameters: definition.parameters ?? {},
    input: definition.input ?? {
      requires: ['project', 'timeline', 'clips'],
      description: 'A loaded project with at least one clip.',
    },
    output: definition.output,
    dependencies: definition.dependencies ?? {},
    permissions: definition.permissions ?? ['project:read', 'timeline:write'],
    examples: definition.examples,
    instructions: definition.instructions,
    ...(definition.tags ? { tags: definition.tags } : {}),
    ...(definition.requiresApproval ? { requiresApproval: true } : {}),
  };
  return { manifest, execute };
}

export const CLIP_PARAM: ParamSpec = {
  type: 'clipRef',
  description: 'Clip id. Default: the only clip, or the selected clip.',
  required: false,
};

export const CLIP_LIST_PARAM: ParamSpec = {
  type: 'clipRefList',
  description: 'Clip ids. Default: every video clip.',
  required: false,
};

export interface TargetOptions {
  /** When no clipId is given, use every clip. */
  allWhenMissing?: boolean;
  kinds?: Array<'video' | 'audio'>;
}

/** Resolve the clip or clips that a skill must change. */
export function resolveClips(context: SkillContext, options: TargetOptions = {}): Clip[] {
  const explicit = normalizeClipIds(context.params.clipIds);
  const single = typeof context.params.clipId === 'string' ? context.params.clipId : undefined;
  const ids = explicit.length > 0 ? explicit : single ? [single] : [];

  if (ids.length > 0) {
    return ids.map((id) => {
      const found = findClip(context.project, id);
      if (!found) {
        throw new SkillError('CLIP_NOT_FOUND', `Clip "${id}" does not exist.`, {
          clipId: id,
          available: allClips(context.project).map((clip) => clip.id),
        });
      }
      return found.clip;
    });
  }

  if (options.allWhenMissing) {
    return filterKinds(context.project, options.kinds);
  }

  const candidates = filterKinds(context.project, options.kinds ?? ['video']);
  const pool = candidates.length > 0 ? candidates : filterKinds(context.project);
  if (pool.length === 0) {
    throw new SkillError('INVALID_TIMELINE', 'The timeline has no clips yet. Add media first.', {});
  }
  if (pool.length > 1) {
    throw new SkillError(
      'INVALID_PARAMETERS',
      'Choose a clip first: this command needs a target clip.',
      { candidates: pool.map((clip) => ({ id: clip.id, name: clip.name })) },
    );
  }
  return [pool[0]!];
}

export function resolveSingleClip(context: SkillContext, options: TargetOptions = {}): Clip {
  const clips = resolveClips(context, options);
  if (clips.length !== 1) {
    throw new SkillError('INVALID_PARAMETERS', 'This command changes one clip only.', {
      count: clips.length,
    });
  }
  return clips[0]!;
}

function filterKinds(project: Project, kinds?: Array<'video' | 'audio'>): Clip[] {
  if (!kinds || kinds.length === 0) return allClips(project);
  return project.tracks
    .filter((track) => (kinds.includes('video') && track.kind !== 'audio') || (kinds.includes('audio') && track.kind === 'audio'))
    .flatMap((track) => track.clips);
}

export function normalizeClipIds(value: unknown): string[] {
  if (Array.isArray(value)) return value.filter((item): item is string => typeof item === 'string');
  if (typeof value === 'string' && value.trim().length > 0) {
    return value
      .split(',')
      .map((item) => item.trim())
      .filter((item) => item.length > 0);
  }
  return [];
}

export function clipVerification(
  clip: Clip,
  path: string,
  value: number | string | boolean,
  op: VerificationSpec['op'] = 'within',
  tolerance = 0.001,
): VerificationSpec {
  return {
    kind: 'clip-property',
    description: `${clip.name}: ${path} is ${op === 'within' ? 'about' : op} ${value}.`,
    clipId: clip.id,
    path,
    op,
    value,
    tolerance,
  };
}

export function projectVerification(
  path: string,
  value: number | string | boolean,
  op: VerificationSpec['op'] = 'eq',
): VerificationSpec {
  return {
    kind: 'project-property',
    description: `Project ${path} is ${value}.`,
    path,
    op,
    value,
  };
}

export function oneDecimal(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(2).replace(/0+$/, '').replace(/\.$/, '');
}
