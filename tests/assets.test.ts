import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { MediaAssetStore, AssetError, decodeDataUri, probeMedia } from '../src/assets/registry.js';

test('asset store imports a file, probes it and searches it', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'assets-'));
  try {
    const source = join(dir, 'clip.wav');
    const pcm = Buffer.alloc(44 + 1000);
    // Minimal RIFF/WAVE header with 1000 bytes of PCM.
    pcm.write('RIFF', 0);
    pcm.writeUInt32LE(1000 + 36, 4);
    pcm.write('WAVE', 8);
    pcm.write('fmt ', 12);
    pcm.writeUInt32LE(16, 16);
    pcm.writeUInt16LE(1, 20);
    pcm.writeUInt16LE(1, 22);
    pcm.writeUInt32LE(8000, 24);
    pcm.writeUInt32LE(16000, 28);
    pcm.writeUInt16LE(2, 32);
    pcm.writeUInt16LE(16, 34);
    pcm.write('data', 36);
    pcm.writeUInt32LE(1000, 40);
    await writeFile(source, pcm);
    const store = new MediaAssetStore(join(dir, 'library'));
    const asset = await store.importFile(source, { label: 'My clip', tags: ['voice'] });
    assert.equal(asset.kind, 'audio');
    assert.equal(asset.mimeType, 'audio/wav');
    assert.ok(asset.durationSeconds && asset.durationSeconds > 0);
    const found = await store.search('voice');
    assert.equal(found.length, 1);
    assert.equal(found[0]!.id, asset.id);
    const missing = await store.missing();
    assert.equal(missing.length, 0);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('asset store downloads a data URI into a real file', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'assets-'));
  try {
    const store = new MediaAssetStore(join(dir, 'library'));
    const asset = await store.download('data:image/png;base64,AAAA', { label: 'Generated' });
    assert.equal(asset.kind, 'image');
    assert.equal(asset.mimeType, 'image/png');
    const info = await (await import('node:fs/promises')).stat(asset.path);
    assert.ok(info.size > 0);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('asset store requires approval before deleting', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'assets-'));
  try {
    const store = new MediaAssetStore(join(dir, 'library'));
    const asset = await store.addBuffer(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), { fileName: 'x.png' });
    let thrown = false;
    try {
      await store.delete(asset.id);
    } catch (error) {
      thrown = error instanceof AssetError && error.assetCode === 'ASSET_APPROVAL_REQUIRED';
    }
    assert.equal(thrown, true);
    const result = await store.delete(asset.id, { approved: true });
    assert.equal(result.deleted, asset.id);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('probeMedia reports image dimensions', () => {
  const bytes = Buffer.from([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
    0x00, 0x00, 0x00, 0x02, 0x00, 0x00, 0x00, 0x03, 0x08, 0x02, 0x00, 0x00, 0x00,
  ]);
  const probe = probeMedia(bytes, 'x.png');
  assert.equal(probe.width, 2);
  assert.equal(probe.height, 3);
  const parsed = decodeDataUri('data:image/png;base64,AAAA');
  assert.equal(parsed.mimeType, 'image/png');
  assert.ok(parsed.bytes.length > 0);
});
