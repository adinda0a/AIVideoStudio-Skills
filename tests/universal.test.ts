import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  UniversalSkillLoader,
  UniversalSkillRegistry,
  WorkspaceInstaller,
  AgentCompatibilityLayer,
  UniversalDependencyResolver,
  UniversalPermissionManager,
  UniversalVersionManager,
  validateUniversalManifest,
} from '../src/universal/index.js';

async function tempDir(prefix: string): Promise<string> {
  return mkdtemp(join(tmpdir(), prefix));
}

async function makeSkillPackage(root: string, id = 'test.skill', version = '1.0.0'): Promise<string> {
  const dir = join(root, id.replace(/\./g, '-'));
  await mkdir(dir, { recursive: true });
  await writeFile(
    join(dir, 'skill.json'),
    JSON.stringify(
      {
        id,
        name: 'Test Skill',
        version,
        description: 'A portable skill used for testing.',
        instructions: 'Do the test thing.',
        files: ['notes.txt'],
        permissions: ['project:read'],
        dependencies: { skills: [], capabilities: [], packages: [] },
        requiredCapabilities: [],
      },
      null,
      2,
    ),
    'utf8',
  );
  await writeFile(join(dir, 'notes.txt'), 'hello', 'utf8');
  return dir;
}

test('validates a universal manifest', async () => {
  const issues = validateUniversalManifest({
    id: 'docs.summarize',
    name: 'Summarize',
    version: '1.0.0',
    description: 'Summarizes documentation for an agent.',
    instructions: 'Summarize the text.',
  });
  assert.equal(issues.length, 0);
});

test('rejects an invalid universal manifest', async () => {
  const issues = validateUniversalManifest({ id: 'BAD', version: '1', description: 'short', instructions: '' });
  assert.ok(issues.length > 0);
});

test('loads a skill package from a directory', async () => {
  const root = await tempDir('uskill-');
  try {
    const pkg = await makeSkillPackage(root);
    const loader = new UniversalSkillLoader({ hostCapabilities: [] });
    const result = await loader.load(pkg);
    assert.ok(result.skill);
    assert.equal(result.skill?.manifest.id, 'test.skill');
    assert.equal(result.issues.length, 0);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('loads a repository of skills', async () => {
  const root = await tempDir('repo-');
  try {
    await makeSkillPackage(root, 'alpha.one');
    await makeSkillPackage(root, 'beta.two');
    const loader = new UniversalSkillLoader();
    const report = await loader.loadRepository(root);
    assert.equal(report.loaded.length, 2);
    assert.equal(report.rejected.length, 0);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('discovers skills by query', async () => {
  const root = await tempDir('reg-');
  try {
    const pkg = await makeSkillPackage(root, 'docs.summarize');
    const loader = new UniversalSkillLoader();
    const loaded = await loader.load(pkg);
    assert.ok(loaded.skill);
    const registry = new UniversalSkillRegistry();
    registry.register(loaded.skill!);
    const results = registry.search('docs');
    assert.ok(results.length >= 1);
    assert.equal(results[0]!.manifest.id, 'docs.summarize');
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('agent compatibility provides generic fallback', async () => {
  const root = await tempDir('agent-');
  try {
    const pkg = await makeSkillPackage(root, 'docs.summarize');
    const loader = new UniversalSkillLoader();
    const loaded = await loader.load(pkg);
    assert.ok(loaded.skill);
    const layer = new AgentCompatibilityLayer();
    const conversion = layer.fallback(loaded.skill!);
    assert.ok(conversion.files.length >= 1);
    assert.match(conversion.files[0]!.content, /docs.summarize/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('dependency resolver reports missing capabilities', async () => {
  const resolver = new UniversalDependencyResolver(
    [
      {
        id: 'x.skill',
        name: 'X',
        version: '1.0.0',
        description: 'A skill with a missing capability.',
        instructions: 'Do X.',
        dependencies: { capabilities: ['missing-cap'] },
      } as any,
    ],
    [],
  );
  assert.throws(() => resolver.assertResolvable('x.skill'), /missing/i);
});

test('permission manager enforces permissions', async () => {
  const manager = new UniversalPermissionManager(['project:read']);
  const check = manager.check(['project:read', 'media:write']);
  assert.equal(check.ok, false);
  assert.deepEqual(check.missing, ['media:write']);
});

test('version manager detects updates and previews changes', async () => {
  const root1 = await tempDir('ver1-');
  const root2 = await tempDir('ver2-');
  try {
    const v1 = await makeSkillPackage(root1, 'v.skill', '1.0.0');
    const v2dir = await makeSkillPackage(root2, 'v.skill', '1.1.0');
    const loader = new UniversalSkillLoader();
    const a = await loader.load(v1);
    const b = await loader.load(v2dir);
    assert.ok(a.skill && b.skill);
    const vm = new UniversalVersionManager();
    const check = vm.check('1.0.0', ['1.0.0', '1.1.0']);
    assert.equal(check.updateAvailable, true);
    const preview = vm.previewUpdate(a.skill!, b.skill!);
    assert.equal(preview.approvalRequired, true);
  } finally {
    await rm(root1, { recursive: true, force: true });
    await rm(root2, { recursive: true, force: true });
  }
});

test('installer previews without writing', async () => {
  const root = await tempDir('inst-');
  const workspace = await tempDir('ws-');
  try {
    const pkg = await makeSkillPackage(root, 'install.skill');
    const loader = new UniversalSkillLoader();
    const loaded = await loader.load(pkg);
    assert.ok(loaded.skill);
    const installer = new WorkspaceInstaller();
    const plan = await installer.preview(loaded.skill!, workspace);
    assert.equal(plan.previewOnly, true);
    assert.ok(plan.files.length >= 1);
    // No files written yet.
    const installed = await installer.listInstalled(workspace);
    assert.equal(installed.length, 0);
  } finally {
    await rm(root, { recursive: true, force: true });
    await rm(workspace, { recursive: true, force: true });
  }
});

test('installer requires approval', async () => {
  const root = await tempDir('inst2-');
  const workspace = await tempDir('ws2-');
  try {
    const pkg = await makeSkillPackage(root, 'install.skill');
    const loader = new UniversalSkillLoader();
    const loaded = await loader.load(pkg);
    assert.ok(loaded.skill);
    const installer = new WorkspaceInstaller();
    await assert.rejects(
      () => installer.install(loaded.skill!, workspace, { approved: false }),
      /APPROVAL_REQUIRED/,
    );
  } finally {
    await rm(root, { recursive: true, force: true });
    await rm(workspace, { recursive: true, force: true });
  }
});

test('installer installs and uninstalls with approval', async () => {
  const root = await tempDir('inst3-');
  const workspace = await tempDir('ws3-');
  try {
    const pkg = await makeSkillPackage(root, 'install.skill');
    const loader = new UniversalSkillLoader();
    const loaded = await loader.load(pkg);
    assert.ok(loaded.skill);
    const installer = new WorkspaceInstaller();
    const result = await installer.install(loaded.skill!, workspace, { approved: true });
    assert.equal(result.rolledBack, false);
    const installed = await installer.listInstalled(workspace);
    assert.equal(installed.length, 1);
    const removed = await installer.uninstall('install.skill', workspace, { approved: true });
    assert.equal(removed.removed, true);
  } finally {
    await rm(root, { recursive: true, force: true });
    await rm(workspace, { recursive: true, force: true });
  }
});

test('installer detects conflicts', async () => {
  const root = await tempDir('inst4-');
  const workspace = await tempDir('ws4-');
  try {
    const pkg = await makeSkillPackage(root, 'conflict.skill');
    const loader = new UniversalSkillLoader();
    const loaded = await loader.load(pkg);
    assert.ok(loaded.skill);
    const installer = new WorkspaceInstaller();
    await installer.install(loaded.skill!, workspace, { approved: true });
    // Second install without overwrite should conflict.
    const plan = await installer.preview(loaded.skill!, workspace, { overwrite: false });
    assert.ok(plan.conflicts.length > 0);
  } finally {
    await rm(root, { recursive: true, force: true });
    await rm(workspace, { recursive: true, force: true });
  }
});

test('security rejects path traversal', async () => {
  const { resolveInsideWorkspace } = await import('../src/universal/security.js');
  assert.throws(() => resolveInsideWorkspace('/tmp/workspace', '../secret.txt'));
});
