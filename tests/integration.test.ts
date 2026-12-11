import { test } from 'node:test';
import assert from 'node:assert/strict';
import { access, readFile } from 'node:fs/promises';
import { makeManager, videoClip } from './helpers.js';
import { writeExternalSkill } from './helpers-provider.js';
import { SkillRegistry } from '../src/core/registry.js';
import { SkillLoader } from '../src/core/loader.js';
import { SkillDependencyManager } from '../src/core/dependency.js';
import { validateSkillDefinition } from '../src/core/validator.js';
import type { Skill } from '../src/core/types.js';

test('an end-to-end edit session works and survives save + reload', async () => {
  const first = await makeManager();
  try {
    const steps = [
      'bikin video ini lebih cinematic',
      'potong bagian awal 1 detik',
      'naikin brightness sedikit',
      'bikin transisinya lebih halus',
      'simpan project ini',
    ];
    for (const step of steps) {
      const outcome = await first.manager.handleCommand(step);
      assert.equal(outcome.status, 'executed', `${step}: ${outcome.message}`);
    }
    const saved = first.manager.project();
    assert.ok(saved.revision >= 5, `revision was ${saved.revision}`);
    const path = String(first.manager.journal.recent(1)[0]?.data?.path ?? '');
    assert.ok(path.length > 0);
    await access(path);

    const second = await makeManager();
    try {
      const loaded = await second.manager.executeSkill('system.load_project', { path }, { approved: true });
      assert.equal(loaded.status, 'success', loaded.error?.message);
      assert.equal(second.manager.project().revision, saved.revision);
      assert.equal(videoClip(second.manager.project()).speed, 1);
      assert.equal(second.manager.project().settings.fps, 24);
      assert.ok(second.manager.project().subtitles.cues.length === 0);
    } finally {
      await second.cleanup();
    }
  } finally {
    await first.cleanup();
  }
});

test('the loader imports an external skill module', async () => {
  const harness = await makeManager();
  try {
    const path = await writeExternalSkill(harness.dir);
    const registry = new SkillRegistry();
    const loader = new SkillLoader(registry);
    const report = await loader.loadModule(path);
    assert.equal(report.loaded.length, 1);
    assert.equal(report.rejected.length, 0);
    assert.equal(registry.has('custom.hello'), true);

    const dependencies = new SkillDependencyManager(registry.all().map((skill) => skill.manifest));
    assert.deepEqual(dependencies.resolve().missingSkills, []);
    const broken = await loader.loadModule(`${harness.dir}/missing.mjs`);
    assert.equal(broken.rejected.length, 1);
  } finally {
    await harness.cleanup();
  }
});

test('the registry keeps several versions and refuses duplicates', () => {
  const registry = new SkillRegistry();
  const base: Omit<Skill, 'manifest'> = { execute: async () => ({ summary: 'v' }) };
  const manifest = (version: string) => ({
    id: 'demo.versioned',
    name: 'Versioned demo',
    version,
    description: 'A demo skill used to test version handling.',
    category: 'system' as const,
    parameters: {},
    input: { requires: ['project' as const], description: 'project' },
    output: { describes: 'nothing', fields: [] },
    dependencies: {},
    permissions: ['project:read' as const],
    examples: [{ utterance: 'demo', params: {} }],
    instructions: 'Test only.',
  });
  registry.register({ ...base, manifest: manifest('1.0.0') });
  registry.register({ ...base, manifest: manifest('1.4.0') });
  registry.register({ ...base, manifest: manifest('2.0.0') });
  assert.deepEqual(registry.versions('demo.versioned'), ['1.0.0', '1.4.0', '2.0.0']);
  assert.equal(registry.get('demo.versioned')?.manifest.version, '2.0.0');
  assert.equal(registry.get('demo.versioned', '^1.0.0')?.manifest.version, '1.4.0');
  assert.equal(registry.get('demo.versioned', '~1.0.0')?.manifest.version, '1.0.0');
  assert.throws(() => registry.register({ ...base, manifest: manifest('1.0.0') }));
});

test('invalid skill definitions are rejected with reasons', () => {
  const broken = {
    manifest: {
      id: 'Bad Id',
      name: '',
      version: '1.0',
      description: 'short',
      category: 'video',
      parameters: {},
      input: { requires: ['project'], description: '' },
      output: { describes: '', fields: [] },
      dependencies: {},
      permissions: [],
      examples: [],
      instructions: '',
    },
    execute: async () => ({ summary: 'x' }),
  } as unknown as Skill;
  const issues = validateSkillDefinition(broken);
  assert.ok(issues.length >= 6);
  const registry = new SkillRegistry();
  assert.throws(() => registry.register(broken), /invalid/i);
});

test('dependency resolution detects cycles and missing capabilities', () => {
  const makeManifest = (id: string, skills: string[] = [], capabilities: string[] = []) => ({
    id,
    name: id,
    version: '1.0.0',
    description: 'Dependency test skill with a long enough description.',
    category: 'system' as const,
    parameters: {},
    input: { requires: ['project' as const], description: 'project' },
    output: { describes: 'x', fields: [] },
    dependencies: { skills, capabilities },
    permissions: ['project:read' as const],
    examples: [{ utterance: 'x', params: {} }],
    instructions: 'Test only.',
  });
  const manager = new SkillDependencyManager(
    [makeManifest('a', ['b']), makeManifest('b', ['a']), makeManifest('c', [], ['imaginary-host'])],
    [],
  );
  const resolution = manager.resolve();
  assert.ok(resolution.cycles.length >= 1);
  assert.deepEqual(resolution.missingCapabilities, ['imaginary-host']);
  assert.throws(() => manager.assertResolvable('c'), /capabilities/i);
});

test('the project JSON keeps every field after a page reload cycle', async () => {
  const harness = await makeManager();
  try {
    await harness.manager.handleCommand('kasih efek vhs');
    const saved = await harness.manager.executeSkill('system.save_project', { name: 'roundtrip' });
    const raw = JSON.parse(await readFile(String(saved.data?.path), 'utf8')) as {
      tracks: Array<{ clips: Array<{ effects: Array<{ type: string }> }> }>;
      revision: number;
    };
    assert.equal(raw.tracks[0]!.clips[0]!.effects[0]!.type, 'vhs');
    assert.ok(raw.revision >= 2);
  } finally {
    await harness.cleanup();
  }
});
