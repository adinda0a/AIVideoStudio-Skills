import { test } from 'node:test';
import assert from 'node:assert/strict';
import { access } from 'node:fs/promises';
import { makeManager, registerSkill, videoClip } from './helpers.js';
import { trimClip } from '../src/timeline/ops.js';
import { ALL_PERMISSIONS } from '../src/core/permissions.js';
import type { Skill } from '../src/core/types.js';

test('executes a skill and verifies the real result', async () => {
  const { manager, cleanup } = await makeManager();
  try {
    const record = await manager.executeSkill('video.trim', { edge: 'start', amount: 1.5 });
    assert.equal(record.status, 'success');
    assert.equal(record.error, undefined);
    assert.equal(manager.project().tracks[0]!.clips[0]!.duration, 6.5);
    assert.equal(manager.project().revision, 2);
    assert.ok(record.verifications.length >= 2);
    assert.ok(record.verifications.every((verification) => verification.passed));
    assert.ok(record.executionId.length > 10);
  } finally {
    await cleanup();
  }
});

test('rejects unknown skills and invalid parameters', async () => {
  const { manager, cleanup } = await makeManager();
  try {
    const unknown = await manager.executeSkill('video.does_not_exist', {});
    assert.equal(unknown.status, 'rejected');
    assert.equal(unknown.error?.code, 'SKILL_NOT_FOUND');

    const invalid = await manager.executeSkill('video.trim', { edge: 'start', amount: -3 });
    assert.equal(invalid.status, 'rejected');
    assert.equal(invalid.error?.code, 'INVALID_PARAMETERS');

    const missing = await manager.executeSkill('video.trim', { edge: 'start' });
    assert.equal(missing.error?.code, 'INVALID_PARAMETERS');

    const extra = await manager.executeSkill('video.trim', { edge: 'start', amount: 1, nonsense: true });
    assert.equal(extra.error?.code, 'INVALID_PARAMETERS');
  } finally {
    await cleanup();
  }
});

test('refuses to run without permission', async () => {
  const { manager, cleanup } = await makeManager({ grants: ['project:read'] });
  try {
    const record = await manager.executeSkill('video.trim', { edge: 'start', amount: 1 });
    assert.equal(record.status, 'rejected');
    assert.equal(record.error?.code, 'MISSING_PERMISSION');
    assert.equal(manager.project().tracks[0]!.clips[0]!.duration, 8);
  } finally {
    await cleanup();
  }
});

test('asks for approval before a destructive change', async () => {
  const { manager, cleanup } = await makeManager();
  try {
    const rejected = await manager.executeSkill('video.clip_delete', {});
    assert.equal(rejected.status, 'rejected');
    assert.equal(rejected.error?.code, 'APPROVAL_REQUIRED');
    assert.equal(manager.project().tracks[0]!.clips.length, 1);

    const approved = await manager.executeSkill('video.clip_delete', {}, { approved: true });
    assert.equal(approved.status, 'success');
    assert.equal(manager.project().tracks[0]!.clips.length, 0);
  } finally {
    await cleanup();
  }
});

test('rolls back when a verification fails', async () => {
  const { manager, cleanup } = await makeManager();
  try {
    const clipId = videoClip(manager.project()).id;
    const bad: Skill = {
      manifest: {
        id: 'test.bad_trim',
        name: 'Bad trim',
        version: '1.0.0',
        description: 'A test skill that trims but verifies the wrong duration.',
        category: 'video',
        parameters: {},
        input: { requires: ['project', 'timeline'], description: 'A project.' },
        output: { describes: 'Nothing useful.', fields: [] },
        dependencies: {},
        permissions: ['project:read', 'timeline:write'],
        examples: [{ utterance: 'bad trim', params: {} }],
        instructions: 'Used by the test suite only.',
      },
      execute: async (context) => {
        trimClip(context.project, clipId, 'start', 1);
        return {
          summary: 'Trimmed with a wrong expectation.',
          verifications: [
            { kind: 'clip-property', description: 'Duration must be 999.', clipId, path: 'duration', op: 'eq', value: 999 },
          ],
        };
      },
    };
    registerSkill(manager, bad);
    const record = await manager.executeSkill('test.bad_trim', {});
    assert.equal(record.status, 'failed');
    assert.equal(record.error?.code, 'VERIFICATION_FAILED');
    assert.equal(manager.project().tracks[0]!.clips[0]!.duration, 8);
    assert.equal(manager.project().revision, 1);
  } finally {
    await cleanup();
  }
});

test('dry run validates without changing the project', async () => {
  const { manager, cleanup } = await makeManager();
  try {
    const record = await manager.executeSkill('video.trim', { edge: 'start', amount: 1 }, { dryRun: true });
    assert.equal(record.status, 'success');
    assert.match(record.summary, /dry run/i);
    assert.equal(manager.project().tracks[0]!.clips[0]!.duration, 8);
  } finally {
    await cleanup();
  }
});

test('undo and redo change the project for real', async () => {
  const { manager, cleanup } = await makeManager();
  try {
    await manager.executeSkill('video.trim', { edge: 'start', amount: 1 });
    assert.equal(videoClip(manager.project()).duration, 7);
    const undone = await manager.executeSkill('system.undo', {});
    assert.equal(undone.status, 'success');
    assert.equal(videoClip(manager.project()).duration, 8);
    const redone = await manager.executeSkill('system.redo', {});
    assert.equal(redone.status, 'success');
    assert.equal(videoClip(manager.project()).duration, 7);
    const nothing = await manager.executeSkill('system.undo', {});
    assert.equal(nothing.status, 'success');
    await manager.executeSkill('system.undo', {});
    const empty = await manager.executeSkill('system.undo', {});
    assert.equal(empty.status, 'rejected');
    assert.equal(empty.error?.code, 'NOTHING_TO_UNDO');
  } finally {
    await cleanup();
  }
});

test('saves and loads a project file', async () => {
  const { manager, dir, cleanup } = await makeManager();
  try {
    const saved = await manager.executeSkill('system.save_project', {});
    assert.equal(saved.status, 'success');
    const path = String(saved.data?.path);
    assert.ok(path.startsWith(dir));
    await access(path);

    const savedRevision = manager.project().revision;
    await manager.executeSkill('video.trim', { edge: 'end', amount: 2 });
    assert.equal(videoClip(manager.project()).duration, 6);

    const loaded = await manager.executeSkill('system.load_project', { path }, { approved: true });
    assert.equal(loaded.status, 'success');
    assert.equal(manager.project().revision, savedRevision);
    assert.equal(videoClip(manager.project()).duration, 8);
  } finally {
    await cleanup();
  }
});

test('journal records every run and rejects dependencies that are missing', async () => {
  const { manager, cleanup } = await makeManager();
  try {
    await manager.executeSkill('video.trim', { edge: 'start', amount: 1 });
    await manager.executeSkill('video.trim', { edge: 'start', amount: 999 });
    assert.equal(manager.journal.stats().total, 2);
    assert.equal(manager.journal.stats().success, 1);
    assert.equal(manager.journal.stats().rejected, 1);

    const dependent: Skill = {
      manifest: {
        id: 'test.needs_missing',
        name: 'Needs a missing skill',
        version: '1.0.0',
        description: 'Declares a dependency that is not registered.',
        category: 'system',
        parameters: {},
        input: { requires: ['project'], description: 'A project.' },
        output: { describes: 'Nothing.', fields: [] },
        dependencies: { skills: ['does.not.exist'] },
        permissions: ['project:read'],
        examples: [{ utterance: 'needs missing', params: {} }],
        instructions: 'Used by the test suite only.',
      },
      execute: async () => ({ summary: 'never runs' }),
    };
    registerSkill(manager, dependent);
    const record = await manager.executeSkill('test.needs_missing', {});
    assert.equal(record.error?.code, 'DEPENDENCY_UNRESOLVED');
  } finally {
    await cleanup();
  }
});

test('approval can be granted through the manager for AI work', async () => {
  const { manager, cleanup } = await makeManager({ grants: ALL_PERMISSIONS });
  try {
    const record = await manager.executeSkill('video.effect', { type: 'vhs' });
    assert.equal(record.status, 'success');
    assert.equal(videoClip(manager.project()).effects[0]?.type, 'vhs');
  } finally {
    await cleanup();
  }
});
