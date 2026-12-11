import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeManager } from './helpers.js';
import { ALL_PERMISSIONS } from '../src/core/permissions.js';
import { fakeSubtitleProvider } from './helpers-provider.js';
import { formatTimestamp, parseSrt, parseTimestamp, parseVtt, toSrt, toVtt } from '../src/subtitle/format.js';
import { AiProviderRegistry } from '../src/ai/provider.js';

test('SRT timestamps and files round-trip', () => {
  assert.equal(formatTimestamp(3661.5), '01:01:01,500');
  assert.equal(parseTimestamp('01:01:01,500'), 3661.5);
  const srt = '1\n00:00:01,000 --> 00:00:03,000\nHalo semua\n\n2\n00:00:04,500 --> 00:00:06,000\nSelamat pagi\n';
  const cues = parseSrt(srt);
  assert.equal(cues.length, 2);
  assert.equal(cues[0]!.text, 'Halo semua');
  assert.equal(parseSrt(toSrt(cues)).length, 2);
});

test('VTT files are parsed and written', () => {
  const vtt = 'WEBVTT\n\n00:00.500 --> 00:02.000\nHalo\n\n00:02.500 --> 00:04.000\nDunia\n';
  const cues = parseVtt(vtt);
  assert.equal(cues.length, 2);
  assert.equal(cues[1]!.text, 'Dunia');
  assert.match(toVtt(cues), /^WEBVTT/);
  assert.equal(parseVtt(toVtt(cues)).length, 2);
});

test('automatic subtitles use provided transcript segments', async () => {
  const { manager, cleanup } = await makeManager({ grants: ALL_PERMISSIONS });
  try {
    const record = await manager.executeSkill('subtitle.automatic', {
      segments: [
        { start: 0, end: 1.5, text: 'Halo semuanya' },
        { start: 1.6, end: 4, text: 'Hari ini kita belajar editing video dengan AI' },
      ],
      language: 'id',
    });
    assert.equal(record.status, 'success', record.error?.message);
    const cues = manager.project().subtitles.cues;
    assert.equal(cues.length, 2);
    assert.equal(cues[0]!.text, 'Halo semuanya');
    assert.equal(manager.project().subtitles.language, 'id');
  } finally {
    await cleanup();
  }
});

test('long transcript segments are split into readable cues', async () => {
  const { manager, cleanup } = await makeManager({ grants: ALL_PERMISSIONS });
  try {
    const longText = 'kita '.repeat(60).trim();
    const record = await manager.executeSkill('subtitle.automatic', {
      segments: [{ start: 0, end: 12, text: longText }],
      maxCharsPerCue: 40,
    });
    assert.equal(record.status, 'success', record.error?.message);
    const cues = manager.project().subtitles.cues;
    assert.ok(cues.length > 3, `expected several cues, got ${cues.length}`);
    assert.ok(cues.every((cue) => cue.text.length <= 45));
  } finally {
    await cleanup();
  }
});

test('automatic subtitles fail clearly without transcript or provider', async () => {
  const { manager, cleanup } = await makeManager({ grants: ALL_PERMISSIONS });
  try {
    const record = await manager.executeSkill('subtitle.automatic', { mediaUri: 'content://media/1' });
    assert.equal(record.status, 'rejected');
    assert.equal(record.error?.code, 'PROVIDER_UNAVAILABLE');
  } finally {
    await cleanup();
  }
});

test('translation uses a provider and keeps cue timing', async () => {
  const registry = new AiProviderRegistry();
  registry.register(fakeSubtitleProvider());
  const { manager, cleanup } = await makeManager({ grants: ALL_PERMISSIONS, aiRegistry: registry });
  try {
    await manager.executeSkill('subtitle.add', { text: 'Halo semua', start: 0, end: 2 });
    const before = manager.project().subtitles.cues.map((cue) => ({ start: cue.start, end: cue.end }));
    const record = await manager.executeSkill('subtitle.translate', { targetLanguage: 'en' });
    assert.equal(record.status, 'success', record.error?.message);
    const cues = manager.project().subtitles.cues;
    assert.match(cues[0]!.text, /^EN: Halo semua$/);
    assert.equal(cues[0]!.language, 'en');
    assert.deepEqual(cues.map((cue) => ({ start: cue.start, end: cue.end })), before);
  } finally {
    await cleanup();
  }
});

test('subtitle import, edit, animation and export work end to end', async () => {
  const { manager, cleanup } = await makeManager();
  try {
    const srt = '1\n00:00:00,500 --> 00:00:02,000\nBaris satu\n\n2\n00:00:02,500 --> 00:00:04,000\nBaris dua\n';
    const imported = await manager.executeSkill('subtitle.import', { format: 'srt', content: srt });
    assert.equal(imported.status, 'success', imported.error?.message);
    assert.equal(manager.project().subtitles.cues.length, 2);

    const cueId = manager.project().subtitles.cues[0]!.id;
    const edited = await manager.executeSkill('subtitle.edit', { cueId, text: 'Baris satu diubah' });
    assert.equal(edited.status, 'success', edited.error?.message);
    assert.equal(manager.project().subtitles.cues[0]!.text, 'Baris satu diubah');

    const animation = await manager.executeSkill('subtitle.text_animation', { type: 'pop', duration: 0.25 });
    assert.equal(animation.status, 'success', animation.error?.message);
    assert.equal(manager.project().subtitles.cues[0]!.style.animation?.type, 'pop');

    const style = await manager.executeSkill('subtitle.style', { fontSize: 44, position: 'center' });
    assert.equal(style.status, 'success', style.error?.message);
    assert.equal(manager.project().subtitles.cues[0]!.style.fontSize, 44);

    const exported = await manager.executeSkill('subtitle.export', { format: 'vtt' });
    assert.equal(exported.status, 'success', exported.error?.message);
    const artifact = exported.artifacts[0]!;
    assert.equal(artifact.name, 'subtitles.vtt');
    assert.match(String(artifact.content), /^WEBVTT/);
    assert.equal(parseVtt(String(artifact.content)).length, 2);
  } finally {
    await cleanup();
  }
});

test('shift moves cues and normalize removes overlap', async () => {
  const { manager, cleanup } = await makeManager();
  try {
    await manager.executeSkill('subtitle.add', { text: 'Satu', start: 0.2, end: 3 });
    await manager.executeSkill('subtitle.add', { text: 'Dua', start: 2.5, end: 5 });
    const shifted = await manager.executeSkill('subtitle.shift', { offset: -0.5 });
    assert.equal(shifted.status, 'success', shifted.error?.message);
    const normalized = await manager.executeSkill('subtitle.normalize', {});
    assert.equal(normalized.status, 'success', normalized.error?.message);
    const cues = manager.project().subtitles.cues;
    assert.ok(cues[0]!.end <= cues[1]!.start);
  } finally {
    await cleanup();
  }
});
