import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { makeManager } from './helpers.js';

const ANDROID_DIR = resolve('android/skills-client/src/main/java/ai/aivideostudio/skills');

/**
 * These are offline contract tests for the Android module. The Kotlin code is
 * NOT compiled in this repository (no JDK or Android SDK). These tests check
 * that the JSON the engine sends still has the fields the Kotlin models read,
 * and that the source files the app copies declare the expected contracts.
 */
test('the project JSON keeps every field the Android models decode', async () => {
  const { manager, cleanup } = await makeManager();
  try {
    await manager.handleCommand('potong awal 1 detik');
    const project = manager.project();
    assert.ok(project.settings.width > 0);
    assert.ok(project.assets.length > 0);
    assert.ok(project.tracks.length > 0);
    const clip = project.tracks[0]?.clips[0];
    assert.ok(clip);
    for (const key of ['id', 'name', 'assetId', 'start', 'duration', 'inPoint', 'speed', 'transform', 'color', 'effects', 'keyframes']) {
      assert.ok(key in clip!, `clip is missing ${key}`);
    }
    assert.ok(Array.isArray(project.subtitles.cues));
    assert.ok(Array.isArray(project.beats));
    assert.equal(typeof project.revision, 'number');

    const kotlin = await readFile(resolve(ANDROID_DIR, 'SkillModels.kt'), 'utf8');
    for (const field of ['schemaVersion', 'settings', 'assets', 'tracks', 'subtitles', 'beats', 'transform', 'keyframes', 'tracking']) {
      assert.ok(kotlin.includes(field), `SkillModels.kt does not declare ${field}`);
    }
    assert.match(kotlin, /val sourceOut: Double get\(\) = inPoint \+ duration \* speed/);
  } finally {
    await cleanup();
  }
});

test('the film API response has the keys the Kotlin film client reads', async () => {
  const { manager, cleanup } = await makeManager();
  try {
    const film = await manager.film.create({ idea: 'Seorang pahlawan melindungi kota dari monster.' });
    await manager.film.advance(film.id);
    const loaded = await manager.film.load(film.id);
    for (const key of ['id', 'stage', 'scenes', 'sceneStates', 'characters', 'story', 'history']) {
      assert.ok(key in loaded, `film document is missing ${key}`);
    }
    const client = await readFile(resolve(ANDROID_DIR, 'FilmClient.kt'), 'utf8');
    for (const route of ['/api/film', '/advance', '/run-to', '/generate-scenes', '/quality', '/revise-dialogue', '/camera']) {
      assert.ok(client.includes(route), `FilmClient.kt does not call ${route}`);
    }
    const viewModel = await readFile(resolve(ANDROID_DIR, 'FilmStudioViewModel.kt'), 'utf8');
    assert.match(viewModel, /StateFlow<FilmUiState>/);
    assert.match(viewModel, /viewModelScope\.launch/);
  } finally {
    await cleanup();
  }
});

test('the Android renderer and editor bridge declare real Media3 usage', async () => {
  const renderer = await readFile(resolve(ANDROID_DIR, 'Media3Renderer.kt'), 'utf8');
  assert.match(renderer, /androidx\.media3\.transformer\.Transformer/);
  assert.match(renderer, /Composition\.Builder/);
  assert.match(renderer, /EditedMediaItem/);
  assert.match(renderer, /setClippingConfiguration/);
  assert.match(renderer, /class Media3TransformerRenderer/);

  const editor = await readFile(resolve(ANDROID_DIR, 'EditorBridge.kt'), 'utf8');
  for (const member of ['currentProject', 'applyProject', 'preview', 'snapshotForLocalUndo', 'restoreLocalSnapshot']) {
    assert.ok(editor.includes(member), `EditorBridge is missing ${member}`);
  }

  const sync = await readFile(resolve(ANDROID_DIR, 'TimelineSynchronizer.kt'), 'utf8');
  assert.match(sync, /SyncResult\.Conflict/);
  assert.match(sync, /applyVerified/);

  const importer = await readFile(resolve(ANDROID_DIR, 'MediaImportService.kt'), 'utf8');
  assert.match(importer, /MediaMetadataRetriever/);
  assert.match(importer, /contentResolver/);

  const exporter = await readFile(resolve(ANDROID_DIR, 'ExportController.kt'), 'utf8');
  assert.match(exporter, /StateFlow<ExportState>/);
  assert.match(exporter, /PlanCapabilityReporter/);

  const gradle = await readFile(resolve('android/skills-client/build.gradle.kts'), 'utf8');
  assert.match(gradle, /media3-transformer:\$media3Version/);
  assert.match(gradle, /media3Version = "1\.5\.1"/);
});
