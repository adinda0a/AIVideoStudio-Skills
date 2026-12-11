/**
 * Execution journal: one record per run, kept in memory and optionally
 * appended to a JSONL file so failures can be reviewed later.
 */

import { appendFile, mkdir, readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import type { ExecutionRecord } from './types.js';

export class ExecutionJournal {
  private entries: ExecutionRecord[] = [];
  private filePath?: string;

  constructor(filePath?: string) {
    this.filePath = filePath ? resolve(filePath) : undefined;
  }

  get path(): string | undefined {
    return this.filePath;
  }

  all(): ExecutionRecord[] {
    return [...this.entries];
  }

  recent(limit = 10): ExecutionRecord[] {
    return this.entries.slice(-limit).reverse();
  }

  find(executionId: string): ExecutionRecord | undefined {
    return this.entries.find((entry) => entry.executionId === executionId);
  }

  async append(record: ExecutionRecord): Promise<void> {
    this.entries.push(record);
    if (this.entries.length > 500) this.entries = this.entries.slice(-500);
    if (!this.filePath) return;
    try {
      await mkdir(dirname(this.filePath), { recursive: true });
      await appendFile(this.filePath, `${JSON.stringify(record)}\n`, 'utf8');
    } catch (error) {
      // A journal write failure must not fail the edit; surface it as a warning target.
      console.warn(`[journal] cannot write ${this.filePath}: ${(error as Error).message}`);
    }
  }

  /** Read records back from the journal file (for reports and tests). */
  async loadFromFile(): Promise<ExecutionRecord[]> {
    if (!this.filePath) return [];
    try {
      const raw = await readFile(this.filePath, 'utf8');
      return raw
        .split('\n')
        .filter((line) => line.trim().length > 0)
        .map((line) => JSON.parse(line) as ExecutionRecord);
    } catch {
      return [];
    }
  }

  stats(): { total: number; success: number; failed: number; rejected: number } {
    return {
      total: this.entries.length,
      success: this.entries.filter((entry) => entry.status === 'success').length,
      failed: this.entries.filter((entry) => entry.status === 'failed').length,
      rejected: this.entries.filter((entry) => entry.status === 'rejected').length,
    };
  }
}
