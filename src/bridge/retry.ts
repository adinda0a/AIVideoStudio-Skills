/**
 * Retry and timeout helper for adapter calls.
 *
 * The helper is transport-independent: the caller passes a function that may
 * throw anything with a `code` field. Only retryable codes are retried.
 */

import { BridgeError, isRetryable } from './errors.js';

export interface RetryOptions {
  /** Extra attempts after the first one. Default 0. */
  retries?: number;
  /** Base delay in milliseconds. Default 250. */
  backoffMs?: number;
  /** Maximum delay in milliseconds. Default 4000. */
  maxBackoffMs?: number;
  /** Called after each failed attempt with the 1-based attempt number. */
  onRetry?: (attempt: number, error: unknown, delayMs: number) => void;
}

export interface RunWithTimeoutOptions {
  timeoutMs: number;
  /** Optional external signal (for example from a request). */
  signal?: AbortSignal;
  /** Controller factory, injected in tests. */
  createController?: () => AbortController;
}

export function codeOf(error: unknown): string {
  if (error && typeof error === 'object' && 'code' in error) {
    const code = (error as { code?: unknown }).code;
    if (typeof code === 'string') return code;
  }
  if (error instanceof BridgeError) return error.bridgeCode;
  return 'NETWORK_ERROR';
}

/** Run one attempt with a hard timeout. */
export async function runWithTimeout<T>(
  task: (signal: AbortSignal) => Promise<T>,
  options: RunWithTimeoutOptions,
): Promise<T> {
  const controller = options.createController?.() ?? new AbortController();
  const external = options.signal;
  const forwardAbort = () => controller.abort();
  if (external) {
    if (external.aborted) controller.abort();
    else external.addEventListener('abort', forwardAbort, { once: true });
  }
  let timer: NodeJS.Timeout | undefined;
  const deadline = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(
        new BridgeError('PROVIDER_TIMEOUT', `The provider did not answer within ${options.timeoutMs} ms.`, {
          timeoutMs: options.timeoutMs,
        }),
      );
    }, options.timeoutMs);
  });
  try {
    return await Promise.race([task(controller.signal), deadline]);
  } finally {
    if (timer) clearTimeout(timer);
    external?.removeEventListener('abort', forwardAbort);
  }
}

/** Run a task with timeout and bounded retries. */
export async function withRetry<T>(
  task: (attempt: number) => Promise<T>,
  options: RetryOptions = {},
): Promise<{ value: T; attempts: number }> {
  const retries = Math.max(0, options.retries ?? 0);
  const base = Math.max(0, options.backoffMs ?? 250);
  const max = Math.max(base, options.maxBackoffMs ?? 4_000);
  let lastError: unknown;
  for (let attempt = 1; attempt <= retries + 1; attempt += 1) {
    try {
      return { value: await task(attempt), attempts: attempt };
    } catch (error) {
      lastError = error;
      if (attempt > retries || !isRetryable(codeOf(error))) break;
      const delay = Math.min(max, base * 2 ** (attempt - 1));
      options.onRetry?.(attempt, error, delay);
      if (delay > 0) await sleep(delay);
    }
  }
  throw lastError;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
