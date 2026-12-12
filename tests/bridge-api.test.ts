import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeManager } from './helpers.js';
import { handleApiRequest } from '../src/api/protocol.js';

const IDEA = 'Seorang pahlawan muda melindungi kota dari monster raksasa.';

test('bridge endpoints list adapters and explain capabilities', async () => {
  const { manager, cleanup } = await makeManager();
  try {
    const health = await handleApiRequest(manager, 'GET', '/api/health', undefined);
    assert.equal(health.status, 200);
    assert.ok(Number(health.body.adapters) >= 6);
    assert.equal(health.body.configuredAdapters, 0);

    const catalog = await handleApiRequest(manager, 'GET', '/api/bridge/adapters', undefined);
    assert.equal(catalog.status, 200);
    const adapters = catalog.body.adapters as Array<{ manifest: { id: string }; status: { configured: boolean; missing: string[] } }>;
    assert.ok(adapters.some((adapter) => adapter.manifest.id === 'http-video-generic'));
    assert.ok(adapters.every((adapter) => !adapter.status.configured));

    const meta = await handleApiRequest(manager, 'GET', '/api/bridge/adapters/meta-model-image', undefined);
    assert.equal(meta.status, 200);
    const missing = (meta.body.adapter as { status: { missing: string[] } }).status.missing;
    assert.ok(missing.includes('META_API_KEY'));

    const explain = await handleApiRequest(manager, 'GET', '/api/bridge/capabilities?command=text-to-video', undefined);
    assert.equal(explain.status, 200);
    assert.ok(Array.isArray(explain.body.matches));

    const missingAdapter = await handleApiRequest(manager, 'GET', '/api/bridge/adapters/nope', undefined);
    assert.equal(missingAdapter.status, 404);

    const log = await handleApiRequest(manager, 'GET', '/api/bridge/executions', undefined);
    assert.equal(log.status, 200);
    assert.ok(Array.isArray(log.body.executions));
  } finally {
    await cleanup();
  }
});

test('a generation request without a configured provider fails honestly', async () => {
  const { manager, cleanup } = await makeManager();
  try {
    const dryRun = await handleApiRequest(manager, 'POST', '/api/bridge/command', {
      kind: 'text-to-video',
      prompt: 'a beach',
      durationSeconds: 4,
      dryRun: true,
    });
    assert.equal(dryRun.status, 422);
    assert.equal((dryRun.body.execution as { error: { code: string } }).error.code, 'PROVIDER_NOT_CONFIGURED');

    const invalid = await handleApiRequest(manager, 'POST', '/api/bridge/command', { kind: 'text-to-video' });
    assert.equal(invalid.status, 422);
    assert.equal((invalid.body.execution as { error: { code: string } }).error.code, 'INVALID_COMMAND');

    const noKind = await handleApiRequest(manager, 'POST', '/api/bridge/command', {});
    assert.equal(noKind.status, 400);
  } finally {
    await cleanup();
  }
});

test('film endpoints create, load and advance a project', async () => {
  const { manager, cleanup } = await makeManager();
  try {
    const created = await handleApiRequest(manager, 'POST', '/api/film', { idea: IDEA });
    assert.equal(created.status, 201);
    const film = created.body.film as { id: string; stage: string; title: string };
    assert.equal(film.stage, 'idea');
    assert.ok(film.id.startsWith('film-'));

    const story = await handleApiRequest(manager, 'POST', `/api/film/${film.id}/advance`, {});
    assert.equal(story.status, 200);
    assert.equal(story.body.stage, 'story');

    const script = await handleApiRequest(manager, 'POST', `/api/film/${film.id}/advance`, {});
    assert.equal(script.body.stage, 'script');

    const loaded = await handleApiRequest(manager, 'GET', `/api/film/${film.id}`, undefined);
    assert.equal(loaded.status, 200);
    const document = loaded.body.film as { story: { title: string }; script: { scenes: unknown[] } };
    assert.ok(document.story.title.length > 0);
    assert.ok(document.script.scenes.length > 0);

    const quality = await handleApiRequest(manager, 'GET', `/api/film/${film.id}/quality`, undefined);
    assert.equal(quality.status, 200);
    assert.equal((quality.body.report as { ok: boolean }).ok, false);

    const paused = await handleApiRequest(manager, 'POST', `/api/film/${film.id}/pause`, {});
    assert.equal(paused.status, 200);
    const blocked = await handleApiRequest(manager, 'POST', `/api/film/${film.id}/advance`, {});
    assert.equal(blocked.status, 409);
    assert.equal((blocked.body.error as { code: string }).code, 'STAGE_BLOCKED');

    const listed = await handleApiRequest(manager, 'GET', '/api/film', undefined);
    assert.equal(listed.status, 200);
    assert.ok((listed.body.projects as unknown[]).length >= 1);
  } finally {
    await cleanup();
  }
});

test('film routes return clear errors for bad input and unknown projects', async () => {
  const { manager, cleanup } = await makeManager();
  try {
    const bad = await handleApiRequest(manager, 'POST', '/api/film', { idea: 'a' });
    assert.equal(bad.status, 400);

    const missing = await handleApiRequest(manager, 'GET', '/api/film/film-nope', undefined);
    assert.equal(missing.status, 404);

    const created = await handleApiRequest(manager, 'POST', '/api/film', { idea: IDEA });
    const id = (created.body.film as { id: string }).id;

    const unknownAction = await handleApiRequest(manager, 'POST', `/api/film/${id}/nope`, {});
    assert.equal(unknownAction.status, 404);

    const badStage = await handleApiRequest(manager, 'POST', `/api/film/${id}/run-to`, { stage: 'moon' });
    assert.equal(badStage.status, 400);
    assert.equal((badStage.body.error as { code: string }).code, 'INVALID_STAGE');

    const exportBlocked = await handleApiRequest(manager, 'POST', `/api/film/${id}/export`, {});
    assert.equal(exportBlocked.status, 422);
    assert.equal((exportBlocked.body.error as { code: string }).code, 'QUALITY_FAILED');
  } finally {
    await cleanup();
  }
});
