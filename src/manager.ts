/**
 * AIVideoStudioSkills facade.
 *
 * One object that owns the registry, loader, permissions, dependencies,
 * editor, journal, engine and conversation context. The Android app and the
 * HTTP API both talk to this facade.
 */

import { resolve } from 'node:path';
import { AiProviderRegistry, createAiRegistryFromEnv } from './ai/provider.js';
import { AdapterManager } from './bridge/manager.js';
import { MediaAssetStore } from './assets/registry.js';
import { GenerationJobRunner } from './jobs/runner.js';
import { JobStore } from './jobs/store.js';
import { AiStudioPipeline } from './studio/pipeline.js';
import { EditAssistant } from './assistant/assistant.js';
import { FilmStudio } from './film/pipeline.js';
import { SkillDependencyManager } from './core/dependency.js';
import { SkillExecutionEngine, type ExecuteRequest, type PlanExecution, type PlanStep } from './core/engine.js';
import { ExecutionJournal } from './core/journal.js';
import { SkillLoader } from './core/loader.js';
import { SkillPermissionManager } from './core/permissions.js';
import type { SkillRegistry } from './core/registry.js';
import { SkillRegistry as Registry } from './core/registry.js';
import { DEFAULT_GRANTS } from './core/permissions.js';
import type {
  ExecutionPolicy,
  ExecutionRecord,
  ParamValues,
  Permission as PermissionType,
  SkillLogger,
  SkillManifest,
} from './core/types.js';
import { createBuiltinRegistry } from './skills/index.js';
import { EditorService } from './editor/editor.js';
import { ConversationContext, resolveCommand, type ActionPlan, type Resolution } from './nlu/index.js';
import { createProject, type Project } from './timeline/model.js';

export type { Permission } from './core/types.js';

export interface ManagerOptions {
  project?: Project;
  baseDir?: string;
  grants?: PermissionType[];
  hostCapabilities?: string[];
  journalPath?: string;
  aiRegistry?: AiProviderRegistry;
  externalSkillsDir?: string;
  logger?: SkillLogger;
  historyLimit?: number;
  /** Universal adapter bridge. Default: presets from the environment. */
  bridge?: AdapterManager;
  /** Folder for film project JSON files. Default: <baseDir>/films. */
  filmsDir?: string;
  /** Folder for the media asset library. Default: <baseDir>/assets. */
  assetsDir?: string;
  /** Folder for persistent generation jobs. Default: <baseDir>/jobs. */
  jobsDir?: string;
  /** Create the studio services (jobs, assets, pipeline). Default true. */
  studio?: boolean;
  /** Poll interval for provider jobs, in milliseconds. */
  jobPollIntervalMs?: number;
  /** Inject fetch for the job runner and asset downloads (tests). */
  fetchImpl?: typeof fetch;
}

export interface CommandOptions {
  approved?: boolean;
  dryRun?: boolean;
  locale?: 'id' | 'en';
  clipIds?: string[];
  cueId?: string;
}

export type CommandStatus =
  | 'executed'
  | 'dry_run'
  | 'clarify'
  | 'unknown'
  | 'rejected'
  | 'approval_required';

export interface CommandOutcome {
  status: CommandStatus;
  utterance: string;
  message: string;
  intentId?: string;
  skillId?: string;
  confidence?: number;
  explanation?: string;
  plan?: ActionPlan;
  record?: ExecutionRecord;
  question?: string;
  options?: string[];
  suggestions?: Array<{ skillId: string; name: string }>;
}

export interface SkillDetails {
  manifest: SkillManifest;
  versions: string[];
  ready: boolean;
  issues: string[];
}

export class AIVideoStudioSkills {
  readonly registry: SkillRegistry;
  readonly loader: SkillLoader;
  readonly permissions: SkillPermissionManager;
  readonly dependencies: SkillDependencyManager;
  readonly editor: EditorService;
  readonly journal: ExecutionJournal;
  readonly engine: SkillExecutionEngine;
  readonly ai: AiProviderRegistry;
  readonly bridge: AdapterManager;
  readonly film: FilmStudio;
  readonly assets: MediaAssetStore;
  readonly jobs: GenerationJobRunner;
  readonly studio: AiStudioPipeline;
  readonly context: ConversationContext = new ConversationContext();
  private loadReports: Array<{ source: string; loaded: number; rejected: unknown[] }> = [];

  private constructor(parts: {
    registry: SkillRegistry;
    loader: SkillLoader;
    permissions: SkillPermissionManager;
    dependencies: SkillDependencyManager;
    editor: EditorService;
    journal: ExecutionJournal;
    engine: SkillExecutionEngine;
    ai: AiProviderRegistry;
    bridge: AdapterManager;
    film: FilmStudio;
    assets: MediaAssetStore;
    jobs: GenerationJobRunner;
    studio: AiStudioPipeline;
  }) {
    this.registry = parts.registry;
    this.loader = parts.loader;
    this.permissions = parts.permissions;
    this.dependencies = parts.dependencies;
    this.editor = parts.editor;
    this.journal = parts.journal;
    this.engine = parts.engine;
    this.ai = parts.ai;
    this.bridge = parts.bridge;
    this.film = parts.film;
    this.assets = parts.assets;
    this.jobs = parts.jobs;
    this.studio = parts.studio;
  }

  /** Natural-language editing assistant bound to this manager. */
  get assistant(): EditAssistant {
    return new EditAssistant({ manager: this, pipeline: this.studio });
  }

  static async create(options: ManagerOptions = {}): Promise<AIVideoStudioSkills> {
    const registry = createBuiltinRegistry();
    const loader = new SkillLoader(registry);
    const permissions = new SkillPermissionManager(options.grants ?? DEFAULT_GRANTS);
    const project = options.project ?? createProject('Untitled project');
    const editor = new EditorService(project, {
      ...(options.baseDir ? { baseDir: options.baseDir } : {}),
      ...(options.historyLimit ? { historyLimit: options.historyLimit } : {}),
    });
    const journal = new ExecutionJournal(options.journalPath);
    const ai = options.aiRegistry ?? createAiRegistryFromEnv();
    const baseDir = options.baseDir ?? '.aivs';
    const bridge = options.bridge ?? new AdapterManager();
    const film = new FilmStudio({
      bridge,
      rootDir: options.filmsDir ?? resolve(baseDir, 'films'),
    });
    const assets = new MediaAssetStore(options.assetsDir ?? resolve(baseDir, 'assets'), {
      ...(options.fetchImpl ? { fetchImpl: options.fetchImpl } : {}),
    });
    const jobs = new GenerationJobRunner({
      store: new JobStore(options.jobsDir ?? resolve(baseDir, 'jobs')),
      bridge,
      ...(options.fetchImpl ? { fetchImpl: options.fetchImpl } : {}),
      ...(options.jobPollIntervalMs !== undefined ? { pollIntervalMs: options.jobPollIntervalMs } : {}),
    });
    const studio = new AiStudioPipeline({ bridge, jobs, assets, editor });
    const dependencies = new SkillDependencyManager(
      registry.all().map((skill) => skill.manifest),
      options.hostCapabilities ?? ['media3-transformer', 'mediacodec', 'opengl-es', 'room', 'saf'],
    );
    const engine = new SkillExecutionEngine({
      registry,
      permissions,
      dependencies,
      journal,
      editor,
      ai,
      bridge,
      studio: options.studio === false ? undefined : { jobs, assets },
      ...(options.logger ? { logger: options.logger } : {}),
    });
    const manager = new AIVideoStudioSkills({
      registry,
      loader,
      permissions,
      dependencies,
      editor,
      journal,
      engine,
      ai,
      bridge,
      film,
      assets,
      jobs,
      studio,
    });
    if (options.externalSkillsDir) {
      const reports = await loader.loadExternal(options.externalSkillsDir);
      manager.loadReports.push(
        ...reports.map((report) => ({ source: report.source, loaded: report.loaded.length, rejected: report.rejected })),
      );
      manager.dependencies.setHostCapabilities([
        ...(options.hostCapabilities ?? ['media3-transformer', 'mediacodec', 'opengl-es', 'room', 'saf']),
      ]);
    }
    return manager;
  }

  /** All built-in skills, plus external ones that passed validation. */
  listSkills(): SkillManifest[] {
    return this.registry.all().map((skill) => skill.manifest);
  }

  searchSkills(query: string, limit = 10): Array<{ skillId: string; name: string; score: number }> {
    return this.registry.search(query, limit).map((entry) => ({
      skillId: entry.manifest.id,
      name: entry.manifest.name,
      score: entry.score,
    }));
  }

  skillDetails(skillId: string): SkillDetails | undefined {
    const skill = this.registry.get(skillId);
    if (!skill) return undefined;
    const checked = this.engine.check({ skillId });
    return {
      manifest: skill.manifest,
      versions: this.registry.versions(skillId),
      ready: checked.ok,
      issues: checked.issues,
    };
  }

  /** Resolve a sentence without running it. */
  resolve(text: string, options: CommandOptions = {}): Resolution {
    if (options.clipIds) this.context.select(options.clipIds, options.cueId);
    return resolveCommand({
      text,
      project: this.editor.project,
      context: this.context,
      paramNames: (skillId) => {
        const skill = this.registry.get(skillId);
        return skill ? Object.keys(skill.manifest.parameters) : undefined;
      },
      validate: (skillId, params) => {
        const checked = this.engine.check({ skillId, params }, { includePermissions: false });
        return checked.ok
          ? { ok: true, issues: [], params: checked.params }
          : { ok: false, issues: checked.issues };
      },
      search: (query) =>
        this.searchSkills(query, 5).map((entry) => ({ skillId: entry.skillId, name: entry.name })),
    });
  }

  /** Understand a command, run the matching skill, report the result. */
  async handleCommand(text: string, options: CommandOptions = {}): Promise<CommandOutcome> {
    const resolution = this.resolve(text, options);
    if (resolution.status === 'unknown') {
      this.context.remember({ utterance: text, status: 'unknown' });
      return {
        status: 'unknown',
        utterance: text,
        message: resolution.message,
        suggestions: resolution.suggestions,
      };
    }
    if (resolution.status === 'clarify') {
      this.context.remember({
        utterance: text,
        status: 'clarify',
        ...(resolution.intentId ? { intentId: resolution.intentId } : {}),
        ...(resolution.skillId ? { skillId: resolution.skillId } : {}),
      });
      return {
        status: 'clarify',
        utterance: text,
        message: resolution.explanation,
        question: resolution.question,
        options: resolution.options,
        confidence: resolution.confidence,
        ...(resolution.intentId ? { intentId: resolution.intentId } : {}),
        ...(resolution.skillId ? { skillId: resolution.skillId } : {}),
      };
    }

    const policy: ExecutionPolicy = {
      ...(options.approved !== undefined ? { approved: options.approved } : {}),
      ...(options.dryRun !== undefined ? { dryRun: options.dryRun } : {}),
      ...(options.locale ? { locale: options.locale } : {}),
    };
    const record = await this.engine.execute({
      skillId: resolution.skillId,
      params: resolution.params,
      policy,
    });

    this.context.remember({
      utterance: text,
      intentId: resolution.intentId,
      skillId: resolution.skillId,
      params: resolution.params,
      executionId: record.executionId,
      status: record.status,
    });
    if (record.status === 'success') {
      const clipIds = this.clipIdsFrom(resolution.params, record);
      if (clipIds.length > 0) this.context.select(clipIds);
    }

    const base = {
      utterance: text,
      intentId: resolution.intentId,
      skillId: resolution.skillId,
      confidence: resolution.confidence,
      explanation: resolution.explanation,
      plan: resolution.plan,
      record,
    };

    if (record.status === 'success') {
      return {
        ...base,
        status: options.dryRun ? 'dry_run' : 'executed',
        message: record.summary,
      };
    }
    const code = record.error?.code;
    if (code === 'APPROVAL_REQUIRED') {
      return {
        ...base,
        status: 'approval_required',
        message: record.error?.message ?? 'Persetujuan pengguna diperlukan sebelum perubahan dijalankan.',
      };
    }
    return {
      ...base,
      status: 'rejected',
      message: record.error?.message ?? record.summary,
    };
  }

  /** Run a skill directly, without natural language. */
  async executeSkill(skillId: string, params: ParamValues = {}, policy: ExecutionPolicy = {}): Promise<ExecutionRecord> {
    return this.engine.execute({ skillId, params, policy });
  }

  /** Run a multi-step plan; stops at the first failure. */
  async executePlan(steps: PlanStep[], policy: ExecutionPolicy = {}): Promise<PlanExecution> {
    return this.engine.executePlan(steps, policy);
  }

  project(): Project {
    return this.editor.project;
  }

  projectJSON(): string {
    return JSON.stringify(this.editor.project, null, 2);
  }

  loadReportsSummary(): Array<{ source: string; loaded: number; rejected: unknown[] }> {
    return [...this.loadReports];
  }

  private clipIdsFrom(params: ParamValues, record: ExecutionRecord): string[] {
    const data = record.data ?? {};
    if (typeof params.clipId === 'string') return [params.clipId];
    if (Array.isArray(params.clipIds)) return params.clipIds.filter((id): id is string => typeof id === 'string');
    if (typeof data.clipId === 'string') return [data.clipId];
    return [];
  }
}

/** Re-export a registry factory for tests and tools. */
export { Registry };
