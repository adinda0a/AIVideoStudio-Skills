import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { AdapterManager } from '../src/bridge/manager.js';
import { AdapterRegistry, AdapterLoader } from '../src/bridge/registry.js';
import { HttpBridgeAdapter } from '../src/bridge/adapters/http.js';
import { JobStore } from '../src/jobs/store.js';
import { GenerationJobRunner } from '../src/jobs/runner.js';

const ADAPTER = {
  id: 'test-video',
  name: 'Test video',
  vendor: 'test',
  baseUrl: 'http://example.test',
  path: '/gen',
  auth: { type: 'none' },
  commands: ['text-to-video'],
  features: ['async-job'],
  outputs: ['video'],
  poll: {
    statusPath: '/jobs/{jobId}',
    statusPathInBody: 'status',
    workingValues: ['processing'],
    successValues: ['succeeded'],
    failureValues: ['failed'],
    uriPaths: ['output'],
  },
  jobTimeoutSeconds: 60,
};

test('job runner submits, polls and completes with a real asset URL', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'jobs-'));
  try {
    let calls = 0;
    const fetchImpl = async (url: string) => {
      calls += 1;
      if (calls === 1) {
        return new Response(JSON.stringify({ id: 'job-1', status: 'processing' }), { status: 200 });
      }
      return new Response(JSON.stringify({ status: 'succeeded', output: 'data:video/mp4;base64,AAAA' }), { status: 200 });
    };
    const registry = new AdapterRegistry();
    new AdapterLoader(registry, process.env).loadDefinitions('test', [ADAPTER as never]);
    const bridge = new AdapterManager({ registry, env: process.env, fetchImpl: fetchImpl as never, realProviders: false, presets: false });
    const runner = new GenerationJobRunner({
      store: new JobStore(dir),
      bridge,
      fetchImpl: fetchImpl as never,
      pollIntervalMs: 0,
      sleep: async () => undefined,
    });
    const job = await runner.create({ kind: 'text-to-video', prompt: 'hello' } as never);
    await runner.submit(job.id);
    const finished = await runner.pollOnce(job.id);
    assert.equal(finished.status, 'DOWNLOADING');
    assert.equal(finished.result?.uri, 'data:video/mp4;base64,AAAA');
    assert.equal(finished.providerJobId, 'job-1');
    const reloaded = await runner.get(job.id);
    assert.equal(reloaded?.status, 'DOWNLOADING');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('job runner cancels a running job', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'jobs-'));
  try {
    const fetchImpl = async () => new Response(JSON.stringify({ id: 'job-2', status: 'processing' }), { status: 200 });
    const registry = new AdapterRegistry();
    new AdapterLoader(registry, process.env).loadDefinitions('test', [ADAPTER as never]);
    const bridge = new AdapterManager({ registry, env: process.env, fetchImpl: fetchImpl as never, realProviders: false, presets: false });
    const runner = new GenerationJobRunner({
      store: new JobStore(dir),
      bridge,
      fetchImpl: fetchImpl as never,
      pollIntervalMs: 0,
      sleep: async () => undefined,
    });
    const job = await runner.create({ kind: 'text-to-video', prompt: 'hello' } as never);
    const submitted = await runner.submit(job.id);
    assert.equal(submitted.status, 'SUBMITTED');
    const cancelled = await runner.cancel(job.id);
    assert.equal(cancelled.status, 'CANCELLED');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('job runner applies a webhook payload', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'jobs-'));
  try {
    const fetchImpl = async () => new Response(JSON.stringify({ id: 'job-3', status: 'processing' }), { status: 200 });
    const registry = new AdapterRegistry();
    new AdapterLoader(registry, process.env).loadDefinitions('test', [ADAPTER as never]);
    const bridge = new AdapterManager({ registry, env: process.env, fetchImpl: fetchImpl as never, realProviders: false, presets: false });
    const runner = new GenerationJobRunner({
      store: new JobStore(dir),
      bridge,
      fetchImpl: fetchImpl as never,
      pollIntervalMs: 0,
      sleep: async () => undefined,
    });
    const job = await runner.create({ kind: 'text-to-video', prompt: 'hello' } as never);
    await runner.submit(job.id);
    const updated = await runner.applyWebhook(job.id, { status: 'succeeded', output: 'data:video/mp4;base64,BBBB' });
    assert.equal(updated.status, 'DOWNLOADING');
    assert.equal(updated.result?.uri, 'data:video/mp4;base64,BBBB');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
