import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { AIVideoStudioSkills } from '../src/manager.js';

test('assistant plans a trim command', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'assistant-'));
  try {
    const manager = await AIVideoStudioSkills.create({ baseDir: dir, studio: false });
    const plan = manager.assistant.plan('potong awal 2 detik clip pertama');
    assert.equal(plan.steps.length, 1);
    assert.equal(plan.steps[0]?.skillId, 'video.trim');
    assert.equal(plan.steps[0]?.params.edge, 'start');
    assert.equal(plan.steps[0]?.params.amount, 2);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('assistant reports clarify when a clip is required but none is selected', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'assistant-'));
  try {
    const manager = await AIVideoStudioSkills.create({ baseDir: dir, studio: false });
    const result = await manager.assistant.command('potong awal 2 detik');
    assert.equal(result.status, 'clarify');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
