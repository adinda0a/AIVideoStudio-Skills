import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AdapterManager } from '../src/bridge/manager.js';
import { AdapterRegistry, AdapterLoader } from '../src/bridge/registry.js';
import { HttpBridgeAdapter, type HttpAdapterConfig } from '../src/bridge/adapters/http.js';
import { HostBridgeAdapter, type HostHandler } from '../src/bridge/adapters/host.js';
import { AuthResolver } from '../src/bridge/auth.js';
import { runWithTimeout, withRetry } from '../src/bridge/retry.js';
import { validateCommand, rankAdapters, explainCapabilityGap } from '../src/bridge/capabilities.js';
import { normalizeResponse, translateBody, readPath } from '../src/bridge/translator.js';
import { BRIDGE_PRESETS } from '../src/bridge/adapters/presets.js';
import type { UniversalCommand } from '../src/bridge/types.js';

const ENV = { VIDEO_KEY: 'secret-video-key' } as NodeJS.ProcessEnv;

function videoAdapter(overrides: Partial<HttpAdapterConfig> = {}): HttpBridgeAdapter {
  return new HttpBridgeAdapter(
    {
      id: 'test-video',
      name: 'Test video provider',
      vendor: 'test',
      baseUrl: 'https://video.test',
      path: '/v1/videos',
      auth: { type: 'bearer', envVar: 'VIDEO_KEY' },
      commands: ['text-to-video', 'image-to-video'],
      features: ['seed-control', 'camera-control', 'negative-prompt', 'character-reference'],
      bodyMap: { prompt: 'prompt', seconds: 'durationSeconds', image: 'imageUri' },
      response: { uri: ['data.0.url', 'url'], jobId: ['id'] },
      ...overrides,
    },
    ENV,
  );
}

function fetchJson(body: unknown, status = 200) {
  const calls: Array<{ url: string; init?: RequestInit }> = [];
  const impl = (async (url: string, init?: RequestInit) => {
    calls.push({ url: String(url), ...(init ? { init } : {}) });
    return new Response(JSON.stringify(body), {
      status,
      headers: { 'content-type': 'application/json' },
    });
  }) as unknown as typeof fetch;
  return { impl, calls };
}

test('adapter registry rejects duplicates and invalid manifests', () => {
  const registry = new AdapterRegistry();
  const adapter = videoAdapter();
  registry.register(adapter);
  assert.equal(registry.has('test-video'), true);
  assert.throws(() => registry.register(videoAdapter()), /already registered/i);

  const bad = videoAdapter({ id: 'Bad Id', commands: [] });
  const report = new AdapterLoader(registry, ENV).loadStatic('test', [bad]);
  assert.equal(report.loaded.length, 0);
  assert.equal(report.rejected.length, 1);
  assert.ok(report.rejected[0]!.issues.length >= 2);

  const catalog = registry.catalog();
  assert.deepEqual(catalog.commands, ['image-to-video', 'text-to-video']);
  assert.deepEqual(catalog.configured, ['test-video']);
});

test('capability matching validates the command and ranks configured adapters', () => {
  const registry = new AdapterRegistry();
  registry.register(videoAdapter());
  registry.register(
    videoAdapter({
      id: 'test-video-unconfigured',
      auth: { type: 'bearer', envVar: 'MISSING_KEY' },
      features: ['seed-control'],
    }),
  );
  const ranked = rankAdapters(registry.all(), { kind: 'text-to-video', prompt: 'a beach' });
  assert.equal(ranked[0]!.adapter.manifest.id, 'test-video');
  assert.equal(ranked[0]!.configured, true);
  assert.equal(ranked[1]!.configured, false);

  const gap = explainCapabilityGap(registry.all(), 'text-to-image');
  assert.match(gap.reason, /No registered adapter/);
  assert.equal(gap.adapters.length, 2);

  assert.deepEqual(validateCommand({ kind: 'image-to-video' }), ['"image-to-video" needs an imageUri.']);
  assert.ok(validateCommand({ kind: 'text-to-video', prompt: 'x', durationSeconds: -1 }).length >= 1);
});

test('request translation uses the body map and redacts the key', async () => {
  const { impl, calls } = fetchJson({ data: [{ url: 'https://cdn.test/out.mp4' }], duration: 4 });
  const manager = new AdapterManager({
    registry: withAdapters(videoAdapter()),
    env: ENV,
    fetchImpl: impl,
    retries: 0,
  });
  const preview = manager.preview({ kind: 'text-to-video', prompt: 'a drone shot', durationSeconds: 4 });
  assert.equal(preview.status, 'dry_run');
  assert.equal(preview.request?.headers.authorization, '[redacted]');
  assert.equal((preview.request?.body as { seconds: number }).seconds, 4);
  assert.equal(calls.length, 0, 'preview must not send a request');

  const execution = await manager.execute({ kind: 'text-to-video', prompt: 'a drone shot', durationSeconds: 4 });
  assert.equal(execution.status, 'success');
  assert.equal(execution.result?.media.uri, 'https://cdn.test/out.mp4');
  assert.equal(calls.length, 1);
  assert.match(String(calls[0]!.url), /video\.test\/v1\/videos/);
  const sent = JSON.parse(String(calls[0]!.init?.body)) as { prompt: string; seconds: number };
  assert.equal(sent.prompt, 'a drone shot');
  assert.equal(sent.seconds, 4);
});

test('authentication reports missing variables and refuses to run', async () => {
  const resolver = new AuthResolver({});
  assert.deepEqual(resolver.missing({ type: 'bearer', envVar: 'NOPE_KEY' }), ['NOPE_KEY']);
  assert.throws(
    () => resolver.resolve({ type: 'bearer', envVar: 'NOPE_KEY' }, 'x'),
    /NOPE_KEY/,
  );

  const registry = new AdapterRegistry();
  registry.register(videoAdapter({ id: 'needs-key', auth: { type: 'bearer', envVar: 'NOPE_KEY' } }));
  const manager = new AdapterManager({ registry, env: {}, retries: 0, fetchImpl: fakeFetchNeverCalled() });
  const execution = await manager.execute({ kind: 'text-to-video', prompt: 'x' });
  assert.equal(execution.status, 'failed');
  assert.equal(execution.error?.code, 'PROVIDER_NOT_CONFIGURED');
  assert.match(execution.error?.message ?? '', /NOPE_KEY/);
  assert.equal(execution.attempts, 0);
});

test('provider errors are mapped and retried only when safe', async () => {
  let calls = 0;
  const flaky = (async () => {
    calls += 1;
    return new Response('{"error":"busy"}', { status: 503 });
  }) as unknown as typeof fetch;
  const manager = new AdapterManager({
    registry: withAdapters(videoAdapter()),
    env: ENV,
    fetchImpl: flaky,
    retries: 1,
  });
  const failed = await manager.execute({ kind: 'text-to-video', prompt: 'x' });
  assert.equal(failed.status, 'failed');
  assert.equal(failed.error?.code, 'PROVIDER_UNAVAILABLE');
  assert.equal(calls, 2);
  assert.equal(failed.attempts, 2);

  let authCalls = 0;
  const unauthorized = (async () => {
    authCalls += 1;
    return new Response('{"error":"nope"}', { status: 401 });
  }) as unknown as typeof fetch;
  const authManager = new AdapterManager({
    registry: withAdapters(videoAdapter()),
    env: ENV,
    fetchImpl: unauthorized,
    retries: 2,
  });
  const rejected = await authManager.execute({ kind: 'text-to-video', prompt: 'x' });
  assert.equal(rejected.error?.code, 'ADAPTER_AUTH_FAILED');
  assert.equal(authCalls, 1, '401 must not be retried');
});

test('timeout and retry helpers stop a slow provider', async () => {
  const hanging = (async (_url: string, init?: RequestInit) =>
    new Promise((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => {
        const error = new Error('aborted');
        error.name = 'AbortError';
        reject(error);
      });
    })) as unknown as typeof fetch;
  const manager = new AdapterManager({
    registry: withAdapters(videoAdapter()),
    env: ENV,
    fetchImpl: hanging,
    retries: 0,
  });
  const started = Date.now();
  const execution = await manager.execute({ kind: 'text-to-video', prompt: 'x' }, { timeoutMs: 40 });
  assert.equal(execution.error?.code, 'PROVIDER_TIMEOUT');
  assert.ok(Date.now() - started < 2000);

  let attempts = 0;
  await assert.rejects(
    withRetry(
      async () => {
        attempts += 1;
        throw Object.assign(new Error('rate'), { code: 'PROVIDER_RATE_LIMITED' });
      },
      { retries: 2, backoffMs: 1 },
    ),
    /rate/,
  );
  assert.equal(attempts, 3);

  await assert.rejects(runWithTimeout(async () => new Promise(() => undefined), { timeoutMs: 20 }), /did not answer/);
});

test('response normalization maps vendor paths and refuses empty media', () => {
  const command: UniversalCommand = { kind: 'text-to-video', prompt: 'x' };
  const mapped = normalizeResponse(
    { result: { data: [{ url: 'https://cdn.test/a.mp4' }] }, model: 'v2' },
    {
      adapterId: 'a',
      command,
      expected: 'video',
      mapping: { uri: ['result.data.0.url'], model: ['model'] },
    },
  );
  assert.equal(mapped.media.uri, 'https://cdn.test/a.mp4');
  assert.equal(mapped.model, 'v2');
  assert.throws(
    () => normalizeResponse({ status: 'done' }, { adapterId: 'a', command, expected: 'video' }),
    /no media URL/i,
  );
  const pending = normalizeResponse({ job: { id: 'job-1' }, status: 'queued' }, {
    adapterId: 'a',
    command,
    expected: 'video',
    mapping: { jobId: ['job.id'] },
  });
  assert.equal(pending.media.pending, true);
  assert.equal(pending.media.jobId, 'job-1');

  assert.equal(readPath({ a: [{ b: 3 }] }, 'a.0.b'), 3);
  assert.deepEqual(translateBody({ kind: 'text-to-video', prompt: 'p', durationSeconds: 2 }, { text: 'prompt' }), {
    text: 'p',
  });
});

test('the host adapter runs local work and stays off when unattached', async () => {
  const registry = new AdapterRegistry();
  registry.register(new HostBridgeAdapter());
  const manager = new AdapterManager({ registry, env: {}, retries: 0 });
  const off = await manager.execute({ kind: 'export', extras: { project: 'x' } });
  assert.equal(off.error?.code, 'PROVIDER_NOT_CONFIGURED');

  const handler: HostHandler = {
    id: 'android-media3',
    name: 'Android Media3 host',
    capabilities: {
      commands: ['export', 'video-editing', 'text-to-video'],
      features: ['local-only'],
      outputs: ['video'],
    },
    async invoke(command) {
      return {
        status: 200,
        body: { uri: `file:///render/${command.kind}.mp4`, durationSeconds: 4 },
      };
    },
  };
  manager.attachHost(handler);
  const execution = await manager.execute({ kind: 'export', extras: { project: 'x' } });
  assert.equal(execution.status, 'success');
  assert.equal(execution.adapterId, 'android-media3');
  assert.equal(execution.result?.media.uri, 'file:///render/export.mp4');
});

test('a verification failure is reported, not hidden', async () => {
  const adapter = videoAdapter({
    response: { uri: ['url'], durationSeconds: ['duration'] },
  });
  const { impl } = fetchJson({ url: 'https://cdn.test/out.mp4', duration: 40 });
  const manager = new AdapterManager({
    registry: withAdapters(adapter),
    env: ENV,
    fetchImpl: impl,
    retries: 0,
  });
  const execution = await manager.execute({ kind: 'text-to-video', prompt: 'x', durationSeconds: 4 });
  assert.equal(execution.status, 'failed');
  assert.equal(execution.error?.code, 'BRIDGE_VERIFICATION_FAILED');
  assert.ok(execution.verifications.some((check) => !check.passed && /duration/.test(check.description)));
});

test('presets are real configurations and stay disabled without keys', () => {
  assert.ok(BRIDGE_PRESETS.length >= 5);
  const ids = BRIDGE_PRESETS.map((preset) => preset.id);
  assert.equal(new Set(ids).size, ids.length);
  const registry = new AdapterRegistry();
  const report = new AdapterLoader(registry, {}).loadDefinitions('presets', BRIDGE_PRESETS);
  assert.equal(report.loaded.length, BRIDGE_PRESETS.length);
  assert.equal(registry.configured().length, 0);
  const meta = registry.get('meta-model-image');
  assert.equal(meta?.manifest.docsUrl, 'https://dev.meta.ai/docs');
  assert.deepEqual(meta?.manifest.capabilities.commands, ['text-to-image']);
});

function withAdapters(...adapters: HttpBridgeAdapter[]): AdapterRegistry {
  const registry = new AdapterRegistry();
  for (const adapter of adapters) registry.register(adapter);
  return registry;
}

function fakeFetchNeverCalled(): typeof fetch {
  return (async () => {
    throw new Error('fetch must not be called');
  }) as unknown as typeof fetch;
}
