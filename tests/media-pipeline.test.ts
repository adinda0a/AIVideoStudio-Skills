import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, stat } from 'node:fs/promises';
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

test('media pipeline downloads an http asset and inserts a real clip', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'pipeline-'));
  try {
    const fetchImpl = async (url: string) => {
      if (url === 'http://example.test/gen') {
        return new Response(JSON.stringify({ id: 'job-1', status: 'processing' }), { status: 200 });
      }
      if (url === 'http://example.test/jobs/job-1') {
        return new Response(JSON.stringify({ status: 'succeeded', output: 'http://example.test/media.mp4' }), { status: 200 });
      }
      if (url === 'http://example.test/media.mp4') {
        const wav = Buffer.alloc(44 + 16000);
        wav.write('RIFF', 0);
        wav.writeUInt32LE(16000 + 36, 4);
        wav.write('WAVE', 8);
        wav.write('fmt ', 12);
        wav.writeUInt32LE(16, 16);
        wav.writeUInt16LE(1, 20);
        wav.writeUInt16LE(1, 22);
        wav.writeUInt32LE(8000, 24);
        wav.writeUInt32LE(16000, 28);
        wav.writeUInt16LE(2, 32);
        wav.writeUInt16LE(16, 34);
        wav.write('data', 36);
        wav.writeUInt32LE(16000, 40);
        return new Response(wav, { status: 200, headers: { 'content-type': 'audio/wav' } });
      }
      return new Response('not found', { status: 404 });
    };
    const registry = new AdapterRegistry();
    new AdapterLoader(registry, process.env).loadDefinitions('test', [ADAPTER as never]);
    const bridge = new AdapterManager({ registry, env: process.env, fetchImpl: fetchImpl as never, realProviders: false, presets: false });
    const assets = new MediaAssetStore(join(dir, 'assets'), { fetchImpl: fetchImpl as never });
    const jobs = new GenerationJobRunner({ store: new JobStore(join(dir, 'jobs')), bridge, fetchImpl: fetchImpl as never, pollIntervalMs: 0, sleep: async () => undefined });
    const editor = new EditorService(createProject('P'));
    const beforeRevision = editor.project.revision;
    const pipeline = new AiStudioPipeline({ bridge, jobs, assets, editor });
    const result = await pipeline.produce({ prompt: 'make a clip', kind: 'text-to-video' });
    assert.equal(result.status, 'COMPLETED');
    assert.ok(result.asset);
    assert.equal(result.asset?.kind, 'audio');
    const info = await stat(result.asset!.path);
    assert.ok(info.size > 0);
    assert.ok(result.clipId);
    assert.ok(result.project);
    assert.ok(result.project!.revision > beforeRevision);
    const reloaded = await jobs.get(result.job.id);
    assert.equal(reloaded?.assetId, result.asset?.id);
    assert.equal(reloaded?.status, 'COMPLETED');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('studio resume finishes a downloading job without inventing media', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'resume-'));
  try {
    const fetchImpl = async (url: string) => {
      if (url === 'http://example.test/media2.mp4') {
        return new Response(Buffer.from([0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70]), {
          status: 200,
          headers: { 'content-type': 'video/mp4' },
        });
      }
      return new Response('not found', { status: 404 });
    };
    const registry = new AdapterRegistry();
    new AdapterLoader(registry, process.env).loadDefinitions('test', [ADAPTER as never]);
    const bridge = new AdapterManager({ registry, env: process.env, fetchImpl: fetchImpl as never, realProviders: false, presets: false });
    const assets = new MediaAssetStore(join(dir, 'assets'), { fetchImpl: fetchImpl as never });
    const jobs = new GenerationJobRunner({ store: new JobStore(join(dir, 'jobs')), bridge, fetchImpl: fetchImpl as never, pollIntervalMs: 0, sleep: async () => undefined });
    const job = await jobs.create({ kind: 'text-to-video', prompt: 'resume me' } as never);
    const rec = await jobs.get(job.id);
    rec!.status = 'DOWNLOADING';
    rec!.result = { uri: 'http://example.test/media2.mp4' };
    rec!.adapterId = 'test-video';
    await jobs.store.save(rec!);
    const editor = new EditorService(createProject('P'));
    const pipeline = new AiStudioPipeline({ bridge, jobs, assets, editor });
    const resumed = await pipeline.resume();
    assert.equal(resumed.attached.length, 1);
    const after = await jobs.get(job.id);
    assert.equal(after?.status, 'COMPLETED');
    assert.ok(after?.assetId);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
