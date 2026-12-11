/**
 * Conversation context.
 *
 * Keeps what the user selected and what ran before, so follow-ups like
 * "bikin transisinya lebih halus" or "bagian ini" do not need a full repeat.
 */

import type { ParamValues } from '../core/types.js';

export interface ConversationTurn {
  utterance: string;
  intentId?: string;
  skillId?: string;
  params?: ParamValues;
  executionId?: string;
  status?: string;
  at: string;
}

export interface Selection {
  clipIds: string[];
  cueId?: string;
}

export class ConversationContext {
  readonly turns: ConversationTurn[] = [];
  selection: Selection = { clipIds: [] };
  private readonly limit: number;

  constructor(limit = 20) {
    this.limit = limit;
  }

  select(clipIds: string[], cueId?: string): void {
    this.selection = { clipIds: [...clipIds], ...(cueId ? { cueId } : {}) };
  }

  get lastTurn(): ConversationTurn | undefined {
    return this.turns[this.turns.length - 1];
  }

  lastSkill(skillId: string): ConversationTurn | undefined {
    return [...this.turns].reverse().find((turn) => turn.skillId === skillId);
  }

  lastParam(name: string): unknown {
    for (const turn of [...this.turns].reverse()) {
      const value = turn.params?.[name];
      if (value !== undefined) return value;
    }
    return undefined;
  }

  remember(turn: Omit<ConversationTurn, 'at'>): void {
    this.turns.push({ ...turn, at: new Date().toISOString() });
    if (this.turns.length > this.limit) this.turns.shift();
  }

  /** Clip ids to use when the command says "this" or names nothing. */
  resolveClips(): string[] {
    if (this.selection.clipIds.length > 0) return this.selection.clipIds;
    for (const turn of [...this.turns].reverse()) {
      const clipId = turn.params?.clipId;
      if (typeof clipId === 'string') return [clipId];
      const clipIds = turn.params?.clipIds;
      if (Array.isArray(clipIds) && clipIds.every((id) => typeof id === 'string')) {
        return clipIds as string[];
      }
    }
    return [];
  }

  clear(): void {
    this.turns.length = 0;
    this.selection = { clipIds: [] };
  }

  toJSON(): { turns: ConversationTurn[]; selection: Selection } {
    return { turns: [...this.turns], selection: { ...this.selection } };
  }
}
