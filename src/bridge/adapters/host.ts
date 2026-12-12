/**
 * Host adapter.
 *
 * A host is the app that embeds the engine: the Android editor, a desktop
 * app or a test harness. It runs work in-process (edit, export, preview) and
 * needs no network and no credential. The app registers a handler; without a
 * handler the adapter reports itself as not configured, never as working.
 */

import { BridgeError } from '../errors.js';
import { normalizeResponse } from '../translator.js';
import { EXPECTED_OUTPUT } from '../capabilities.js';
import type {
  AdapterCall,
  AdapterConfigStatus,
  AdapterContext,
  AdapterLimits,
  AdapterManifest,
  BridgeAdapter,
  BridgeFeature,
  HostResponse,
  MediaOutputKind,
  UniversalCommand,
  UniversalCommandKind,
  UniversalResult,
} from '../types.js';

export interface HostCapabilities {
  commands: UniversalCommandKind[];
  features?: BridgeFeature[];
  limits?: AdapterLimits;
  outputs?: MediaOutputKind[];
}

export interface HostHandler {
  /** Stable host id, for example "android-media3". */
  id: string;
  name: string;
  capabilities: HostCapabilities;
  /** Called for every command. Return a status and a body. */
  invoke(command: UniversalCommand, context: AdapterContext & { signal?: AbortSignal }): Promise<HostResponse>;
  health?(): Promise<{ ok: boolean; detail?: string }>;
}

export class HostBridgeAdapter implements BridgeAdapter {
  readonly manifest: AdapterManifest;
  private readonly handler: HostHandler | undefined;

  constructor(handler?: HostHandler) {
    this.handler = handler;
    const capabilities = handler?.capabilities ?? {
      commands: ['video-editing', 'subtitle-generation', 'export'] as UniversalCommandKind[],
      features: ['local-only'] as BridgeFeature[],
    };
    this.manifest = {
      id: handler?.id ?? 'host-unattached',
      name: handler?.name ?? 'Host (not attached)',
      version: '1.0.0',
      vendor: 'host',
      transport: 'host',
      local: true,
      capabilities: {
        commands: [...capabilities.commands],
        features: [...(capabilities.features ?? ['local-only'])],
        limits: { ...(capabilities.limits ?? {}) },
        outputs: [
          ...(capabilities.outputs ?? [...new Set(capabilities.commands.map((kind) => EXPECTED_OUTPUT[kind]))]),
        ],
      },
      auth: { type: 'none' },
      notes: handler
        ? 'Runs in the host app. No network and no credential.'
        : 'No host handler is attached. Register one before use.',
    };
  }

  status(): AdapterConfigStatus {
    return this.handler
      ? { configured: true, missing: [] }
      : { configured: false, missing: ['host handler'], reason: 'No host handler is attached.' };
  }

  translate(command: UniversalCommand, context: AdapterContext): AdapterCall {
    if (!this.handler) {
      throw new BridgeError('PROVIDER_NOT_CONFIGURED', 'No host handler is attached to the host adapter.', {
        adapterId: this.manifest.id,
      });
    }
    if (!this.manifest.capabilities.commands.includes(command.kind)) {
      throw new BridgeError(
        'UNSUPPORTED_COMMAND',
        `The host does not support "${command.kind}".`,
        { adapterId: this.manifest.id, command: command.kind },
      );
    }
    return { transport: 'host', command, timeoutMs: context.timeoutMs };
  }

  normalize(raw: unknown, command: UniversalCommand): UniversalResult {
    return normalizeResponse(raw, {
      adapterId: this.manifest.id,
      command,
      expected: EXPECTED_OUTPUT[command.kind],
    });
  }

  async invoke(command: UniversalCommand, context: AdapterContext & { signal?: AbortSignal }): Promise<HostResponse> {
    if (!this.handler) {
      throw new BridgeError('PROVIDER_NOT_CONFIGURED', 'No host handler is attached to the host adapter.', {
        adapterId: this.manifest.id,
      });
    }
    return this.handler.invoke(command, context);
  }

  async health(): Promise<{ ok: boolean; detail?: string }> {
    if (!this.handler) return { ok: false, detail: 'No host handler is attached.' };
    if (this.handler.health) return this.handler.health();
    return { ok: true };
  }
}
