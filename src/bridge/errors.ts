/**
 * Bridge errors and mapping from vendor responses to stable codes.
 */

import { SkillError, type SkillErrorCode } from '../core/errors.js';

export type BridgeErrorCode =
  | 'NO_CAPABLE_ADAPTER'
  | 'PROVIDER_NOT_CONFIGURED'
  | 'UNSUPPORTED_COMMAND'
  | 'UNSUPPORTED_PARAMETER'
  | 'INVALID_COMMAND'
  | 'ADAPTER_AUTH_FAILED'
  | 'PROVIDER_REJECTED'
  | 'PROVIDER_RATE_LIMITED'
  | 'PROVIDER_TIMEOUT'
  | 'PROVIDER_UNAVAILABLE'
  | 'INVALID_PROVIDER_RESPONSE'
  | 'BRIDGE_VERIFICATION_FAILED'
  | 'ADAPTER_NOT_FOUND';

export class BridgeError extends SkillError {
  readonly bridgeCode: BridgeErrorCode;

  constructor(bridgeCode: BridgeErrorCode, message: string, details?: unknown) {
    super(bridgeCode as unknown as SkillErrorCode, message, details);
    this.name = 'BridgeError';
    this.bridgeCode = bridgeCode;
  }
}

/** HTTP status to bridge error code. 4xx are not retried except 408 and 429. */
export function mapHttpStatus(status: number): BridgeErrorCode {
  if (status === 401 || status === 403) return 'ADAPTER_AUTH_FAILED';
  if (status === 408) return 'PROVIDER_TIMEOUT';
  if (status === 429) return 'PROVIDER_RATE_LIMITED';
  if (status >= 500) return 'PROVIDER_UNAVAILABLE';
  if (status >= 400) return 'PROVIDER_REJECTED';
  return 'PROVIDER_REJECTED';
}

/** True when the same request may succeed later. */
export function isRetryable(code: string): boolean {
  return (
    code === 'PROVIDER_RATE_LIMITED' ||
    code === 'PROVIDER_TIMEOUT' ||
    code === 'PROVIDER_UNAVAILABLE' ||
    code === 'NETWORK_ERROR'
  );
}

export function isBridgeError(error: unknown): error is BridgeError {
  return error instanceof BridgeError;
}
