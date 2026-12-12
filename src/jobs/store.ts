/**
 * Persistent job store.
 *
 * One JSON file per job in the folder given to the constructor. Writes are
 * atomic: a crash leaves either the old record or the new one, never a half
 * file.
 */

import { mkdir, readFile, readdir, rename, unlink, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { isTerminal, type JobRecord } from './types.js';

export interface JobStoreOptions {
  /** Maximum records kept by prune(). Default 500. */
  limit?: number;
}

export class JobStore {
  readonly rootDir: string;
  private readonly limit: number;
  private ready?: Promise<void>;

  constructor(rootDir: string, options: JobStoreOptions = {}) {
    this.rootDir = resolve(rootDir);
    this.limit = options.limit ?? 500;
  }

  private async ensure(): Promise<void> {
    this.ready ??= mkdir(this.rootDir, { recursive: true }).then(() => undefined);
    await this.ready;
  }

  pathFor(jobId: string): string {
    if (!/^[a-z0-9][a-z0-9._-]{1,63}$/.test(jobId)) throw new Error(`Invalid job id "${jobId}".`);
    return resolve(this.rootDir, `${jobId}.json`);
  }

  async save(job: JobRecord): Promise<JobRecord> {
    await this.ensure();
    const target = this.pathFor(job.id);
    const temporary = `${target}.tmp`;
    await writeFile(temporary, JSON.stringify(job, null, 2), 'utf8');
    await rename(temporary, target);
    return job;
  }

  async load(jobId: string): Promise<JobRecord | undefined> {
    try {
      const raw = await readFile(this.pathFor(jobId), 'utf8');
      return JSON.parse(raw) as JobRecord;
    } catch {
      return undefined;
    }
  }

  async exists(jobId: string): Promise<boolean> {
    return (await this.load(jobId)) !== undefined;
  }

  async list(limit = 50): Promise<JobRecord[]> {
    await this.ensure();
    let names: string[];
    try {
      names = await readdir(this.rootDir);
    } catch {
      return [];
    }
    const records: JobRecord[] = [];
    for (const name of names) {
      if (!name.endsWith('.json')) continue;
      const record = await this.load(name.slice(0, -'.json'.length));
      if (record) records.push(record);
    }
    records.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return records.slice(0, Math.max(1, limit));
  }

  /** Jobs that are not COMPLETED, FAILED, CANCELLED or TIMEOUT. */
  async nonTerminal(): Promise<JobRecord[]> {
    const records = await this.list(this.limit);
    return records.filter((record) => !isTerminal(record.status));
  }

  async findByAdapterJob(adapterId: string, providerJobId: string): Promise<JobRecord | undefined> {
    const records = await this.list(this.limit);
    return records.find((record) => record.adapterId === adapterId && record.providerJobId === providerJobId);
  }

  async delete(jobId: string): Promise<boolean> {
    try {
      await unlink(this.pathFor(jobId));
      return true;
    } catch {
      return false;
    }
  }

  /** Remove the oldest finished records above the limit. */
  async prune(): Promise<number> {
    const records = await this.list(this.limit * 4);
    const finished = records.filter((record) => isTerminal(record.status));
    const excess = finished.slice(this.limit);
    let removed = 0;
    for (const record of excess) {
      if (await this.delete(record.id)) removed += 1;
    }
    return removed;
  }
}
