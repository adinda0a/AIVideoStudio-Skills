/**
 * AI editing assistant.
 *
 * It turns a short sentence into one concrete operation on the current
 * project, resolves the clip the user means, asks for approval before a risky
 * action, runs the operation through the engine (which verifies the change and
 * keeps manual edits safe), and reports whether the project really changed.
 *
 * The parser is deterministic and offline. It is not an LLM and does not guess
 * when the target is ambiguous.
 */

import type { AIVideoStudioSkills } from '../manager.js';
import type { SkillResult } from '../core/types.js';
import type { Clip, Project } from '../timeline/model.js';
import { allClips, findClip } from '../timeline/model.js';
import { round } from '../timeline/math.js';
import type { AiStudioPipeline } from '../studio/pipeline.js';
import { StudioError } from '../studio/pipeline.js';

export interface AssistantOptions {
  manager: AIVideoStudioSkills;
  pipeline?: AiStudioPipeline;
}

export interface AssistantStep {
  skillId: string;
  params: Record<string, unknown>;
}

export interface AssistantPlan {
  steps: AssistantStep[];
  targetClipIds: string[];
  needsApproval: boolean;
  reason?: string;
  questions: string[];
}

export type AssistantStatus =
  | 'executed'
  | 'approval_required'
  | 'clarify'
  | 'unknown'
  | 'rejected'
  | 'partial';

export interface AssistantResult {
  status: AssistantStatus;
  message: string;
  plan?: AssistantPlan;
  records: Array<{ skillId: string; status: string; summary: string }>;
  revisionBefore: number;
  revisionAfter: number;
  changed: boolean;
  canUndo: boolean;
  undoLabel?: string;
  assetId?: string;
  clipId?: string;
}

const ORDINALS: Array<[RegExp, number]> = [
  [/\bpertama\b|\b1\b/, 1],
  [/\bkedua\b|\bke-?2\b|\b2\b/, 2],
  [/\bketiga\b|\bke-?3\b|\b3\b/, 3],
  [/\bkeempat\b|\bke-?4\b|\b4\b/, 4],
  [/\bkelima\b|\bke-?5\b|\b5\b/, 5],
];

const MUSIC = /\b(musik|music|lagu)\b/i;
const AUDIO = /\b(audio|suara|vo|narasi)\b/i;
const SAVE = /\b(simpan|save)\b.*\b(project|proyek)\b|\b(simpan|save)\b/i;

export class EditAssistant {
  private readonly manager: AIVideoStudioSkills;
  private readonly pipeline: AiStudioPipeline | undefined;

  constructor(options: AssistantOptions) {
    this.manager = options.manager;
    this.pipeline = options.pipeline;
  }

  /** Read the sentence and say what would happen. Runs nothing. */
  plan(text: string): AssistantPlan {
    const project = this.manager.project();
    const normalized = text.toLowerCase().trim();
    const target = this.targetFor(project, normalized);
    const steps: AssistantStep[] = [];
    const questions: string[] = [];
    let needsApproval = false;
    let reason: string | undefined;

    const trim = /(?:potong|trim|hilangkan|buang|cut)\s+(?:bagian\s+)?(awal|depan|start|akhir|belakang|end)\s*(?:selama\s*)?(\d+(?:[.,]\d+)?)\s*(?:detik|second|s)\b/.exec(
      normalized,
    );
    if (trim) {
      const edge = /akhir|belakang|end/.test(trim[1]!) ? 'end' : 'start';
      steps.push({
        skillId: 'video.trim',
        params: { edge, amount: Number(trim[2]!.replace(',', '.')) },
      });
    }

    const speed = /(?:percepat|speed\s*up|perlambat|slow\s*motion)\b.*?(\d+(?:[.,]\d+)?)\s*(?:kali|x)\b/.exec(normalized);
    if (!trim && speed) {
      const slow = /perlambat|slow/.test(normalized);
      const factor = Number(speed[1]!.replace(',', '.'));
      steps.push({
        skillId: slow ? 'video.slow_motion' : 'video.speed',
        params: { speed: slow ? round(1 / factor, 3) : factor },
      });
    }

    if (MUSIC.test(normalized) && /(tambah|buat|pasang|add|generate)/.test(normalized) && !/volume/.test(normalized)) {
      steps.push({ skillId: 'studio.music', params: { prompt: text } });
      needsApproval = true;
      reason = 'Generating music calls a paid provider and adds a new clip.';
    }

    if (/subtitle\s*(otomatis|automatic)|auto\s*subtitle|caption\s*otomatis/.test(normalized)) {
      steps.push({ skillId: 'subtitle.automatic', params: { language: 'id' } });
    }

    if (/(turunkan|kecilkan|lower)\s+(volume|suara)\s+(musik|music)/.test(normalized)) {
      steps.push({ skillId: 'audio.volume', params: { volume: 0.3, target: 'music' } });
    }

    if (/transisi.*(halus|mulus)|(halus|mulus).*transisi|smoother\s+transition/.test(normalized)) {
      steps.push({ skillId: 'video.transition', params: { type: 'crossfade', duration: 0.8, edge: 'in' } });
    }

    const moveAfter = /(?:pindahkan|geser|move)\b.*(?:setelah|after)\s+(?:adegan|klip|scene|clip)?\s*([a-z0-9-]+)/.exec(normalized);
    if (moveAfter) {
      const anchorIndex = ordinalOf(moveAfter[1]!) ?? 2;
      const videoClips = videoClipsOf(project);
      const anchor = videoClips[anchorIndex - 1];
      if (!anchor) {
        questions.push(`There is no clip number ${anchorIndex} to move the clip after.`);
      } else {
        const selectedId = target[0];
        const selected = (selectedId ? videoClips.find((clip) => clip.id === selectedId) : videoClips[0]) ?? undefined;
        if (!selected) questions.push('The timeline has no clip to move.');
        else if (selected.id === anchor.id) questions.push('The clip cannot be moved after itself.');
        else {
          steps.push({
            skillId: 'video.move_clip',
            params: { clipId: selected.id, start: round(anchor.start + anchor.duration) },
          });
        }
      }
    }

    if (/warna.*(sinematik|cinematic)|(sinematik|cinematic).*warna|film\s*look/.test(normalized)) {
      steps.push({ skillId: 'video.color_grade', params: { preset: 'teal-orange' } });
    }

    if (steps.length === 0 && SAVE.test(normalized)) {
      steps.push({ skillId: 'system.save_project', params: {} });
    }

    if (steps.length > 0) {
      const writeSteps = steps.filter((step) => step.skillId !== 'system.save_project');
      if (writeSteps.length > 0 && target.length === 0 && needsClip(writeSteps) && allClips(project).length > 1) {
        questions.push('Which clip do you mean? Say "clip kedua", "musik", or select a clip first.');
      }
      return {
        steps,
        targetClipIds: target,
        needsApproval: needsApproval || steps.some((step) => step.skillId === 'studio.music'),
        ...(reason ? { reason } : {}),
        questions,
      };
    }

    // No structured rule matched: let the shared NLU try.
    const resolution = this.manager.resolve(text);
    if (resolution.status === 'clarify') {
      return {
        steps: [],
        targetClipIds: target,
        needsApproval: false,
        questions: [resolution.question ?? resolution.explanation],
      };
    }
    if (resolution.status === 'unknown') {
      return { steps: [], targetClipIds: target, needsApproval: false, questions: [resolution.message] };
    }
    return {
      steps: [{ skillId: resolution.skillId, params: resolution.params }],
      targetClipIds: target,
      needsApproval: false,
      questions: [],
    };
  }

  /**
   * Apply a sentence to the project. Without approval, risky actions return
   * `approval_required` and change nothing.
   */
  async command(
    text: string,
    options: { approved?: boolean; clipIds?: string[] } = {},
  ): Promise<AssistantResult> {
    const plan = this.plan(text);
    const revisionBefore = this.manager.project().revision;
    const depthBefore = this.manager.editor.depth();
    const base: Pick<AssistantResult, 'revisionBefore' | 'plan'> = {
      revisionBefore,
      plan,
    };

    if (plan.questions.length > 0) {
      return {
        ...base,
        status: plan.steps.length === 0 ? 'clarify' : 'rejected',
        message: plan.questions.join(' '),
        records: [],
        revisionAfter: revisionBefore,
        changed: false,
        canUndo: depthBefore.undo > 0,
      };
    }

    const targets = options.clipIds && options.clipIds.length > 0 ? options.clipIds : plan.targetClipIds;
    if (targets.length > 0) this.manager.context.select(targets);

    const records: AssistantResult['records'] = [];
    let assetId: string | undefined;
    let clipId: string | undefined;

    for (const step of plan.steps) {
      if (step.skillId === 'studio.music') {
        if (options.approved !== true) {
          return {
            ...base,
            status: 'approval_required',
            message: `${plan.reason ?? 'This action uses a paid provider.'} Send approved:true to run it.`,
            records,
            revisionAfter: this.manager.project().revision,
            changed: false,
            canUndo: this.manager.editor.depth().undo > 0,
          };
        }
        if (!this.pipeline) {
          return {
            ...base,
            status: 'rejected',
            message: 'The studio pipeline is not attached to this host.',
            records,
            revisionAfter: revisionBefore,
            changed: false,
            canUndo: this.manager.editor.depth().undo > 0,
          };
        }
        try {
          const produced = await this.pipeline.produce({
            prompt: step.params.prompt as string,
            kind: 'music-generation',
            insert: true,
          });
          assetId = produced.asset?.id;
          clipId = produced.clipId;
          records.push({
            skillId: 'studio.music',
            status: 'success',
            summary: produced.message,
          });
        } catch (error) {
          const message =
            error instanceof StudioError
              ? `${error.studioCode}: ${error.message}`
              : error instanceof Error
                ? error.message
                : String(error);
          return {
            ...base,
            status: 'rejected',
            message: `Music generation did not run. ${message}`,
            records: [...records, { skillId: 'studio.music', status: 'failed', summary: message }],
            revisionAfter: this.manager.project().revision,
            changed: this.manager.project().revision !== revisionBefore,
            canUndo: this.manager.editor.depth().undo > 0,
          };
        }
        continue;
      }

      const params = { ...step.params };
      if (needsClip([step]) && params.clipId === undefined) {
        const resolved = this.pickClip(step.skillId, params, targets);
        if (!resolved) {
          return {
            ...base,
            status: 'clarify',
            message: 'Choose the clip first: say "clip pertama" or "musik", or select a clip.',
            records,
            revisionAfter: this.manager.project().revision,
            changed: this.manager.project().revision !== revisionBefore,
            canUndo: this.manager.editor.depth().undo > 0,
          };
        }
        params.clipId = resolved;
      }
      if (step.skillId === 'audio.volume' && params.target === 'music') {
        const music = musicClip(this.manager.project());
        if (!music) {
          return {
            ...base,
            status: 'clarify',
            message: 'The timeline has no music clip on an audio track yet.',
            records,
            revisionAfter: this.manager.project().revision,
            changed: false,
            canUndo: this.manager.editor.depth().undo > 0,
          };
        }
        params.clipId = music.id;
        delete params.target;
      }

      const record = await this.manager.executeSkill(step.skillId, params, {
        ...(options.approved !== undefined ? { approved: options.approved } : {}),
      });
      records.push({ skillId: step.skillId, status: record.status, summary: record.summary });
      if (record.status !== 'success') {
        const approval = record.error?.code === 'APPROVAL_REQUIRED';
        return {
          ...base,
          status: approval ? 'approval_required' : 'rejected',
          message: record.error?.message ?? record.summary,
          records,
          revisionAfter: this.manager.project().revision,
          changed: this.manager.project().revision !== revisionBefore,
          canUndo: this.manager.editor.depth().undo > 0,
        };
      }
    }

    const revisionAfter = this.manager.project().revision;
    const depthAfter = this.manager.editor.depth();
    const changed = revisionAfter !== revisionBefore || depthAfter.undo !== depthBefore.undo;
    return {
      ...base,
      status: records.length > 0 ? 'executed' : 'unknown',
      message:
        records.length > 0
          ? records.map((record) => record.summary).join(' ')
          : 'No editing command was understood.',
      records,
      revisionAfter,
      changed,
      canUndo: depthAfter.undo > 0,
      ...(assetId ? { assetId } : {}),
      ...(clipId ? { clipId } : {}),
    };
  }

  private targetFor(project: Project, text: string): string[] {
    if (MUSIC.test(text)) {
      const music = musicClip(project);
      if (music) return [music.id];
    }
    const clips = videoClipsOf(project);
    if (/\bsemua\b|\ball\b/.test(text)) return clips.map((clip) => clip.id);
    if (/\bterakhir\b|\blast\b/.test(text)) return clips.length > 0 ? [clips[clips.length - 1]!.id] : [];
    if (AUDIO.test(text)) {
      const audio = audioClipsOf(project);
      if (audio.length > 0) return [audio[audio.length - 1]!.id];
    }
    for (const [pattern, index] of ORDINALS) {
      if (pattern.test(text)) {
        const clip = clips[index - 1];
        return clip ? [clip.id] : [];
      }
    }
    if (/\bini\b|\bthis\b/.test(text)) {
      const selected = [...this.manager.context.selection.clipIds];
      if (selected.length > 0) return selected;
    }
    return [];
  }

  private pickClip(skillId: string, params: Record<string, unknown>, targets: string[]): string | undefined {
    const project = this.manager.project();
    if (skillId === 'audio.volume') {
      const audio = audioClipsOf(project);
      if (audio.length > 0) return audio[audio.length - 1]!.id;
    }
    if (targets.length > 0) {
      const found = findClip(project, targets[0]!);
      if (found) return found.clip.id;
    }
    const clips = videoClipsOf(project);
    if (clips.length === 1) return clips[0]!.id;
    void params;
    return undefined;
  }
}

function ordinalOf(word: string): number | undefined {
  for (const [pattern, index] of ORDINALS) {
    if (pattern.test(word)) return index;
  }
  return undefined;
}

function needsClip(steps: AssistantStep[]): boolean {
  return steps.some((step) =>
    ['video.trim', 'video.speed', 'video.slow_motion', 'video.transition', 'video.color_grade', 'video.brightness'].includes(
      step.skillId,
    ),
  );
}

export function videoClipsOf(project: Project): Clip[] {
  return project.tracks
    .filter((track) => track.kind !== 'audio' && track.kind !== 'text')
    .flatMap((track) => track.clips)
    .sort((a, b) => a.start - b.start);
}

export function audioClipsOf(project: Project): Clip[] {
  return project.tracks
    .filter((track) => track.kind === 'audio')
    .flatMap((track) => track.clips)
    .sort((a, b) => a.start - b.start);
}

/**
 * The "music" clip is the audio clip that no video clip shares its asset with.
 * When every audio clip is music the last one wins, which matches how users add
 * music after the voice track.
 */
export function musicClip(project: Project): Clip | undefined {
  const videoAssetIds = new Set(videoClipsOf(project).map((clip) => clip.assetId));
  const audio = audioClipsOf(project);
  const isolated = audio.filter((clip) => !videoAssetIds.has(clip.assetId));
  return isolated[isolated.length - 1] ?? audio[audio.length - 1];
}

export function assistantSkills(): SkillResult[] {
  return [];
}
