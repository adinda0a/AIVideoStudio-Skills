/**
 * Provider authentication.
 *
 * Credentials come from the environment only. The resolver reports which
 * variables are missing instead of inventing a value, and it can redact
 * secrets before anything is logged or returned.
 */

import type { AdapterAuthScheme } from './types.js';
import { BridgeError } from './errors.js';

export interface ResolvedAuth {
  headers: Record<string, string>;
  query: Record<string, string>;
}

export class AuthResolver {
  private readonly env: NodeJS.ProcessEnv;

  constructor(env: NodeJS.ProcessEnv = process.env) {
    this.env = env;
  }

  /** Environment variables the scheme needs. Empty for "none". */
  requiredVars(scheme: AdapterAuthScheme): string[] {
    return scheme.type === 'none' ? [] : [scheme.envVar];
  }

  missing(scheme: AdapterAuthScheme): string[] {
    return this.requiredVars(scheme).filter((name) => (this.env[name] ?? '').trim().length === 0);
  }

  isConfigured(scheme: AdapterAuthScheme): boolean {
    return this.missing(scheme).length === 0;
  }

  /** Apply the credential. Never returns the value in an error message. */
  resolve(scheme: AdapterAuthScheme, adapterId: string): ResolvedAuth {
    const empty: ResolvedAuth = { headers: {}, query: {} };
    if (scheme.type === 'none') return empty;
    const value = (this.env[scheme.envVar] ?? '').trim();
    if (value.length === 0) {
      throw new BridgeError(
        'PROVIDER_NOT_CONFIGURED',
        `Adapter "${adapterId}" needs the environment variable ${scheme.envVar}.`,
        { adapterId, missing: [scheme.envVar] },
      );
    }
    switch (scheme.type) {
      case 'bearer':
        return { headers: { authorization: `Bearer ${value}` }, query: {} };
      case 'header':
        return {
          headers: {
            [scheme.headerName.toLowerCase()]: scheme.prefix ? `${scheme.prefix} ${value}` : value,
          },
          query: {},
        };
      case 'query':
        return { headers: {}, query: { [scheme.paramName]: value } };
    }
  }

  /** Replace the value of every secret variable in a string or object. */
  redact(value: unknown): unknown {
    let json = JSON.stringify(value);
    if (json === undefined) return value;
    for (const [name, secret] of Object.entries(this.env)) {
      if (!isSecretName(name) || !secret || secret.length < 4) continue;
      json = json.split(secret).join('[redacted]');
    }
    return JSON.parse(json) as unknown;
  }
}

export function isSecretName(name: string): boolean {
  return /(KEY|TOKEN|SECRET|PASSWORD|CREDENTIAL)/i.test(name);
}

/** Redact common credential headers without reading any environment. */
export function redactHeaders(headers: Record<string, string>): Record<string, string> {
  const result: Record<string, string> = {};
  for (const [name, value] of Object.entries(headers)) {
    result[name] = /authorization|api[-_]?key|token/i.test(name) ? '[redacted]' : value;
  }
  return result;
}
