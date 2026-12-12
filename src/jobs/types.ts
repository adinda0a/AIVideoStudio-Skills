/**
 * Asynchronous generation job contracts.
 *
 * A job is a real record on disk. It survives a restart, and it is only
 * COMPLETED when a provider result was read. An HTTP 200 with a job id is
 * SUBMITTED, never COMPLETED.
 */

import type { UniversalCommand, UniversalCommandKind } from '../bridge/types.js';

export type JobStatus =
  | 'QUEUED'
  | 'SUBMITTED'
  | 'PROCESSING'
  | 'DOWNLOADING'
  | 'COMPLETED'
  | 'FAILED'
  | 'CANCELLED'
  | 'TIMEOUT';

export const TERMINAL_JOB_STATUSES: JobStatus[] = ['COMPLETED', 'FAILED', 'CANCELLED', 'TIMEOUT'];

export function isTerminal(status: JobStatus): boolean {
  return TERMINAL_JOB_STATUSES.includes(status);
}

export interface JobEvent {
  at: string;
  status: JobStatus;
  message?: string;
  /** Provider status string at that moment. */
  providerStatus?: string;
}

export interface JobResult {
  uri?: string;
  text?: string;
  mimeType?: string;
  width?: number;
  height?: number;
  durationSeconds?: number;
  /** Local file after the download step. */
  localPath?: string;
  bytes?: number;
}

export interface JobError {
  code: string;
  message: string;
  details?: unknown;
}

export interface JobRecord {
  id: string;
  command: UniversalCommandKind;
  /** The full universal command, so a job can be retried after a restart. */
  request: UniversalCommand;
  status: JobStatus;
  /** 0-100. Provider-reported when available, otherwise a local estimate. */
  progress: number;
  adapterId?: string;
  providerJobId?: string;
  /** Provider status string from the last poll. */
  providerStatus?: string;
  attempts: number;
  maxAttempts: number;
  createdAt: string;
  updatedAt: string;
  submittedAt?: string;
  completedAt?: string;
  deadlineAt?: string;
  nextPollAt?: string;
  result?: JobResult;
  error?: JobError;
  events: JobEvent[];
  /** Project or film that this job belongs to, when known. */
  ownerId?: string;
  webhookUrl?: string;
  /** Media asset id after the asset store saved the result. */
  assetId?: string;
}
