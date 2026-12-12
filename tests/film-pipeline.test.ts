import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { AdapterManager } from '../src/bridge/manager.js';
import { AdapterRegistry } from '../src/bridge/registry.js';
import { HostBridgeAdapter, type HostHandler } from '../src/bridge/adapters/host.js';
import { FilmStudio, allScenesGenerated } from '../src/film/pipeline.js';
import type { FilmProject } from '../src/film/types.js';

const IDEA =
  'Seorang pahlawan muda melindungi kota dari monster raksasa dengan armor warisan ayahnya.';

function host(commands: Array<'text-to-video' | 'image-to-video' | 'export'> = ['text-to-video']): HostHandler {
  return {
    id: 'test-host',
    name: 'Test host renderer',
    capabilities: {
      commands,
      features: ['local-only'],
      outputs: ['video'],
    },
    async invoke(command) {
      return {
        status: 200,
        body: {
          uri: `file:///render/${command.kind}.mp4`,
          durationSeconds: command.durationSeconds ?? 4,
          model: 'test-host',
        },
      };
    },
  };
}

async function setup() {
  const dir = await mkdtemp(join(tmpdir(), 'aivs-film-'));
  const registry = new AdapterRegistry();
  registry.register(new HostBridgeAdapter(host()));
  const bridge = new AdapterManager({ registry, env: {}, retries: 0 });
  const studio = new FilmStudio({ bridge, rootDir: join(dir, 'films') });
  return { dir, studio, bridge, cleanup: async () => rm(dir, { recursive: true, force: true }) };
}

async function advance(studio: FilmStudio, id: string, count: number): Promise<FilmProject> {
  let film = await studio.load(id);
  for (let index = 0; index < count; index += 1) {
    film = await studio.advance(id);
  }
  return film;
}

test('the pipeline advances from idea to a generated storyboard', async () => {
  const harness = await setup();
  try {
    const created = await harness.studio.create({ idea: IDEA });
    assert.equal(created.stage, 'idea');
    assert.equal(created.scenes.length, 0);

    let film = await advance(harness.studio, created.id, 1);
    assert.equal(film.stage, 'story');
    assert.ok(film.story);
    assert.equal(film.characters.length, 3);
    assert.notEqual(film.title, 'Untitled film');

    film = await advance(harness.studio, created.id, 1);
    assert.equal(film.stage, 'script');
    assert.ok(film.script);

    film = await advance(harness.studio, created.id, 3);
    assert.equal(film.stage, 'cinematography');
    assert.ok(film.scenes.length >= 4);
    assert.ok(film.cinematography);
    assert.ok(film.scenes.every((scene) => scene.shots.length >= 3));

    film = await advance(harness.studio, created.id, 1);
    assert.equal(film.stage, 'scene-generation');
    assert.equal(allScenesGenerated(film), false);
  } finally {
    await harness.cleanup();
  }
});

test('scene generation needs a capable host, not a promise', async () => {
  const harness = await setup();
  try {
    const created = await harness.studio.create({ idea: IDEA });
    await advance(harness.studio, created.id, 6);
    const result = await harness.studio.generateAll(created.id);
    assert.equal(result.failed, 0);
    assert.equal(result.skipped, 0);
    assert.ok(result.generated > 0);
    assert.equal(allScenesGenerated(result.film), true);

    const emptyBridge = new AdapterManager({ registry: new AdapterRegistry(), env: {}, retries: 0 });
    const withoutProvider = new FilmStudio({ bridge: emptyBridge, rootDir: join(harness.dir, 'films-empty') });
    const other = await withoutProvider.create({ idea: IDEA });
    await advance(withoutProvider, other.id, 6);
    const blocked = await withoutProvider.generateAll(other.id);
    assert.equal(blocked.generated, 0);
    assert.ok(blocked.skipped > 0);
    assert.ok(blocked.limitations.length > 0);
    await assert.rejects(withoutProvider.advance(other.id), /Scene generation is not complete/);
  } finally {
    await harness.cleanup();
  }
});

test('pause, resume and stage blocking are enforced', async () => {
  const harness = await setup();
  try {
    const created = await harness.studio.create({ idea: IDEA });
    await harness.studio.pause(created.id);
    await assert.rejects(harness.studio.advance(created.id), /paused/i);
    await harness.studio.resume(created.id);
    const film = await harness.studio.advance(created.id);
    assert.equal(film.stage, 'story');
  } finally {
    await harness.cleanup();
  }
});

test('one dialogue line, camera or costume can change without a rebuild', async () => {
  const harness = await setup();
  try {
    const created = await harness.studio.create({ idea: IDEA });
    let film = await advance(harness.studio, created.id, 6);
    const scene = film.scenes[0]!;
    const shot = scene.shots.find((entry) => entry.dialogue.length > 0)!;
    const line = shot.dialogue[0]!;

    const revised = await harness.studio.reviseDialogue(created.id, {
      lineId: line.id,
      instruction: 'lebih lembut',
    });
    assert.equal(revised.line.id, line.id);
    assert.equal(revised.line.emotion, 'restrained');
    assert.equal(revised.film.audio, undefined);
    assert.equal(revised.film.scenes.length, film.scenes.length);
    const stored = revised.film.scenes
      .flatMap((entry) => entry.shots)
      .flatMap((entry) => entry.dialogue)
      .find((entry) => entry.id === line.id)!;
    assert.equal(stored.text, revised.line.text);

    await assert.rejects(
      harness.studio.changeCamera(created.id, { sceneId: scene.id, shotId: shot.id, reason: 'short' }),
      /reason of at least/i,
    );
    const camera = await harness.studio.changeCamera(created.id, {
      sceneId: scene.id,
      shotId: shot.id,
      movement: 'orbit',
      lensMm: 85,
      reason: 'orbit shows both faces during the argument',
    });
    assert.equal(camera.shot.camera.movement, 'orbit');
    assert.equal(camera.shot.camera.lensMm, 85);
    assert.match(camera.shot.visualPrompt, /85mm lens/);

    await assert.rejects(
      harness.studio.changeCostume(created.id, {
        characterId: 'char-protagonist',
        field: 'face',
        value: 'new face',
        reason: 'the story needs a different face',
      }),
      /locked trait/i,
    );
    film = await harness.studio.changeCostume(created.id, {
      characterId: 'char-protagonist',
      field: 'costume',
      value: 'battle-worn armor',
      reason: 'battle damage from the bridge fight',
      fromSceneId: film.scenes[1]!.id,
    });
    const protagonistState = film.characterStates.find((state) => state.characterId === 'char-protagonist')!;
    assert.equal(protagonistState.costume, 'battle-worn armor');
    const laterShot = film.scenes[2]!.shots.find((entry) => entry.characterIds.includes('char-protagonist'));
    if (laterShot) assert.match(laterShot.visualPrompt, /battle-worn armor/);
    const firstSceneShot = film.scenes[0]!.shots.find((entry) => entry.characterIds.includes('char-protagonist'));
    if (firstSceneShot) assert.doesNotMatch(firstSceneShot.visualPrompt, /battle-worn armor/);
  } finally {
    await harness.cleanup();
  }
});

test('duration changes rescale shots and invalidate audio', async () => {
  const harness = await setup();
  try {
    const created = await harness.studio.create({ idea: IDEA });
    await advance(harness.studio, created.id, 6);
    const before = await harness.studio.load(created.id);
    const total = before.scenes.reduce((sum, scene) => sum + scene.durationSeconds, 0);
    const result = await harness.studio.setDuration(created.id, 1);
    const after = result.film.scenes.reduce((sum, scene) => sum + scene.durationSeconds, 0);
    assert.ok(Math.abs(after - 60) < 3, `after ${after}`);
    assert.ok(result.scale > 0);
    assert.ok(after < total);
    assert.equal(result.film.audio, undefined);
    await assert.rejects(harness.studio.setDuration(created.id, 0), /between/);
  } finally {
    await harness.cleanup();
  }
});

test('regenerating one scene keeps the other scenes', async () => {
  const harness = await setup();
  try {
    const created = await harness.studio.create({ idea: IDEA });
    await advance(harness.studio, created.id, 6);
    await harness.studio.generateAll(created.id);
    const before = await harness.studio.load(created.id);
    const target = before.scenes[1]!;
    const other = before.scenes[0]!;
    const otherCount = before.sceneStates[other.id]?.generations.length ?? 0;

    const result = await harness.studio.regenerateScene(created.id, target.id);
    assert.ok(result.generated > 0);
    assert.equal(result.film.sceneStates[other.id]?.generations.length, otherCount);
    assert.ok((result.film.sceneStates[target.id]?.revision ?? 0) >= 2);
  } finally {
    await harness.cleanup();
  }
});

test('quality review and export plan complete the pipeline', async () => {
  const harness = await setup();
  try {
    const created = await harness.studio.create({ idea: IDEA });
    let film = await advance(harness.studio, created.id, 6);
    const generated = await harness.studio.generateAll(created.id);
    assert.equal(allScenesGenerated(generated.film), true);
    film = await harness.studio.advance(created.id); // voice and audio
    assert.equal(film.stage, 'voice-audio');
    assert.ok(film.audio);
    film = await harness.studio.advance(created.id); // video assembly
    assert.equal(film.stage, 'video-assembly');
    film = await harness.studio.advance(created.id); // final edit
    assert.equal(film.stage, 'final-edit');
    film = await harness.studio.advance(created.id); // quality check
    assert.equal(film.stage, 'quality-check');
    assert.ok(film.quality);
    assert.equal(film.quality.ok, true);

    const plan = await harness.studio.exportPlan(created.id);
    assert.equal(plan.format, 'mp4');
    assert.equal(plan.width, 1920);
    assert.ok(plan.shots > 0);
    assert.ok(plan.durationSeconds > 0);
    assert.equal(plan.audio, true);
    film = await harness.studio.load(created.id);
    assert.equal(film.stage, 'export');
    assert.ok(film.completedStages.includes('quality-check'));
  } finally {
    await harness.cleanup();
  }
});

test('projects survive a new studio instance', async () => {
  const harness = await setup();
  try {
    const created = await harness.studio.create({ idea: IDEA });
    await advance(harness.studio, created.id, 4);
    const before = await harness.studio.load(created.id);
    const second = new FilmStudio({ bridge: harness.bridge, rootDir: join(harness.dir, 'films') });
    const loaded = await second.load(created.id);
    assert.equal(loaded.revision, before.revision);
    assert.equal(loaded.scenes.length, before.scenes.length);
    assert.equal(loaded.stage, 'storyboard');
    const listed = await second.list();
    assert.ok(listed.some((project) => project.id === created.id));
  } finally {
    await harness.cleanup();
  }
});
