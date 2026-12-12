import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { AdapterManager } from '../src/bridge/manager.js';
import { AdapterRegistry, AdapterLoader } from '../src/bridge/registry.js';
import { MediaAssetStore } from '../src/assets/registry.js';
import { JobStore } from '../src/jobs/store.js';
import { GenerationJobRunner } from '../src/jobs/runner.js';
import { EditorService } from '../src/editor/editor.js';
import { AiStudioPipeline } from '../src/studio/pipeline.js';
import { createProject } from '../src/timeline/model.js';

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

test('studio pipeline turns a provider result into a saved asset', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-'));
  try {
    let calls = 0;
    const fetchImpl = async () => {
      calls += 1;
      if (calls === 1) return new Response(JSON.stringify({ id: 'job-1', status: 'processing' }), { status: 200 });
      return new Response(JSON.stringify({ status: 'succeeded', output: 'data:image/png;base64,AAAA' }), { status: 200 });
    };
    const registry = new AdapterRegistry();
    new AdapterLoader(registry, process.env).loadDefinitions('test', [ADAPTER as never]);
    const bridge = new AdapterManager({ registry, env: process.env, fetchImpl: fetchImpl as never, realProviders: false, presets: false });
    const assets = new MediaAssetStore(join(dir, 'assets'));
    const jobs = new GenerationJobRunner({ store: new JobStore(join(dir, 'jobs')), bridge, fetchImpl: fetchImpl as never, pollIntervalMs: 0, sleep: async () => undefined });
    const editor = new EditorService(createProject('P'));
    const pipeline = new AiStudioPipeline({ bridge, jobs, assets, editor });
    const result = await pipeline.produce({ prompt: 'make a thumbnail', kind: 'text-to-video' });
    assert.equal(result.status, 'COMPLETED');
    assert.ok(result.asset);
    assert.equal(result.asset?.kind, 'image');
    const reloaded = await jobs.get(result.job.id);
    assert.equal(reloaded?.assetId, result.asset?.id);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
