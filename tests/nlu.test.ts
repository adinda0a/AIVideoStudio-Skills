import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeManager, twoClipProject, videoClip } from './helpers.js';
import { clickTrack } from '../src/skills/audio.js';
import { ALL_PERMISSIONS } from '../src/core/permissions.js';

test('the ten example commands map to the right skills', async () => {
  const { manager, cleanup } = await makeManager();
  try {
    const expectations: Array<{ text: string; skillId: string; status: string }> = [
      { text: 'Bikin video ini lebih cinematic.', skillId: 'video.cinematic_edit', status: 'executed' },
      { text: 'Potong bagian awal sedikit.', skillId: 'video.trim', status: 'executed' },
      { text: 'Kasih efek slowmo di bagian ini.', skillId: 'video.slow_motion', status: 'executed' },
      { text: 'Bikin transisinya lebih halus.', skillId: 'video.transition', status: 'executed' },
      { text: 'Naikin brightness tapi jangan terlalu terang.', skillId: 'video.brightness', status: 'executed' },
      { text: 'Ikuti beat musiknya.', skillId: 'audio.beat_sync', status: 'rejected' },
      { text: 'Tambahin subtitle otomatis.', skillId: 'subtitle.automatic', status: 'rejected' },
      { text: 'Buat seperti video TikTok.', skillId: 'social.tiktok', status: 'executed' },
      { text: 'Undo perubahan terakhir.', skillId: 'system.undo', status: 'executed' },
      { text: 'Simpan project ini.', skillId: 'system.save_project', status: 'executed' },
    ];
    for (const expectation of expectations) {
      const outcome = await manager.handleCommand(expectation.text);
      assert.equal(outcome.skillId, expectation.skillId, `"${expectation.text}" mapped to ${outcome.skillId}`);
      assert.equal(outcome.status, expectation.status, `"${expectation.text}" -> ${outcome.message}`);
      assert.ok((outcome.confidence ?? 0) >= 0.7, `confidence for "${expectation.text}" was ${outcome.confidence}`);
    }
  } finally {
    await cleanup();
  }
});

test('cinematic command changes colour and fps', async () => {
  const { manager, cleanup } = await makeManager();
  try {
    const outcome = await manager.handleCommand('bikin video ini lebih cinematic');
    assert.equal(outcome.status, 'executed');
    assert.equal(videoClip(manager.project()).color.contrast > 0, true);
    assert.equal(manager.project().settings.fps, 24);
  } finally {
    await cleanup();
  }
});

test('brightness respects "jangan terlalu terang"', async () => {
  const { manager, cleanup } = await makeManager();
  try {
    const outcome = await manager.handleCommand('naikin brightness tapi jangan terlalu terang');
    assert.equal(outcome.status, 'executed');
    const brightness = videoClip(manager.project()).color.brightness;
    assert.ok(brightness > 0 && brightness <= 0.35, `brightness was ${brightness}`);
  } finally {
    await cleanup();
  }
});

test('smooth transition uses the previous duration from context', async () => {
  const { manager, cleanup } = await makeManager();
  try {
    const first = await manager.handleCommand('tambahkan transisi');
    assert.equal(first.status, 'executed');
    const second = await manager.handleCommand('bikin transisinya lebih halus');
    assert.equal(second.status, 'executed');
    assert.equal(videoClip(manager.project()).transitionIn?.duration, 1);
    assert.equal(videoClip(manager.project()).transitionIn?.type, 'crossfade');
  } finally {
    await cleanup();
  }
});

test('typos, abbreviations and mixed language still work', async () => {
  const { manager, cleanup } = await makeManager();
  try {
    const typo = await manager.handleCommand('bikin brigthness lebih tinggi');
    assert.equal(typo.skillId, 'video.brightness');
    assert.equal(typo.status, 'executed');

    const mixed = await manager.handleCommand('trim the start by 2 seconds');
    assert.equal(mixed.skillId, 'video.trim');
    assert.equal(mixed.status, 'executed');
    assert.equal(videoClip(manager.project()).duration, 6);

    const english = await manager.handleCommand('make it cinematic');
    assert.equal(english.skillId, 'video.cinematic_edit');

    const abbrev = await manager.handleCommand('subs otomatis');
    assert.equal(abbrev.skillId, 'subtitle.automatic');

    const informal = await manager.handleCommand('potong dikit di awal');
    assert.equal(informal.skillId, 'video.trim');
    assert.equal(informal.status, 'executed');
  } finally {
    await cleanup();
  }
});

test('ambiguous clip target asks a clarification question', async () => {
  const { manager, cleanup } = await makeManager({ project: twoClipProject() });
  try {
    const outcome = await manager.handleCommand('kasih efek slowmo di bagian ini');
    assert.equal(outcome.status, 'clarify');
    assert.ok(outcome.question?.includes('Klip mana'));
    assert.equal(outcome.record, undefined);
    assert.equal(manager.project().revision, 1);
  } finally {
    await cleanup();
  }
});

test('a selection resolves the ambiguity', async () => {
  const { manager, cleanup } = await makeManager({ project: twoClipProject() });
  try {
    const second = manager.project().tracks[0]!.clips[1]!;
    const outcome = await manager.handleCommand('kasih efek slowmo di bagian ini', { clipIds: [second.id] });
    assert.equal(outcome.status, 'executed');
    const updated = manager.project().tracks[0]!.clips.find((clip) => clip.id === second.id)!;
    assert.equal(updated.speed, 0.5);
    assert.equal(manager.project().tracks[0]!.clips[0]!.speed, 1);
  } finally {
    await cleanup();
  }
});

test('beat sync works after beat detection on decoded samples', async () => {
  const { manager, cleanup } = await makeManager({ project: twoClipProject() });
  try {
    const before = await manager.handleCommand('ikuti beat musiknya');
    assert.equal(before.skillId, 'audio.beat_sync');
    assert.equal(before.status, 'rejected');
    assert.match(before.message, /beat/i);

    const samples = clickTrack(120, 12);
    const detection = await manager.executeSkill('audio.beat_detect', { samples, sampleRate: 44100 });
    assert.equal(detection.status, 'success');
    assert.ok(manager.project().beats.length > 10);

    const after = await manager.handleCommand('ikuti beat musiknya');
    assert.equal(after.status, 'executed');
    assert.ok((after.record?.data?.snapped as unknown[]).length >= 1);
  } finally {
    await cleanup();
  }
});

test('beat detection without samples asks for media', async () => {
  const { manager, cleanup } = await makeManager();
  try {
    const outcome = await manager.handleCommand('deteksi beat musiknya');
    assert.equal(outcome.status, 'clarify');
    assert.match(outcome.question ?? '', /sampel audio|samples/i);
  } finally {
    await cleanup();
  }
});

test('unknown commands get suggestions, not a fake action', async () => {
  const { manager, cleanup } = await makeManager();
  try {
    const outcome = await manager.handleCommand('cuaca hari ini bagaimana ya');
    assert.equal(outcome.status, 'unknown');
    assert.equal(outcome.record, undefined);
    assert.equal(manager.project().revision, 1);
    assert.ok(outcome.message.length > 10);
  } finally {
    await cleanup();
  }
});

test('subtitles without a transcript explain what is missing', async () => {
  const { manager, cleanup } = await makeManager({ grants: ALL_PERMISSIONS });
  try {
    const outcome = await manager.handleCommand('tambahin subtitle otomatis');
    assert.equal(outcome.status, 'rejected');
    assert.match(outcome.message, /transcript|provider/i);
  } finally {
    await cleanup();
  }
});

test('save creates a project file and undo needs history', async () => {
  const { manager, dir, cleanup } = await makeManager();
  try {
    const save = await manager.handleCommand('simpan project ini');
    assert.equal(save.status, 'executed');
    assert.ok(String(save.record?.data?.path).startsWith(dir));

    const fresh = await makeManager();
    try {
      const undo = await fresh.manager.handleCommand('undo perubahan terakhir');
      assert.equal(undo.status, 'rejected');
      assert.match(undo.message, /undo/i);
    } finally {
      await fresh.cleanup();
    }
  } finally {
    await cleanup();
  }
});
