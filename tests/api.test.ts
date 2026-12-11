import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeManager } from './helpers.js';
import { handleApiRequest } from '../src/api/protocol.js';

test('health and skills endpoints answer with real data', async () => {
  const { manager, cleanup } = await makeManager();
  try {
    const health = await handleApiRequest(manager, 'GET', '/api/health', undefined);
    assert.equal(health.status, 200);
    assert.equal(health.body.ok, true);
    assert.ok(Number(health.body.skills) > 40);

    const skills = await handleApiRequest(manager, 'GET', '/api/skills', undefined);
    assert.equal(skills.status, 200);
    const list = skills.body.skills as Array<{ id: string }>;
    assert.ok(list.some((skill) => skill.id === 'video.trim'));

    const detail = await handleApiRequest(manager, 'GET', '/api/skills/video.trim', undefined);
    assert.equal(detail.status, 200);
    const summary = await handleApiRequest(manager, 'GET', '/api/skills/analysis.video_summary', undefined);
    assert.equal(summary.status, 200);
    assert.equal((summary.body.skill as { ready: boolean }).ready, true);

    const missing = await handleApiRequest(manager, 'GET', '/api/skills/nope.nope', undefined);
    assert.equal(missing.status, 404);
  } finally {
    await cleanup();
  }
});

test('command endpoint executes, clarifies and rejects correctly', async () => {
  const { manager, cleanup } = await makeManager();
  try {
    const ok = await handleApiRequest(manager, 'POST', '/api/command', { text: 'potong awal 1 detik' });
    assert.equal(ok.status, 200);
    assert.equal(ok.body.status, 'executed');
    assert.ok(Array.isArray((ok.body.record as { verifications: unknown[] }).verifications));

    const clarify = await handleApiRequest(manager, 'POST', '/api/command', { text: 'deteksi beat' });
    assert.equal(clarify.body.status, 'clarify');
    assert.ok(String(clarify.body.question).length > 5);

    const unknown = await handleApiRequest(manager, 'POST', '/api/command', { text: 'zzz qqq' });
    assert.equal(unknown.body.status, 'unknown');

    const bad = await handleApiRequest(manager, 'POST', '/api/command', {});
    assert.equal(bad.status, 400);

    const deleteWithoutApproval = await handleApiRequest(manager, 'POST', '/api/skill', { skillId: 'video.clip_delete' });
    assert.equal(deleteWithoutApproval.status, 400);
    assert.equal((deleteWithoutApproval.body.record as { error: { code: string } }).error.code, 'APPROVAL_REQUIRED');

    const deleteApproved = await handleApiRequest(manager, 'POST', '/api/skill', {
      skillId: 'video.clip_delete',
      approved: true,
    });
    assert.equal(deleteApproved.status, 200);
  } finally {
    await cleanup();
  }
});

test('plan endpoint runs steps in order and a good selection is kept', async () => {
  const { manager, cleanup } = await makeManager();
  try {
    const plan = await handleApiRequest(manager, 'POST', '/api/plan', {
      steps: [
        { skillId: 'video.trim', params: { edge: 'start', amount: 1 } },
        { skillId: 'video.brightness', params: { value: 0.1 } },
        { skillId: 'system.save_project', params: {} },
      ],
    });
    assert.equal(plan.status, 200);
    assert.equal(plan.body.status, 'success');
    const records = (plan.body.plan as { records: Array<{ status: string }> }).records;
    assert.equal(records.length, 3);
    assert.ok(records.every((record) => record.status === 'success'));

    const stopped = await handleApiRequest(manager, 'POST', '/api/plan', {
      steps: [
        { skillId: 'video.trim', params: { edge: 'start', amount: 1 } },
        { skillId: 'video.trim', params: { edge: 'start', amount: 999 } },
        { skillId: 'system.save_project', params: {} },
      ],
    });
    assert.equal(stopped.status, 422);
    assert.equal(stopped.body.status, 'partial');

    const select = await handleApiRequest(manager, 'POST', '/api/select', {
      clipIds: [manager.project().tracks[0]!.clips[0]!.id],
    });
    assert.equal(select.status, 200);
    const context = await handleApiRequest(manager, 'GET', '/api/context', undefined);
    assert.equal(context.status, 200);
  } finally {
    await cleanup();
  }
});

test('unknown routes return 404 and GET project returns the JSON model', async () => {
  const { manager, cleanup } = await makeManager();
  try {
    const project = await handleApiRequest(manager, 'GET', '/api/project', undefined);
    assert.equal(project.status, 200);
    const model = project.body.project as { tracks: unknown[]; settings: { width: number } };
    assert.equal(model.settings.width, 1920);
    assert.ok(Array.isArray(model.tracks));

    const notFound = await handleApiRequest(manager, 'GET', '/api/unknown', undefined);
    assert.equal(notFound.status, 404);

    const journal = await handleApiRequest(manager, 'GET', '/api/journal', undefined);
    assert.equal(journal.status, 200);
  } finally {
    await cleanup();
  }
});
