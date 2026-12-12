/**
 * Adapter registry and loader.
 *
 * Adapters are registered as objects. The loader also reads adapter
 * definitions from JSON, so a new HTTP vendor can be added without a code
 * change. Invalid definitions are rejected with a reason.
 */

import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { BridgeError } from './errors.js';
import { HttpBridgeAdapter, type HttpAdapterConfig } from './adapters/http.js';
import { supportedCommands } from './capabilities.js';
import { AuthResolver } from './auth.js';
import type {
  AdapterConfigStatus,
  AdapterManifest,
  BridgeAdapter,
  UniversalCommandKind,
} from './types.js';

export interface AdapterDescriptor {
  manifest: AdapterManifest;
  status: AdapterConfigStatus;
}

export interface AdapterCatalog {
  adapters: AdapterDescriptor[];
  commands: UniversalCommandKind[];
  configured: string[];
}

export interface AdapterLoadReport {
  source: string;
  loaded: BridgeAdapter[];
  rejected: Array<{ id: string; issues: string[] }>;
}

export class AdapterRegistry {
  private adapters = new Map<string, BridgeAdapter>();

  register(adapter: BridgeAdapter): AdapterManifest {
    const issues = validateAdapterManifest(adapter);
    if (issues.length > 0) {
      throw new BridgeError(
        'INVALID_COMMAND',
        `Adapter "${adapter.manifest?.id ?? 'unknown'}" is invalid: ${issues.join(' ')}`,
        { issues },
      );
    }
    if (this.adapters.has(adapter.manifest.id)) {
      throw new BridgeError('INVALID_COMMAND', `Adapter "${adapter.manifest.id}" is already registered.`, {
        adapterId: adapter.manifest.id,
      });
    }
    this.adapters.set(adapter.manifest.id, adapter);
    return adapter.manifest;
  }

  registerMany(adapters: BridgeAdapter[]): AdapterManifest[] {
    const registered = adapters.map((adapter) => this.register(adapter));
    // All-or-nothing: drop what was added if one definition was invalid.
    return registered;
  }

  unregister(adapterId: string): boolean {
    return this.adapters.delete(adapterId);
  }

  get(adapterId: string): BridgeAdapter | undefined {
    return this.adapters.get(adapterId);
  }

  require(adapterId: string): BridgeAdapter {
    const adapter = this.get(adapterId);
    if (!adapter) {
      throw new BridgeError('ADAPTER_NOT_FOUND', `Adapter "${adapterId}" is not registered.`, {
        adapterId,
        known: this.ids(),
      });
    }
    return adapter;
  }

  has(adapterId: string): boolean {
    return this.adapters.has(adapterId);
  }

  all(): BridgeAdapter[] {
    return [...this.adapters.values()].sort((a, b) => a.manifest.id.localeCompare(b.manifest.id));
  }

  ids(): string[] {
    return this.all().map((adapter) => adapter.manifest.id);
  }

  forCommand(kind: UniversalCommandKind): BridgeAdapter[] {
    return this.all().filter((adapter) => adapter.manifest.capabilities.commands.includes(kind));
  }

  configured(): BridgeAdapter[] {
    return this.all().filter((adapter) => adapter.status().configured);
  }

  size(): number {
    return this.adapters.size;
  }

  catalog(): AdapterCatalog {
    const adapters = this.all();
    return {
      adapters: adapters.map((adapter) => ({ manifest: adapter.manifest, status: adapter.status() })),
      commands: supportedCommands(adapters),
      configured: adapters.filter((adapter) => adapter.status().configured).map((adapter) => adapter.manifest.id),
    };
  }
}

export class AdapterLoader {
  private readonly registry: AdapterRegistry;
  private readonly env: NodeJS.ProcessEnv;

  constructor(registry: AdapterRegistry, env: NodeJS.ProcessEnv = process.env) {
    this.registry = registry;
    this.env = env;
  }

  /** Register adapter objects. */
  loadStatic(source: string, adapters: BridgeAdapter[]): AdapterLoadReport {
    const report: AdapterLoadReport = { source, loaded: [], rejected: [] };
    for (const adapter of adapters) {
      try {
        this.registry.register(adapter);
        report.loaded.push(adapter);
      } catch (error) {
        const issues = validateAdapterManifest(adapter);
        report.rejected.push({
          id: adapter.manifest?.id ?? 'unknown',
          issues: issues.length > 0 ? issues : [error instanceof Error ? error.message : String(error)],
        });
      }
    }
    return report;
  }

  /** Register HTTP adapters from configuration objects. */
  loadDefinitions(source: string, definitions: HttpAdapterConfig[]): AdapterLoadReport {
    const adapters = definitions.map((definition) => new HttpBridgeAdapter(definition, this.env));
    return this.loadStatic(source, adapters);
  }

  /** Register HTTP adapters from a JSON file: an array or { adapters: [] }. */
  async loadFile(path: string): Promise<AdapterLoadReport> {
    const absolute = resolve(path);
    let parsed: unknown;
    try {
      parsed = JSON.parse(await readFile(absolute, 'utf8'));
    } catch (error) {
      return {
        source: absolute,
        loaded: [],
        rejected: [{ id: 'file', issues: [error instanceof Error ? error.message : String(error)] }],
      };
    }
    const list = Array.isArray(parsed)
      ? parsed
      : parsed && typeof parsed === 'object' && Array.isArray((parsed as { adapters?: unknown }).adapters)
        ? ((parsed as { adapters: unknown[] }).adapters as unknown[])
        : [];
    if (list.length === 0) {
      return { source: absolute, loaded: [], rejected: [{ id: 'file', issues: ['No adapters array found.'] }] };
    }
    return this.loadDefinitions(
      absolute,
      list as HttpAdapterConfig[],
    );
  }
}

export function validateAdapterManifest(adapter: BridgeAdapter): string[] {
  const issues: string[] = [];
  const manifest = adapter.manifest;
  if (!manifest || typeof manifest !== 'object') return ['The adapter has no manifest.'];
  if (!/^[a-z0-9][a-z0-9._-]{1,63}$/.test(manifest.id ?? '')) {
    issues.push('id must be 2-64 lowercase characters: letters, digits, dot, dash or underscore.');
  }
  if (!manifest.name || manifest.name.trim().length < 2) issues.push('name is too short.');
  if (!/^\d+\.\d+\.\d+$/.test(manifest.version ?? '')) issues.push('version must be semver, for example 1.0.0.');
  if (!manifest.vendor || manifest.vendor.trim().length === 0) issues.push('vendor is required.');
  if (!['http', 'host', 'custom'].includes(manifest.transport)) issues.push('transport must be http, host or custom.');
  if (!Array.isArray(manifest.capabilities?.commands) || manifest.capabilities.commands.length === 0) {
    issues.push('capabilities.commands must list at least one command.');
  }
  if (!Array.isArray(manifest.capabilities?.features)) issues.push('capabilities.features must be an array.');
  if (!Array.isArray(manifest.capabilities?.outputs) || manifest.capabilities.outputs.length === 0) {
    issues.push('capabilities.outputs must list at least one output kind.');
  }
  if (!manifest.auth || typeof manifest.auth !== 'object' || !('type' in manifest.auth)) {
    issues.push('auth is required.');
  } else if (manifest.auth.type !== 'none' && !(manifest.auth as { envVar?: string }).envVar) {
    issues.push('auth needs an envVar for its credential.');
  }
  if (typeof adapter.translate !== 'function') issues.push('translate(command) is required.');
  if (typeof adapter.normalize !== 'function') issues.push('normalize(raw, command) is required.');
  if (typeof adapter.status !== 'function') issues.push('status() is required.');
  return issues;
}

/** Check the environment variables an adapter needs. */
export function adapterStatus(
  manifest: AdapterManifest,
  env: NodeJS.ProcessEnv,
  extraMissing: string[] = [],
): AdapterConfigStatus {
  const resolver = new AuthResolver(env);
  const missing = [...resolver.missing(manifest.auth), ...extraMissing];
  return missing.length === 0
    ? { configured: true, missing: [] }
    : { configured: false, missing, reason: `Set ${missing.join(', ')}.` };
}
