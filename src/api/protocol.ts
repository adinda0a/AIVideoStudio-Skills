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

  return { status: 404, body: { ok: false, status: 'not_found', message: `No route for ${method} ${url.pathname}` } };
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
