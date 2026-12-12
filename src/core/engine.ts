/**
 * Skill execution engine.
 *
 * Order of work for every request:
 * validate skill and version, validate parameters, check dependencies,
 * check permissions, check approval, run on a draft, verify the real state,
 * commit or roll back, then write a journal record.
 */

import { randomUUID } from 'node:crypto';
import { SkillError, toSerializedError } from './errors.js';
import { validateParams, assertValidParams } from './validator.js';
import { runVerifications } from './verification.js';
import type { SkillDependencyManager } from './dependency.js';
import type { SkillPermissionManager } from './permissions.js';
import type { ExecutionJournal } from './journal.js';
import type { EditorService } from '../editor/editor.js';
import type { AiProviderRegistry } from '../ai/provider.js';
import type { AdapterManager } from '../bridge/manager.js';
import type { StudioServices } from './types.js';
import { cloneProject, projectFingerprint, type Project } from '../timeline/model.js';
import type { Skill } from './types.js';
import type {
  EngineControls,
  ExecutionPolicy,
  ExecutionRecord,
  ExecutionVerification,
  ParamValues,
  Permission,
  SkillContext,
  SkillLogger,
  SkillManifest,
} from './types.js';
import type { SkillRegistry } from './registry.js';

export interface EngineDependencies {
  registry: SkillRegistry;
  permissions: SkillPermissionManager;
  dependencies: SkillDependencyManager;
  journal: ExecutionJournal;
  editor: EditorService;
  ai: AiProviderRegistry;
  bridge?: AdapterManager;
  studio?: StudioServices;
  logger?: SkillLogger;
}

export interface ExecuteRequest {
  skillId: string;
  params?: ParamValues;
  /** Semver range, for example "^1.0.0". Default: any version. */
  version?: string;
  policy?: ExecutionPolicy;
}

export interface PlanStep {
  skillId: string;
  params?: ParamValues;
  version?: string;
}

export interface PlanExecution {
  status: 'success' | 'partial' | 'failed';
  records: ExecutionRecord[];
  stoppedAt?: string;
}

const WRITE_PERMISSIONS: Permission[] = [
  'timeline:write',
  'audio:write',
  'subtitle:write',
  'media:write',
  'project:save',
  'project:delete',
];

export class SkillExecutionEngine {
  private readonly deps: EngineDependencies;
  private readonly logger: SkillLogger;

  constructor(deps: EngineDependencies) {
    this.deps = deps;
    this.logger = deps.logger ?? {
      info: () => undefined,
      warn: (message, data) => console.warn(`[skill] ${message}`, data ?? ''),
    };
  }

  /** Every skill that is ready to run in this host. */
  availableSkills(): SkillManifest[] {
    return this.deps.registry.all().map((skill) => skill.manifest);
  }

  async execute(request: ExecuteRequest): Promise<ExecutionRecord> {
    const startedAt = new Date();
    const started = Date.now();
    const executionId = randomUUID();
    const revisionBefore = this.deps.editor.project.revision;
    const before = this.deps.editor.snapshot();

    let skill: Skill | undefined;
    let params: ParamValues = request.params ?? {};
    const policy = request.policy ?? {};

    const reject = async (
      code: string,
      message: string,
      details?: unknown,
    ): Promise<ExecutionRecord> => {
      const record: ExecutionRecord = {
        executionId,
        skillId: request.skillId,
        skillVersion: skill?.manifest.version ?? 'unknown',
        status: 'rejected',
        summary: message,
        startedAt: startedAt.toISOString(),
        durationMs: Date.now() - started,
        projectRevisionBefore: revisionBefore,
        projectRevisionAfter: this.deps.editor.project.revision,
        verifications: [],
        warnings: [],
        artifacts: [],
        error: { code, message, ...(details === undefined ? {} : { details }) },
      };
      await this.deps.journal.append(record);
      return record;
    };

    try {
      skill = this.deps.registry.require(request.skillId, request.version ?? '*');
    } catch (error) {
      const serialized = toSerializedError(error);
      return reject(serialized.code, serialized.message, serialized.details);
    }

    const manifest = skill.manifest;
    try {
      this.deps.dependencies.assertResolvable(manifest.id);
      const validated = validateParams(manifest.parameters, params);
      if (!validated.ok) {
        throw new SkillError(
          'INVALID_PARAMETERS',
          validated.errors.map((issue) => `${issue.path}: ${issue.message}`).join(' '),
          { errors: validated.errors },
        );
      }
      params = validated.value;
      this.deps.permissions.assert(manifest.permissions, manifest.id);

      const writes = manifest.permissions.some((permission) => WRITE_PERMISSIONS.includes(permission));
      const needsApproval =
        manifest.requiresApproval === true || manifest.permissions.includes('project:delete');
      if (writes && needsApproval && policy.approved !== true) {
        throw new SkillError(
          'APPROVAL_REQUIRED',
          `"${manifest.name}" changes the project or saves it. Approval is needed before it runs.`,
          { skillId: manifest.id, requiresApproval: true },
        );
      }
    } catch (error) {
      const serialized = toSerializedError(error);
      return reject(serialized.code, serialized.message, serialized.details);
    }

    const draft = cloneProject(before);
    let directEdit = false;
    const engineControls: EngineControls = {
      undo: () => {
        const undone = this.deps.editor.undo();
        if (undone) directEdit = true;
        return undone ? { undone: undone.label } : null;
      },
      redo: () => {
        const redone = this.deps.editor.redo();
        if (redone) directEdit = true;
        return redone ? { redone: redone.label } : null;
      },
      save: () => this.deps.editor.save(),
      saveAs: (name) => this.deps.editor.saveAs(name),
      load: (path) => {
        directEdit = true;
        return this.deps.editor.load(path);
      },
      historyDepth: () => this.deps.editor.depth(),
      snapshot: () => (directEdit ? this.deps.editor.snapshot() : draft),
    };

    const context: SkillContext = {
      project: draft,
      params,
      grantedPermissions: this.deps.permissions.snapshot(),
      logger: this.logger,
      ai: this.deps.ai,
      ...(this.deps.bridge ? { bridge: this.deps.bridge } : {}),
      ...(this.deps.studio ? { studio: this.deps.studio } : {}),
      engine: engineControls,
      now: () => Date.now(),
    };

    let result;
    try {
      result = await skill.execute(context);
    } catch (error) {
      const serialized = toSerializedError(error);
      if (directEdit) {
        // A control skill (undo/redo) changed the editor itself; keep that change.
        return this.finishDirect(
          executionId,
          skill,
          startedAt,
          started,
          revisionBefore,
          'failed',
          serialized.message,
          serialized,
        );
      }
      return reject(serialized.code, serialized.message, serialized.details);
    }

    if (policy.dryRun === true) {
      const record: ExecutionRecord = {
        executionId,
        skillId: manifest.id,
        skillVersion: manifest.version,
        status: 'success',
        summary: `${result.summary} (dry run: no change saved)`,
        startedAt: startedAt.toISOString(),
        durationMs: Date.now() - started,
        projectRevisionBefore: revisionBefore,
        projectRevisionAfter: this.deps.editor.project.revision,
        verifications: [],
        warnings: [...(result.warnings ?? []), 'Dry run: nothing was applied to the project.'],
        artifacts: [],
        data: { ...(result.data ?? {}), dryRun: true },
      };
      await this.deps.journal.append(record);
      return record;
    }

    if (directEdit) {
      return this.finishDirect(
        executionId,
        skill,
        startedAt,
        started,
        revisionBefore,
        'success',
        result.summary,
        undefined,
        result,
      );
    }

    const changed = projectFingerprint(draft) !== projectFingerprint(before);
    if (changed) this.deps.editor.commit(draft, manifest.id);

    const after = this.deps.editor.snapshot();
    const revisionAfter = this.deps.editor.project.revision;
    const specs = [...(result.verifications ?? [])];
    if (changed) {
      specs.unshift({
        kind: 'revision-increased',
        description: 'The project revision increased.',
      });
    }

    const verifications: ExecutionVerification[] = runVerifications(specs, {
      before,
      after,
      data: result.data,
      revisionBefore,
      revisionAfter,
      fileExists: (path) => this.fileExists(path, after),
    });

    const failedVerifications = verifications.filter((entry) => !entry.passed);
    if (failedVerifications.length > 0) {
      if (changed) this.deps.editor.rollback(before);
      const record: ExecutionRecord = {
        executionId,
        skillId: manifest.id,
        skillVersion: manifest.version,
        status: 'failed',
        summary: `${result.summary} — verification failed, change rolled back.`,
        startedAt: startedAt.toISOString(),
        durationMs: Date.now() - started,
        projectRevisionBefore: revisionBefore,
        projectRevisionAfter: this.deps.editor.project.revision,
        verifications,
        warnings: result.warnings ?? [],
        artifacts: [],
        data: result.data,
        error: {
          code: 'VERIFICATION_FAILED',
          message: failedVerifications.map((entry) => entry.detail ?? entry.description).join('; '),
          details: { failed: failedVerifications },
        },
      };
      await this.deps.journal.append(record);
      return record;
    }

    const record: ExecutionRecord = {
      executionId,
      skillId: manifest.id,
      skillVersion: manifest.version,
      status: 'success',
      summary: result.summary,
      startedAt: startedAt.toISOString(),
      durationMs: Date.now() - started,
      projectRevisionBefore: revisionBefore,
      projectRevisionAfter: revisionAfter,
      verifications,
      warnings: result.warnings ?? [],
      artifacts: result.artifacts ?? [],
      data: result.data,
    };
    await this.deps.journal.append(record);
    return record;
  }

  /** Run a plan step by step; stop at the first failure unless partial is allowed. */
  async executePlan(steps: PlanStep[], policy: ExecutionPolicy = {}): Promise<PlanExecution> {
    const records: ExecutionRecord[] = [];
    for (const step of steps) {
      const record = await this.execute({
        skillId: step.skillId,
        params: step.params ?? {},
        ...(step.version ? { version: step.version } : {}),
        policy,
      });
      records.push(record);
      if (record.status !== 'success') {
        return { status: records.length === 1 ? 'failed' : 'partial', records, stoppedAt: step.skillId };
      }
    }
    return { status: 'success', records };
  }

  /** Validate a request without running it. */
  check(
    request: ExecuteRequest,
    options: { includePermissions?: boolean } = {},
  ): { ok: boolean; issues: string[]; params?: ParamValues } {
    const issues: string[] = [];
    const skill = this.deps.registry.get(request.skillId, request.version ?? '*');
    if (!skill) return { ok: false, issues: [`Skill "${request.skillId}" is not registered.`] };
    try {
      this.deps.dependencies.assertResolvable(skill.manifest.id);
    } catch (error) {
      issues.push((error as Error).message);
    }
    const validated = validateParams(skill.manifest.parameters, request.params ?? {});
    if (!validated.ok) issues.push(...validated.errors.map((issue) => `${issue.path}: ${issue.message}`));
    if (options.includePermissions !== false) {
      const permission = this.deps.permissions.check(skill.manifest.permissions);
      if (!permission.ok) issues.push(`Missing permissions: ${permission.missing.join(', ')}.`);
    }
    return issues.length === 0
      ? { ok: true, issues, params: validated.value }
      : { ok: false, issues };
  }

  /** Run parameter validation and throw on failure (used by the NLU resolver). */
  validateRequest(request: ExecuteRequest): ParamValues {
    const skill = this.deps.registry.require(request.skillId, request.version ?? '*');
    return assertValidParams(skill.manifest.parameters, request.params ?? {});
  }

  private fileExists(path: string, project: Project): boolean {
    if (path === this.deps.editor.lastSavedPath) return true;
    return project.id.length > 0 && this.deps.editor.lastSavedPath === path;
  }

  private async finishDirect(
    executionId: string,
    skill: Skill,
    startedAt: Date,
    started: number,
    revisionBefore: number,
    status: 'success' | 'failed',
    summary: string,
    error?: { code: string; message: string; details?: unknown },
    result?: { verifications?: import('./types.js').VerificationSpec[]; warnings?: string[]; artifacts?: import('./types.js').Artifact[]; data?: Record<string, unknown> },
  ): Promise<ExecutionRecord> {
    const after = this.deps.editor.snapshot();
    const verifications = runVerifications(result?.verifications ?? [], {
      before: after,
      after,
      data: result?.data,
      revisionBefore,
      revisionAfter: after.revision,
      fileExists: (path) => this.deps.editor.lastSavedPath === path,
    });
    const record: ExecutionRecord = {
      executionId,
      skillId: skill.manifest.id,
      skillVersion: skill.manifest.version,
      status,
      summary,
      startedAt: startedAt.toISOString(),
      durationMs: Date.now() - started,
      projectRevisionBefore: revisionBefore,
      projectRevisionAfter: after.revision,
      verifications,
      warnings: result?.warnings ?? [],
      artifacts: result?.artifacts ?? [],
      ...(result?.data ? { data: result.data } : {}),
      ...(error ? { error } : {}),
    };
    await this.deps.journal.append(record);
    return record;
  }
}
