/**
 * Command resolver: turns a natural language command into one skill call with
 * validated parameters, or asks a clarification question.
 */

import { allClips, findClip, type Project } from '../timeline/model.js';
import type { ParamValues } from '../core/types.js';
import { extractEntities } from './entities.js';
import { fuzzyFix, normalize } from './normalize.js';
import { INTENT_RULES, VOCABULARY, scoreRule, type IntentRule } from './lexicon.js';
import type { ConversationContext } from './context.js';

export interface PlanStep {
  skillId: string;
  params: ParamValues;
}

export interface ActionPlan {
  goal: string;
  steps: PlanStep[];
  rationale: string;
}

export interface Alternative {
  skillId: string;
  name: string;
  confidence: number;
}

export type Resolution =
  | {
      status: 'ready';
      intentId: string;
      skillId: string;
      params: ParamValues;
      confidence: number;
      explanation: string;
      plan: ActionPlan;
      alternatives: Alternative[];
    }
  | {
      status: 'clarify';
      intentId?: string;
      skillId?: string;
      question: string;
      options: string[];
      confidence: number;
      explanation: string;
    }
  | {
      status: 'unknown';
      message: string;
      suggestions: Array<{ skillId: string; name: string }>;
    };

export interface ResolveOptions {
  text: string;
  project: Project;
  context: ConversationContext;
  /** Parameter names of a skill, used to avoid sending unsupported keys. */
  paramNames?: (skillId: string) => string[] | undefined;
  /** Validate the built parameters (the manager passes the engine check). */
  validate?: (
    skillId: string,
    params: ParamValues,
  ) => { ok: boolean; issues: string[]; params?: ParamValues };
  /** Free-text skill search for unknown commands. */
  search?: (text: string) => Array<{ skillId: string; name: string }>;
}

const CONFIDENCE_BY_SCORE = (score: number): number => {
  if (score >= 10) return 0.95;
  if (score >= 7) return 0.86;
  if (score >= 4) return 0.72;
  return 0;
};

export function resolveCommand(options: ResolveOptions): Resolution {
  const normalized = normalize(options.text);
  const fixedTokens = normalized.tokens.map((token) => fuzzyFix(token, VOCABULARY));
  const searchText = fixedTokens.join(' ');
  const entities = extractEntities(searchText);

  const scored = INTENT_RULES.map((rule) => ({ rule, ...scoreRule(rule, searchText) }))
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score);

  if (scored.length === 0) {
    return {
      status: 'unknown',
      message: 'Saya belum paham perintah itu. Coba sebutkan tindakan yang jelas, misalnya "potong awal 1 detik".',
      suggestions: options.search ? options.search(normalized.text).slice(0, 5) : [],
    };
  }

  const best = scored[0]!;
  const runnerUp = scored[1];
  let confidence = CONFIDENCE_BY_SCORE(best.score);
  if (runnerUp && best.score - runnerUp.score <= 2) confidence = Math.max(0.4, confidence - 0.18);
  if (best.matched.every((phrase) => phrase.split(' ').length === 1)) confidence = Math.min(confidence, 0.8);

  if (confidence < 0.4) {
    return {
      status: 'unknown',
      message: 'Perintah itu terlalu umum. Sebutkan aksi dan bagian yang ingin diubah.',
      suggestions: options.search ? options.search(normalized.text).slice(0, 5) : [],
    };
  }

  const rule = best.rule;
  const build = rule.build({ project: options.project, entities, context: options.context, text: searchText });
  const params: ParamValues = { ...build };
  const paramNames = options.paramNames?.(rule.skillId);

  if (rule.needs) {
    const need = rule.needs({ project: options.project, entities, context: options.context, text: searchText });
    if (need) {
      return {
        status: 'clarify',
        intentId: rule.intent,
        skillId: rule.skillId,
        question: need.question,
        options: need.options,
        confidence,
        explanation: `Saya mengenali perintah "${rule.description.toLowerCase()}", tetapi ada informasi yang kurang.`,
      };
    }
  }

  if (rule.clipTarget !== 'none') {
    const target = resolveTarget(rule, options.project, options.context);
    if (target.status === 'ambiguous') {
      return {
        status: 'clarify',
        intentId: rule.intent,
        skillId: rule.skillId,
        question: `Klip mana yang dimaksud? Ada ${target.candidates.length} klip di timeline.`,
        options: [...target.candidates.slice(0, 4), 'Semua klip'],
        confidence,
        explanation: 'Target klip belum jelas.',
      };
    }
    if (target.status === 'ok') {
      if (target.clipIds.length === 1) {
        if (!paramNames || paramNames.includes('clipId')) params.clipId = target.clipIds[0];
        else if (paramNames.includes('clipIds')) params.clipIds = target.clipIds;
      } else if (!paramNames || paramNames.includes('clipIds')) {
        params.clipIds = target.clipIds;
      }
    }
  }

  if (rule.skillId === 'audio.duck_music') {
    const audioClips = options.project.tracks
      .filter((track) => track.kind === 'audio')
      .flatMap((track) => track.clips);
    if (audioClips.length >= 2) {
      const music = audioClips[0]!;
      const voice = audioClips.find((clip) => clip.id !== music.id)!;
      params.musicClipId = music.id;
      params.voiceClipId = voice.id;
    }
  }

  const explanation = `Perintah dikenali sebagai ${rule.description.toLowerCase()} dan dijalankan lewat skill ${rule.skillId}.`;
  if (options.validate) {
    const checked = options.validate(rule.skillId, params);
    if (!checked.ok) {
      return {
        status: 'clarify',
        intentId: rule.intent,
        skillId: rule.skillId,
        question: `Saya perlu detail lain: ${checked.issues.join(' ')}`,
        options: rule.clipTarget === 'none' ? ['Batalkan'] : ['Pilih klip lain', 'Batalkan'],
        confidence: Math.max(0.3, confidence - 0.2),
        explanation,
      };
    }
    return {
      status: 'ready',
      intentId: rule.intent,
      skillId: rule.skillId,
      params: checked.params ?? params,
      confidence,
      explanation,
      plan: planFor(rule, checked.params ?? params),
      alternatives: alternativesFrom(scored.slice(1, 4)),
    };
  }

  return {
    status: 'ready',
    intentId: rule.intent,
    skillId: rule.skillId,
    params,
    confidence,
    explanation,
    plan: planFor(rule, params),
    alternatives: alternativesFrom(scored.slice(1, 4)),
  };
}

type TargetResult =
  | { status: 'ok'; clipIds: string[] }
  | { status: 'ambiguous'; candidates: string[] }
  | { status: 'none' };

function resolveTarget(rule: IntentRule, project: Project, context: ConversationContext): TargetResult {
  const videoClips = project.tracks
    .filter((track) => track.kind !== 'audio')
    .flatMap((track) => track.clips);
  const fromContext = context.resolveClips().filter((id) => findClip(project, id) !== undefined);
  const pool = videoClips.length > 0 ? videoClips : allClips(project);
  if (pool.length === 0) return { status: 'none' };

  if (rule.clipTarget === 'all') {
    return { status: 'ok', clipIds: fromContext.length > 0 ? fromContext : pool.map((clip) => clip.id) };
  }

  if (fromContext.length === 1) return { status: 'ok', clipIds: fromContext };
  if (fromContext.length > 1) {
    return {
      status: 'ambiguous',
      candidates: fromContext
        .map((id) => findClip(project, id)?.clip.name)
        .filter((name): name is string => typeof name === 'string'),
    };
  }
  if (pool.length === 1) return { status: 'ok', clipIds: [pool[0]!.id] };
  return { status: 'ambiguous', candidates: pool.map((clip) => clip.name) };
}

function planFor(rule: IntentRule, params: ParamValues): ActionPlan {
  return {
    goal: rule.description,
    steps: [{ skillId: rule.skillId, params }],
    rationale: `Command dipetakan ke ${rule.skillId}. Parameter sudah diisi dari perintah dan konteks percakapan.`,
  };
}

function alternativesFrom(scored: Array<{ rule: IntentRule; score: number }>): Alternative[] {
  return scored.map((entry) => ({
    skillId: entry.rule.skillId,
    name: entry.rule.description,
    confidence: CONFIDENCE_BY_SCORE(entry.score),
  }));
}
