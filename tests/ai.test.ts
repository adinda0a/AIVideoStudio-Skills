import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FakeProvider, makeManager, videoClip } from './helpers.js';
import { ALL_PERMISSIONS } from '../src/core/permissions.js';
import { AiProviderRegistry, type AiCapability, type AiRequest } from '../src/ai/provider.js';

function registryWith(
  capabilities: AiCapability[],
  handler: (request: AiRequest) => Record<string, unknown>,
) {
  const registry = new AiProviderRegistry();
  const provider = new FakeProvider(capabilities, handler);
  registry.register(provider);
  return { registry, provider };
}

test('image generation adds a real asset and clip when a provider answers', async () => {
  const { registry, provider } = registryWith(['image-generation'], () => ({
    uri: 'file:///generated/cat.png',
    width: 1080,
    height: 1920,
  }));
  const { manager, cleanup } = await makeManager({ grants: ALL_PERMISSIONS, aiRegistry: registry });
  try {
    const before = manager.project().tracks[0]!.clips.length;
    const record = await manager.executeSkill('ai.image_generate', { prompt: 'a cat on a beach', duration: 3 });
    assert.equal(record.status, 'success', record.error?.message);
    assert.equal(provider.calls.length, 1);
    assert.equal(manager.project().assets.some((asset) => asset.uri === 'file:///generated/cat.png'), true);
    assert.equal(manager.project().tracks[0]!.clips.length, before + 1);
    assert.ok(record.verifications.every((verification) => verification.passed));
  } finally {
    await cleanup();
  }
});

test('AI skills fail with PROVIDER_UNAVAILABLE without a provider', async () => {
  const { manager, cleanup } = await makeManager({ grants: ALL_PERMISSIONS });
  try {
    const image = await manager.executeSkill('ai.image_generate', { prompt: 'cat' });
    assert.equal(image.status, 'rejected');
    assert.equal(image.error?.code, 'PROVIDER_UNAVAILABLE');

    const scene = await manager.executeSkill('ai.scene_detect', {});
    assert.equal(scene.error?.code, 'PROVIDER_UNAVAILABLE');

    const call = await manager.handleCommand('buat gambar matahari terbenam');
    assert.equal(call.skillId, 'ai.image_generate');
    assert.equal(call.status, 'rejected');
    assert.match(call.message, /provider/i);
  } finally {
    await cleanup();
  }
});

test('scene detection splits clips at provider boundaries', async () => {
  const { registry } = registryWith(['scene-detection'], () => ({
    scenes: [
      { start: 0, end: 3, label: 'intro' },
      { start: 3, end: 6, label: 'middle' },
      { start: 6, end: 8, label: 'end' },
    ],
  }));
  const { manager, cleanup } = await makeManager({ grants: ALL_PERMISSIONS, aiRegistry: registry });
  try {
    const record = await manager.executeSkill('ai.scene_detect', {});
    assert.equal(record.status, 'success', record.error?.message);
    assert.equal(manager.project().tracks[0]!.clips.length, 3);
    assert.equal(record.data?.splits instanceof Array, true);
  } finally {
    await cleanup();
  }
});

test('tracking stores a smoothed motion path on the clip', async () => {
  const { registry } = registryWith(['tracking'], () => ({
    points: [
      { time: 0, x: 0.1, y: 0.2, scale: 1 },
      { time: 1, x: 0.6, y: 0.2, scale: 1 },
      { time: 2, x: 0.9, y: 0.3, scale: 1.1 },
    ],
  }));
  const { manager, cleanup } = await makeManager({ grants: ALL_PERMISSIONS, aiRegistry: registry });
  try {
    const record = await manager.executeSkill('ai.track_subject', { label: 'person', smoothing: 0.4 });
    assert.equal(record.status, 'success', record.error?.message);
    const tracking = videoClip(manager.project()).tracking;
    assert.equal(tracking?.targetLabel, 'person');
    assert.equal(tracking?.points.length, 3);
  } finally {
    await cleanup();
  }
});

test('background removal stores the mask it received', async () => {
  const { registry } = registryWith(['background-removal'], () => ({ maskUri: 'file:///masks/1.png' }));
  const { manager, cleanup } = await makeManager({ grants: ALL_PERMISSIONS, aiRegistry: registry });
  try {
    const record = await manager.executeSkill('ai.background_remove', {});
    assert.equal(record.status, 'success', record.error?.message);
    const effect = videoClip(manager.project()).effects.find((item) => item.type === 'background-removal');
    assert.equal(effect?.params.maskUri, 'file:///masks/1.png');
  } finally {
    await cleanup();
  }
});

test('a provider that returns bad data fails the skill and rolls back', async () => {
  const { registry } = registryWith(['video-generation'], () => ({ duration: 5 }));
  const { manager, cleanup } = await makeManager({ grants: ALL_PERMISSIONS, aiRegistry: registry });
  try {
    const revision = manager.project().revision;
    const record = await manager.executeSkill('ai.video_generate', { prompt: 'waves' });
    assert.equal(record.status, 'rejected');
    assert.equal(record.error?.code, 'SKILL_FAILED');
    assert.equal(manager.project().revision, revision);
  } finally {
    await cleanup();
  }
});

test('creative suggestions return provider ideas as an artifact', async () => {
  const { registry } = registryWith(['creative-suggestion'], () => ({
    suggestions: [{ idea: 'Start with the strongest hook.', reason: 'Retention improves.' }],
  }));
  const { manager, cleanup } = await makeManager({ grants: ALL_PERMISSIONS, aiRegistry: registry });
  try {
    const record = await manager.executeSkill('ai.creative_suggestions', {});
    assert.equal(record.status, 'success', record.error?.message);
    assert.equal(record.artifacts[0]?.name, 'creative-suggestions.json');
  } finally {
    await cleanup();
  }
});
