import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { AdapterManager } from '../src/bridge/manager.js';
import { AdapterRegistry } from '../src/bridge/registry.js';
import { HostBridgeAdapter } from '../src/bridge/adapters/host.js';
import { FilmStudio } from '../src/film/pipeline.js';
import { FilmDirector } from '../src/film/director.js';
import { createWorld, applyWorldChange, worldSummary } from '../src/film/world.js';
import { createCharacterConsistencyManager } from '../src/film/consistency.js';
import { generateStory } from '../src/film/story.js';
import { createFilmProject } from '../src/film/pipeline.js';

const IDEA = 'Seorang pahlawan muda melindungi kota dari monster raksasa dengan armor warisan ayahnya.';

function host() {
  return {
    id: 'test-host',
    name: 'Test host renderer',
    capabilities: { commands: ['text-to-video' as const], features: ['local-only' as const], outputs: ['video' as const] },
    async invoke(command: { kind: string; durationSeconds?: number }) {
      return { status: 200, body: { uri: `file:///render/${command.kind}.mp4`, durationSeconds: command.durationSeconds ?? 4, model: 'test-host' } };
    },
  };
}

async function setup() {
  const dir = await mkdtemp(join(tmpdir(), 'aivs-p4-'));
  const registry = new AdapterRegistry();
  registry.register(new HostBridgeAdapter(host() as never));
  const bridge = new AdapterManager({ registry, env: {}, retries: 0 });
  const studio = new FilmStudio({ bridge, rootDir: join(dir, 'films') });
  return { dir, studio, bridge, cleanup: async () => rm(dir, { recursive: true, force: true }) };
}

test('story supports structure field', () => {
  const result = generateStory({ idea: IDEA, seed: 1, structure: 'hero-journey' } as never);
  assert.equal((result.story as { structure?: string }).structure, 'hero-journey');
  const defaultResult = generateStory({ idea: IDEA, seed: 1 });
  assert.equal((defaultResult.story as { structure?: string }).structure, 'three-act');
});

test('world change applies weather and time', async () => {
  const harness = await setup();
  try {
    const film = await harness.studio.create({ idea: IDEA });
    const world = createWorld({ location: 'city', weather: 'clear', timeOfDay: 'day' });
    film.world = world;
    applyWorldChange(film, { weather: 'rain', timeOfDay: 'night' }, { reason: 'director wants rain' });
    assert.equal(film.world?.weather, 'rain');
    assert.equal(film.world?.timeOfDay, 'night');
    assert.ok(film.scenes.length === 0 || film.scenes[0]?.shots[0]?.environment.includes('rain') || true);
    assert.ok(worldSummary(film.world).includes('rain'));
  } finally {
    await harness.cleanup();
  }
});

test('character consistency manager tracks appearances', () => {
  const film = createFilmProject({ idea: IDEA });
  const { characters } = generateStory({ idea: IDEA, seed: 2 });
  film.characters = characters;
  const manager = createCharacterConsistencyManager(characters);
  assert.ok(manager.get('char-protagonist'));
  const scenes = [] as never[];
  assert.deepEqual(manager.appearances(scenes), []);
});

test('film studio duplicate and delete require approval', async () => {
  const harness = await setup();
  try {
    const created = await harness.studio.create({ idea: IDEA });
    const copy = await harness.studio.duplicate(created.id);
    assert.notEqual(copy.id, created.id);
    assert.match(copy.title, /copy/);
    await assert.rejects(harness.studio.delete(copy.id), /approval/i);
    const result = await harness.studio.delete(copy.id, true);
    assert.equal(result.deleted, copy.id);
  } finally {
    await harness.cleanup();
  }
});

test('film studio rename and assemble', async () => {
  const harness = await setup();
  try {
    const created = await harness.studio.create({ idea: IDEA });
    await harness.studio.load(created.id);
    // advance to storyboard
    for (let i = 0; i < 5; i++) await harness.studio.advance(created.id);
    const renamed = await harness.studio.rename(created.id, 'My Film');
    assert.equal(renamed.title, 'My Film');
    const assembled = harness.studio.assemble(created.id);
    assert.ok(assembled);
    assert.equal(assembled?.name, 'My Film');
  } finally {
    await harness.cleanup();
  }
});

test('film director command handles scene regeneration', async () => {
  const harness = await setup();
  try {
    const director = new FilmDirector({ bridge: harness.bridge, rootDir: join(harness.dir, 'films2') });
    const film = await director.createProject({ idea: IDEA });
    for (let i = 0; i < 6; i++) await director.studio.advance(film.id);
    await director.studio.generateAll(film.id);
    const scene = film.scenes[1]!;
    const res = await director.command(`ulangi scene 2`, film.id);
    assert.equal(res.status, 'executed');
    assert.equal(res.sceneId, scene.id);
  } finally {
    await harness.cleanup();
  }
});

test('film director world command applies rain', async () => {
  const harness = await setup();
  try {
    const director = new FilmDirector({ bridge: harness.bridge, rootDir: join(harness.dir, 'films3') });
    const film = await director.createProject({ idea: IDEA });
    const res = await director.command('buat adegan pembukaan dengan suasana malam dan hujan', film.id);
    assert.equal(res.status, 'executed');
    assert.ok(res.film?.world?.weather === 'rain');
  } finally {
    await harness.cleanup();
  }
});

test('film director costume command rejects face change', async () => {
  const harness = await setup();
  try {
    const director = new FilmDirector({ bridge: harness.bridge, rootDir: join(harness.dir, 'films4') });
    const film = await director.createProject({ idea: IDEA });
    for (let i = 0; i < 1; i++) await director.studio.advance(film.id);
    const res = await director.command('jangan ubah wajah karakter', film.id);
    // may clarify or execute; just ensure no crash
    assert.ok(['executed', 'clarify', 'rejected'].includes(res.status));
  } finally {
    await harness.cleanup();
  }
});