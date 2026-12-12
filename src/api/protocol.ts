/**
 * JSON protocol shared by the HTTP server and the Android client.
 *
 * POST /api/command is the main entry point: it takes a sentence, resolves the
 * intent and runs the skill. POST /api/skill runs a skill with explicit
 * parameters. Every response has `ok` and a stable `status`.
 */

import type { AIVideoStudioSkills, CommandOutcome } from '../manager.js';
import type { ExecutionPolicy, ExecutionRecord, ParamValues } from '../core/types.js';
import type { PlanStep } from '../core/engine.js';
import type { UniversalCommand } from '../bridge/types.js';
import { FilmError } from '../film/errors.js';
import { AssetError } from '../assets/registry.js';
import { StudioError } from '../studio/pipeline.js';
import { BridgeError } from '../bridge/errors.js';
import { PROVIDER_ENV_VARS } from '../bridge/providers.js';
import type { FilmStage, FilmGenre } from '../film/types.js';

export interface ApiResponse {
  status: number;
  body: Record<string, unknown>;
}

export interface CommandBody {
  text?: string;
  approved?: boolean;
  dryRun?: boolean;
  clipIds?: string[];
  cueId?: string;
}

export interface SkillBody {
  skillId?: string;
  params?: ParamValues;
  approved?: boolean;
  dryRun?: boolean;
}

export interface PlanBody {
  steps?: PlanStep[];
  approved?: boolean;
}

export interface SelectBody {
  clipIds?: string[];
  cueId?: string;
}

export async function handleApiRequest(
  manager: AIVideoStudioSkills,
  method: string,
  path: string,
  body: unknown,
): Promise<ApiResponse> {
  try {
    return await route(manager, method.toUpperCase(), path, body);
  } catch (error) {
    return {
      status: 500,
      body: { ok: false, status: 'error', message: error instanceof Error ? error.message : String(error) },
    };
  }
}

async function route(
  manager: AIVideoStudioSkills,
  method: string,
  path: string,
  body: unknown,
): Promise<ApiResponse> {
  const url = new URL(path, 'http://local');
  const segments = url.pathname.split('/').filter((segment) => segment.length > 0);

  if (method === 'GET' && (url.pathname === '/api/health' || url.pathname === '/health')) {
    return {
      status: 200,
      body: {
        ok: true,
        status: 'ready',
        skills: manager.listSkills().length,
        aiProviders: manager.ai.list(),
        permissions: manager.permissions.list(),
        hostCapabilities: manager.dependencies.hostCapabilitiesList(),
        adapters: manager.bridge.catalog().adapters.length,
        configuredAdapters: manager.bridge.catalog().configured.length,
        providers: manager.bridge.providerStatuses().length,
        assets: (await manager.assets.list(1000)).length,
        jobs: (await manager.jobs.list(1000)).length,
      },
    };
  }

  if (method === 'GET' && url.pathname === '/api/skills') {
    return { status: 200, body: { ok: true, skills: manager.listSkills() } };
  }

  if (method === 'GET' && segments[0] === 'api' && segments[1] === 'skills' && segments[2]) {
    const details = manager.skillDetails(decodeURIComponent(segments[2]));
    if (!details) return { status: 404, body: { ok: false, status: 'not_found', message: 'Skill not found.' } };
    return { status: 200, body: { ok: true, skill: details } };
  }

  if (method === 'GET' && url.pathname === '/api/project') {
    return { status: 200, body: { ok: true, project: manager.project() } };
  }

  if (method === 'GET' && url.pathname === '/api/history') {
    return { status: 200, body: { ok: true, history: manager.editor.history(), depth: manager.editor.depth() } };
  }

  if (method === 'GET' && url.pathname === '/api/journal') {
    const limit = Number(url.searchParams.get('limit') ?? 20);
    return { status: 200, body: { ok: true, records: manager.journal.recent(Number.isFinite(limit) ? limit : 20), stats: manager.journal.stats() } };
  }

  if (method === 'GET' && url.pathname === '/api/context') {
    return { status: 200, body: { ok: true, context: manager.context.toJSON() } };
  }

  if (method === 'POST' && url.pathname === '/api/command') {
    const input = (body ?? {}) as CommandBody;
    if (typeof input.text !== 'string' || input.text.trim().length === 0) {
      return { status: 400, body: { ok: false, status: 'bad_request', message: 'Send {"text": "..."}.' } };
    }
    const outcome = await manager.handleCommand(input.text, {
      ...(input.approved !== undefined ? { approved: input.approved } : {}),
      ...(input.dryRun !== undefined ? { dryRun: input.dryRun } : {}),
      ...(input.clipIds ? { clipIds: input.clipIds } : {}),
      ...(input.cueId ? { cueId: input.cueId } : {}),
    });
    return { status: httpStatusFor(outcome), body: outcomeToBody(outcome) };
  }

  if (method === 'POST' && url.pathname === '/api/skill') {
    const input = (body ?? {}) as SkillBody;
    if (typeof input.skillId !== 'string') {
      return { status: 400, body: { ok: false, status: 'bad_request', message: 'Send {"skillId": "..."}.' } };
    }
    const record = await manager.executeSkill(input.skillId, input.params ?? {}, buildPolicy(input));
    return {
      status: record.status === 'success' ? 200 : record.status === 'rejected' ? 400 : 422,
      body: { ok: record.status === 'success', status: record.status, record },
    };
  }

  if (method === 'POST' && url.pathname === '/api/plan') {
    const input = (body ?? {}) as PlanBody;
    if (!Array.isArray(input.steps) || input.steps.length === 0) {
      return { status: 400, body: { ok: false, status: 'bad_request', message: 'Send {"steps": [{"skillId": "...", "params": {}}]}.' } };
    }
    const result = await manager.executePlan(input.steps, buildPolicy(input));
    return {
      status: result.status === 'success' ? 200 : 422,
      body: { ok: result.status === 'success', status: result.status, plan: result },
    };
  }

  if (method === 'POST' && url.pathname === '/api/select') {
    const input = (body ?? {}) as SelectBody;
    manager.context.select(input.clipIds ?? [], input.cueId);
    return { status: 200, body: { ok: true, status: 'selected', selection: manager.context.selection } };
  }

  if (segments[0] === 'api' && segments[1] === 'bridge') {
    return routeBridge(manager, method, segments, url, body);
  }

  if (segments[0] === 'api' && segments[1] === 'film') {
    return routeFilm(manager, method, segments, body);
  }

  if (segments[0] === 'api' && (segments[1] === 'providers' || segments[1] === 'jobs' || segments[1] === 'assets')) {
    return routeStudioAssets(manager, method, segments, url, body);
  }

  if (segments[0] === 'api' && (segments[1] === 'studio' || segments[1] === 'assistant')) {
    return routeStudio(manager, method, segments, body);
  }

  return { status: 404, body: { ok: false, status: 'not_found', message: `No route for ${method} ${url.pathname}` } };
}

async function routeBridge(
  manager: AIVideoStudioSkills,
  method: string,
  segments: string[],
  url: URL,
  body: unknown,
): Promise<ApiResponse> {
  if (method === 'GET' && segments.length === 3 && segments[2] === 'adapters') {
    return { status: 200, body: { ok: true, ...manager.bridge.catalog() } };
  }
  if (method === 'GET' && segments.length === 4 && segments[2] === 'adapters') {
    const adapterId = decodeURIComponent(segments[3]!);
    const adapter = manager.bridge.registry.get(adapterId);
    if (!adapter) {
      return { status: 404, body: { ok: false, status: 'not_found', message: `Adapter "${adapterId}" not found.` } };
    }
    return {
      status: 200,
      body: { ok: true, adapter: { manifest: adapter.manifest, status: adapter.status() } },
    };
  }
  if (method === 'GET' && segments.length === 3 && segments[2] === 'executions') {
    const limit = Number(url.searchParams.get('limit') ?? 20);
    return {
      status: 200,
      body: { ok: true, executions: manager.bridge.recentExecutions(Number.isFinite(limit) ? limit : 20) },
    };
  }
  if (method === 'GET' && segments.length === 3 && segments[2] === 'capabilities') {
    const command = url.searchParams.get('command');
    if (command) {
      return {
        status: 200,
        body: {
          ok: true,
          gap: manager.bridge.explain(command as UniversalCommand['kind']),
          matches: manager.bridge.match({ kind: command as UniversalCommand['kind'], prompt: 'probe' }),
        },
      };
    }
    const catalog = manager.bridge.catalog();
    return { status: 200, body: { ok: true, commands: catalog.commands } };
  }
  if (method === 'POST' && segments.length === 3 && segments[2] === 'command') {
    const input = (body ?? {}) as Partial<UniversalCommand> & { adapterId?: string; dryRun?: boolean; retries?: number };
    if (!input.kind) {
      return { status: 400, body: { ok: false, status: 'bad_request', message: 'Send a command with a "kind".' } };
    }
    const execution = await manager.bridge.execute(input as UniversalCommand, {
      ...(input.adapterId ? { adapterId: input.adapterId } : {}),
      ...(input.dryRun !== undefined ? { dryRun: input.dryRun } : {}),
      ...(input.retries !== undefined ? { retries: input.retries } : {}),
    });
    return {
      status: execution.status === 'failed' ? 422 : 200,
      body: { ok: execution.status !== 'failed', status: execution.status, execution },
    };
  }
  return { status: 404, body: { ok: false, status: 'not_found', message: 'No bridge route.' } };
}

async function routeFilm(
  manager: AIVideoStudioSkills,
  method: string,
  segments: string[],
  body: unknown,
): Promise<ApiResponse> {
  const studio = manager.film;
  try {
    if (method === 'GET' && segments.length === 2) {
      const projects = await studio.list();
      return { status: 200, body: { ok: true, projects } };
    }
    if (method === 'POST' && segments.length === 2) {
      const input = (body ?? {}) as {
        idea?: string;
        title?: string;
        genre?: FilmGenre;
        styleId?: FilmGenre;
        seed?: string | number;
        durationMinutes?: number;
        characterNames?: string[];
      };
      if (typeof input.idea !== 'string' || input.idea.trim().length < 3) {
        return { status: 400, body: { ok: false, status: 'bad_request', message: 'Send {"idea": "..."}.' } };
      }
      const film = await studio.create({ ...input, idea: input.idea });
      return { status: 201, body: { ok: true, status: 'created', film } };
    }
    if (segments.length < 3) {
      return { status: 404, body: { ok: false, status: 'not_found', message: 'No film route.' } };
    }
    const id = decodeURIComponent(segments[2]!);
    if (method === 'GET' && segments.length === 3) {
      const film = await studio.load(id);
      return { status: 200, body: { ok: true, film } };
    }
    if (method === 'GET' && segments.length === 4 && segments[3] === 'quality') {
      const film = await studio.load(id);
      const report = await studio.review(film.id);
      return { status: 200, body: { ok: true, report } };
    }
    if (method !== 'POST') {
      return { status: 405, body: { ok: false, status: 'method_not_allowed', message: 'Use POST.' } };
    }
    await studio.load(id);
    const action = segments[3];
    const input = (body ?? {}) as Record<string, unknown>;
    switch (action) {
      case 'advance': {
        const film = await studio.advance(id, {
          ...(input.force === true ? { force: true } : {}),
          ...(typeof input.reason === 'string' ? { reason: input.reason } : {}),
        });
        return { status: 200, body: { ok: true, stage: film.stage, film } };
      }
      case 'run-to': {
        if (typeof input.stage !== 'string') {
          return { status: 400, body: { ok: false, status: 'bad_request', message: 'Send {"stage": "export"}.' } };
        }
        const film = await studio.runTo(id, input.stage as FilmStage, {
          ...(input.force === true ? { force: true } : {}),
          ...(typeof input.reason === 'string' ? { reason: input.reason } : {}),
        });
        return { status: 200, body: { ok: true, stage: film.stage, film } };
      }
      case 'pause':
        return { status: 200, body: { ok: true, film: await studio.pause(id) } };
      case 'resume':
        return { status: 200, body: { ok: true, film: await studio.resume(id) } };
      case 'save':
        return { status: 200, body: { ok: true, ...(await studio.save(id)) } };
      case 'review':
        return { status: 200, body: { ok: true, report: await studio.review(id) } };
      case 'generate-scenes': {
        const film = await studio.load(id);
        const result = await studio.generateAll(film.id, {
          ...(typeof input.adapterId === 'string' ? { adapterId: input.adapterId } : {}),
          ...(input.dryRun === true ? { dryRun: true } : {}),
          ...(Array.isArray(input.sceneIds) ? { sceneIds: input.sceneIds as string[] } : {}),
          ...(input.onlyMissing === true ? { onlyMissing: true } : {}),
          ...(typeof input.maxShots === 'number' ? { maxShots: input.maxShots } : {}),
        });
        return {
          status: 200,
          body: {
            ok: result.failed === 0,
            generated: result.generated,
            pending: result.pending,
            failed: result.failed,
            skipped: result.skipped,
            limitations: result.limitations,
            film: result.film,
          },
        };
      }
      case 'regenerate-scene': {
        if (typeof input.sceneId !== 'string') {
          return { status: 400, body: { ok: false, status: 'bad_request', message: 'Send {"sceneId": "..."}.' } };
        }
        const result = await studio.regenerateScene(id, input.sceneId, {
          ...(typeof input.adapterId === 'string' ? { adapterId: input.adapterId } : {}),
          ...(input.dryRun === true ? { dryRun: true } : {}),
        });
        return { status: 200, body: { ok: result.failed === 0, ...result } };
      }
      case 'revise-dialogue': {
        if (typeof input.lineId !== 'string' || typeof input.instruction !== 'string') {
          return { status: 400, body: { ok: false, status: 'bad_request', message: 'Send lineId and instruction.' } };
        }
        const result = await studio.reviseDialogue(id, {
          lineId: input.lineId,
          instruction: input.instruction,
          ...(typeof input.sceneId === 'string' ? { sceneId: input.sceneId } : {}),
        });
        return { status: 200, body: { ok: true, line: result.line, change: result.change, film: result.film } };
      }
      case 'camera': {
        if (typeof input.sceneId !== 'string' || typeof input.shotId !== 'string' || typeof input.reason !== 'string') {
          return { status: 400, body: { ok: false, status: 'bad_request', message: 'Send sceneId, shotId and reason.' } };
        }
        const result = await studio.changeCamera(id, {
          sceneId: input.sceneId,
          shotId: input.shotId,
          reason: input.reason,
          ...(typeof input.shotSize === 'string' ? { shotSize: input.shotSize as never } : {}),
          ...(typeof input.movement === 'string' ? { movement: input.movement as never } : {}),
          ...(typeof input.angle === 'string' ? { angle: input.angle as never } : {}),
          ...(typeof input.lensMm === 'number' ? { lensMm: input.lensMm } : {}),
        });
        return { status: 200, body: { ok: true, shot: result.shot, film: result.film } };
      }
      case 'costume': {
        if (
          typeof input.characterId !== 'string' ||
          typeof input.field !== 'string' ||
          typeof input.value !== 'string' ||
          typeof input.reason !== 'string'
        ) {
          return { status: 400, body: { ok: false, status: 'bad_request', message: 'Send characterId, field, value and reason.' } };
        }
        const film = await studio.changeCostume(id, {
          characterId: input.characterId,
          field: input.field as 'costume' | 'hair' | 'face' | 'bodyType' | 'colors',
          value: input.value,
          reason: input.reason,
          ...(typeof input.fromSceneId === 'string' ? { fromSceneId: input.fromSceneId } : {}),
        });
        return { status: 200, body: { ok: true, film } };
      }
      case 'duration': {
        if (typeof input.minutes !== 'number') {
          return { status: 400, body: { ok: false, status: 'bad_request', message: 'Send {"minutes": 2}.' } };
        }
        const result = await studio.setDuration(id, input.minutes);
        return { status: 200, body: { ok: true, scale: result.scale, film: result.film } };
      }
      case 'export': {
        const plan = await studio.exportPlan(id, {
          ...(input.force === true ? { force: true } : {}),
          ...(typeof input.reason === 'string' ? { reason: input.reason } : {}),
        });
        return { status: 200, body: { ok: true, status: 'export_planned', export: plan } };
      }
      case 'continuity': {
        return { status: 200, body: { ok: true, issues: studio.continuity(id) } };
      }
      default:
        return { status: 404, body: { ok: false, status: 'not_found', message: `Unknown film action "${action}".` } };
    }
  } catch (error) {
    return filmErrorResponse(error);
  }
}

function filmErrorResponse(error: unknown): ApiResponse {
  if (error instanceof FilmError) {
    const status =
      error.filmCode === 'FILM_NOT_FOUND' ||
      error.filmCode === 'SCENE_NOT_FOUND' ||
      error.filmCode === 'SHOT_NOT_FOUND' ||
      error.filmCode === 'LINE_NOT_FOUND' ||
      error.filmCode === 'CHARACTER_NOT_FOUND'
        ? 404
        : error.filmCode === 'STAGE_BLOCKED'
          ? 409
          : error.filmCode === 'QUALITY_FAILED' || error.filmCode === 'CONTINUITY_VIOLATION'
            ? 422
            : 400;
    return {
      status,
      body: {
        ok: false,
        status: 'film_error',
        error: { code: error.filmCode, message: error.message, details: error.details },
      },
    };
  }
  return {
    status: 500,
    body: { ok: false, status: 'error', message: error instanceof Error ? error.message : String(error) },
  };
}

function buildPolicy(input: { approved?: boolean; dryRun?: boolean }): ExecutionPolicy {
  return {
    ...(input.approved !== undefined ? { approved: input.approved } : {}),
    ...(input.dryRun !== undefined ? { dryRun: input.dryRun } : {}),
  };
}

function httpStatusFor(outcome: CommandOutcome): number {
  switch (outcome.status) {
    case 'executed':
    case 'dry_run':
      return 200;
    case 'clarify':
      return 200;
    case 'approval_required':
      return 202;
    case 'unknown':
      return 200;
    default:
      return 422;
  }
}

async function routeStudioAssets(
  manager: AIVideoStudioSkills,
  method: string,
  segments: string[],
  url: URL,
  body: unknown,
): Promise<ApiResponse> {
  const area = segments[1];
  const id = segments[2] ? decodeURIComponent(segments[2]) : '';
  const action = segments[3];
  const input = (body ?? {}) as Record<string, unknown>;
  try {
    if (area === 'providers') {
      if (method === 'GET' && !id) {
        return {
          status: 200,
          body: {
            ok: true,
            providers: manager.bridge.providerStatuses(),
            env: PROVIDER_ENV_VARS,
            costs: manager.bridge.costSummary(),
            catalog: manager.bridge.catalog(),
          },
        };
      }
      if (method === 'POST' && id && action === 'probe') {
        const report = await manager.bridge.probe(id);
        return { status: 200, body: { ok: report.verified, provider: report } };
      }
      return { status: 404, body: { ok: false, status: 'not_found', message: 'No provider route.' } };
    }

    if (area === 'jobs') {
      if (method === 'GET' && !id) {
        const limit = Number(url.searchParams.get('limit') ?? 20);
        return { status: 200, body: { ok: true, jobs: await manager.jobs.list(Number.isFinite(limit) ? limit : 20) } };
      }
      if (method === 'POST' && !id) {
        if (!input.kind) {
          return { status: 400, body: { ok: false, status: 'bad_request', message: 'Send a command with a "kind".' } };
        }
        const job = await manager.jobs.create(input as never, {
          ...(typeof input.adapterId === 'string' ? { adapterId: input.adapterId } : {}),
        });
        const submitted = await manager.jobs.submit(job.id);
        return {
          status: submitted.status === 'FAILED' ? 422 : 202,
          body: { ok: submitted.status !== 'FAILED', status: submitted.status, job: submitted },
        };
      }
      if (id === 'resume' && method === 'POST') {
        const resumed = await manager.studio.resume();
        return { status: 200, body: { ok: true, ...resumed } };
      }
      if (method === 'GET' && id) {
        const job = await manager.jobs.get(id);
        if (!job) return { status: 404, body: { ok: false, status: 'not_found', message: `Job "${id}" not found.` } };
        return { status: 200, body: { ok: true, job } };
      }
      if (method === 'POST' && id && action === 'cancel') {
        return { status: 200, body: { ok: true, job: await manager.jobs.cancel(id) } };
      }
      if (method === 'POST' && id && action === 'webhook') {
        return { status: 200, body: { ok: true, job: await manager.jobs.applyWebhook(id, input) } };
      }
      if (method === 'POST' && id && action === 'wait') {
        return {
          status: 200,
          body: { ok: true, job: await manager.jobs.run(id, { pollIntervalMs: 50 }) },
        };
      }
      return { status: 404, body: { ok: false, status: 'not_found', message: 'No job route.' } };
    }

    if (method === 'GET' && id === 'missing') {
      return { status: 200, body: { ok: true, assets: await manager.assets.missing() } };
    }
    if (method === 'GET' && !id) {
      const query = url.searchParams.get('q');
      const assets = query ? await manager.assets.search(query) : await manager.assets.list(100);
      return { status: 200, body: { ok: true, assets } };
    }
    if (method === 'POST' && !id) {
      if (typeof input.url === 'string') {
        const asset = await manager.assets.download(input.url, {
          ...(typeof input.label === 'string' ? { label: input.label } : {}),
          ...(Array.isArray(input.tags) ? { tags: input.tags.map(String) } : {}),
        });
        return { status: 201, body: { ok: true, asset } };
      }
      if (typeof input.path === 'string') {
        const asset = await manager.assets.importFile(input.path, {
          ...(typeof input.label === 'string' ? { label: input.label } : {}),
          ...(Array.isArray(input.tags) ? { tags: input.tags.map(String) } : {}),
        });
        return { status: 201, body: { ok: true, asset } };
      }
      return { status: 400, body: { ok: false, status: 'bad_request', message: 'Send {"path": "..."} or {"url": "..."}.' } };
    }
    if (method === 'GET' && id) {
      return { status: 200, body: { ok: true, asset: await manager.assets.get(id) } };
    }
    if (method === 'POST' && id && action === 'rename') {
      return { status: 200, body: { ok: true, asset: await manager.assets.rename(id, String(input.label ?? '')) } };
    }
    if (method === 'POST' && id && action === 'duplicate') {
      return {
        status: 201,
        body: { ok: true, asset: await manager.assets.duplicate(id, typeof input.label === 'string' ? input.label : undefined) },
      };
    }
    if (method === 'POST' && id && action === 'relink') {
      if (typeof input.path !== 'string') {
        return { status: 400, body: { ok: false, status: 'bad_request', message: 'Send {"path": "..."}.' } };
      }
      return { status: 200, body: { ok: true, asset: await manager.assets.relink(id, input.path) } };
    }
    if (method === 'POST' && id && action === 'delete') {
      return {
        status: 200,
        body: { ok: true, ...(await manager.assets.delete(id, { approved: input.approved === true })) },
      };
    }
    return { status: 404, body: { ok: false, status: 'not_found', message: 'No asset route.' } };
  } catch (error) {
    return studioErrorResponse(error);
  }
}

async function routeStudio(
  manager: AIVideoStudioSkills,
  method: string,
  segments: string[],
  body: unknown,
): Promise<ApiResponse> {
  if (method !== 'POST') {
    return { status: 405, body: { ok: false, status: 'method_not_allowed', message: 'Use POST.' } };
  }
  const input = (body ?? {}) as Record<string, unknown>;
  try {
    if (segments[1] === 'assistant') {
      const text = typeof input.text === 'string' ? input.text.trim() : '';
      if (text.length === 0) {
        return { status: 400, body: { ok: false, status: 'bad_request', message: 'Send {"text": "..."}.' } };
      }
      if (segments[2] === 'plan') {
        return { status: 200, body: { ok: true, plan: manager.assistant.plan(text) } };
      }
      const result = await manager.assistant.command(text, {
        ...(input.approved !== undefined ? { approved: input.approved === true } : {}),
        ...(Array.isArray(input.clipIds) ? { clipIds: input.clipIds.map(String) } : {}),
      });
      return {
        status: result.status === 'rejected' ? 422 : result.status === 'approval_required' ? 202 : 200,
        body: { ok: result.status === 'executed', ...result },
      };
    }

    if (segments[2] === 'plan') {
      return {
        status: 200,
        body: { ok: true, ...manager.studio.plan(input as never) },
      };
    }
    if (segments[2] === 'resume') {
      return { status: 200, body: { ok: true, ...(await manager.studio.resume()) } };
    }
    if (segments[2] === 'generate') {
      if (typeof input.prompt !== 'string' || input.prompt.trim().length < 3) {
        return { status: 400, body: { ok: false, status: 'bad_request', message: 'Send {"prompt": "..."}.' } };
      }
      const result = await manager.studio.produce(input as never);
      return {
        status: 200,
        body: {
          ok: true,
          status: result.status,
          message: result.message,
          adapterId: result.adapterId,
          jobId: result.job.id,
          asset: result.asset,
          clipId: result.clipId,
          limitations: result.limitations,
          project: result.project,
        },
      };
    }
    return { status: 404, body: { ok: false, status: 'not_found', message: 'No studio route.' } };
  } catch (error) {
    return studioErrorResponse(error);
  }
}

function studioErrorResponse(error: unknown): ApiResponse {
  if (error instanceof StudioError) {
    const status = error.studioCode === 'JOB_FAILED' || error.studioCode === 'NO_CAPABLE_ADAPTER' ? 422 : 400;
    return {
      status,
      body: {
        ok: false,
        status: 'studio_error',
        error: { code: error.studioCode, message: error.message, details: error.details },
      },
    };
  }
  if (error instanceof AssetError) {
    const status =
      error.assetCode === 'ASSET_NOT_FOUND' ? 404 : error.assetCode === 'ASSET_APPROVAL_REQUIRED' ? 409 : 422;
    return {
      status,
      body: { ok: false, status: 'asset_error', error: { code: error.assetCode, message: error.message, details: error.details } },
    };
  }
  if (error instanceof BridgeError) {
    return {
      status: error.bridgeCode === 'ADAPTER_NOT_FOUND' ? 404 : 422,
      body: { ok: false, status: 'provider_error', error: { code: error.bridgeCode, message: error.message, details: error.details } },
    };
  }
  return {
    status: 500,
    body: { ok: false, status: 'error', message: error instanceof Error ? error.message : String(error) },
  };
}

export function outcomeToBody(outcome: CommandOutcome): Record<string, unknown> {
  const body: Record<string, unknown> = {
    ok: outcome.status === 'executed' || outcome.status === 'dry_run',
    status: outcome.status,
    message: outcome.message,
    utterance: outcome.utterance,
  };
  if (outcome.skillId) body.skillId = outcome.skillId;
  if (outcome.intentId) body.intentId = outcome.intentId;
  if (outcome.confidence !== undefined) body.confidence = outcome.confidence;
  if (outcome.question) body.question = outcome.question;
  if (outcome.options) body.options = outcome.options;
  if (outcome.suggestions) body.suggestions = outcome.suggestions;
  if (outcome.plan) body.plan = outcome.plan;
  if (outcome.record) body.record = summarizeRecord(outcome.record);
  return body;
}

export function summarizeRecord(record: ExecutionRecord): Record<string, unknown> {
  return {
    executionId: record.executionId,
    skillId: record.skillId,
    skillVersion: record.skillVersion,
    status: record.status,
    summary: record.summary,
    durationMs: record.durationMs,
    projectRevisionBefore: record.projectRevisionBefore,
    projectRevisionAfter: record.projectRevisionAfter,
    verifications: record.verifications,
    warnings: record.warnings,
    artifacts: record.artifacts.map((artifact) => ({
      kind: artifact.kind,
      name: artifact.name,
      ...(artifact.mimeType ? { mimeType: artifact.mimeType } : {}),
      ...(artifact.content ? { content: artifact.content } : {}),
    })),
    data: record.data,
    ...(record.error ? { error: record.error } : {}),
  };
}
