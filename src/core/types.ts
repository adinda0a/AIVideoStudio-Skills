/**
 * Public contracts of the Skill system.
 *
 * A Skill is a typed capability: it declares its identity, parameters,
 * inputs, outputs, dependencies, permissions and usage instructions, and it
 * implements one real function. The execution engine validates all of this
 * before it runs a skill.
 */

import type { Project } from '../timeline/model.js';
import type { AiProviderRegistry } from '../ai/provider.js';
import type { AdapterManager } from '../bridge/manager.js';
import type { MediaAssetStore } from '../assets/registry.js';
import type { GenerationJobRunner } from '../jobs/runner.js';

export type SkillCategory =
  | 'analysis'
  | 'video'
  | 'audio'
  | 'subtitle'
  | 'ai'
  | 'social'
  | 'system';

export type Permission =
  | 'project:read'
  | 'timeline:write'
  | 'audio:write'
  | 'subtitle:write'
  | 'media:read'
  | 'media:write'
  | 'project:save'
  | 'project:delete'
  | 'ai:network'
  | 'ai:generate';

export type ParamType =
  | 'number'
  | 'integer'
  | 'boolean'
  | 'string'
  | 'enum'
  | 'clipRef'
  | 'clipRefList'
  | 'trackRef'
  | 'path'
  | 'numberList'
  | 'json';

export interface ParamSpec {
  type: ParamType;
  description: string;
  required?: boolean;
  default?: unknown;
  minimum?: number;
  maximum?: number;
  /** Allowed values for type "enum". */
  values?: string[];
  unit?: string;
  /** Hint shown in the AI plan, for example "seconds". */
  example?: unknown;
}

export type ParamValues = Record<string, unknown>;

export interface SkillInputSpec {
  /** Logical inputs that must exist for the skill to run. */
  requires: Array<'project' | 'timeline' | 'clips' | 'selection' | 'audio' | 'subtitles' | 'beats'>;
  description: string;
}

export interface SkillOutputSpec {
  describes: string;
  /** Keys that a successful run returns in `result.data`. */
  fields: string[];
}

export interface SkillDependencies {
  /** Other skills that must be registered before this one runs. */
  skills?: string[];
  /** Host capabilities, for example "media3-transformer". */
  capabilities?: string[];
}

export interface SkillExample {
  utterance: string;
  params: ParamValues;
}

export type VerificationKind =
  | 'revision-increased'
  | 'clip-count'
  | 'clip-property'
  | 'project-property'
  | 'cue-count'
  | 'beat-count'
  | 'file-exists'
  | 'data-field';

export interface VerificationSpec {
  kind: VerificationKind;
  description: string;
  clipId?: string;
  /** Dot path inside a clip, project or result data. */
  path?: string;
  op?: 'eq' | 'gt' | 'gte' | 'lt' | 'lte' | 'within' | 'exists' | 'changed' | 'contains';
  value?: number | string | boolean;
  tolerance?: number;
}

export interface Artifact {
  kind: 'subtitle' | 'project' | 'report' | 'plan' | 'media';
  name: string;
  path?: string;
  content?: string;
  mimeType?: string;
}

export interface SkillResult {
  /** Short sentence shown to the user, in the language of the request. */
  summary: string;
  data?: Record<string, unknown>;
  verifications?: VerificationSpec[];
  artifacts?: Artifact[];
  warnings?: string[];
}

export interface SkillManifest {
  /** Stable identifier: "<domain>.<action>", for example "video.trim". */
  id: string;
  name: string;
  version: string;
  description: string;
  category: SkillCategory;
  parameters: Record<string, ParamSpec>;
  input: SkillInputSpec;
  output: SkillOutputSpec;
  dependencies: SkillDependencies;
  permissions: Permission[];
  examples: SkillExample[];
  instructions: string;
  /** Tags that help the NLU resolver and search. */
  tags?: string[];
  /** True when the edit must be approved by the user before it runs. */
  requiresApproval?: boolean;
}

export interface EngineControls {
  undo(): { undone: string } | null;
  redo(): { redone: string } | null;
  save(): Promise<{ path: string }>;
  saveAs(name: string): Promise<{ path: string }>;
  load(path: string): Promise<{ path: string; project: Project }>;
  historyDepth(): { undo: number; redo: number };
  /** Read-only view of the project as it is now (draft included). */
  snapshot(): Project;
}

export interface SkillLogger {
  info(message: string, data?: Record<string, unknown>): void;
  warn(message: string, data?: Record<string, unknown>): void;
}

/** Services that a generation skill needs to save media and follow a job. */
export interface StudioServices {
  jobs: GenerationJobRunner;
  assets: MediaAssetStore;
}

export interface SkillContext {
  /** Draft project. Mutations here are committed only when verification passes. */
  project: Project;
  params: ParamValues;
  grantedPermissions: Set<Permission>;
  logger: SkillLogger;
  ai: AiProviderRegistry;
  /** Universal bridge. Present when the host created a bridge (default: yes). */
  bridge?: AdapterManager;
  /** Job runner and media assets. Present when the host created the studio. */
  studio?: StudioServices;
  engine: EngineControls;
  now(): number;
}

export interface Skill {
  manifest: SkillManifest;
  execute(context: SkillContext): Promise<SkillResult>;
}

export interface ExecutionVerification {
  description: string;
  passed: boolean;
  detail?: string;
}

export type ExecutionStatus = 'success' | 'failed' | 'rejected';

export interface ExecutionRecord {
  executionId: string;
  skillId: string;
  skillVersion: string;
  status: ExecutionStatus;
  summary: string;
  startedAt: string;
  durationMs: number;
  projectRevisionBefore: number;
  projectRevisionAfter: number;
  verifications: ExecutionVerification[];
  warnings: string[];
  artifacts: Artifact[];
  data?: Record<string, unknown>;
  error?: { code: string; message: string; details?: unknown };
}

export interface ExecutionPolicy {
  /** The user explicitly approved a change that needs approval. */
  approved?: boolean;
  /** Do not write changes to the project; run validation only. */
  dryRun?: boolean;
  /** The language that summaries should use. */
  locale?: 'id' | 'en';
}
