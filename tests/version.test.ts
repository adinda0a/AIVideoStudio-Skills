import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compareVersions, highestVersion, isSemver, parseVersion, satisfiesRange } from '../src/core/version.js';

test('parseVersion reads semantic versions', () => {
  assert.deepEqual(parseVersion('1.2.3'), { major: 1, minor: 2, patch: 3 });
  assert.deepEqual(parseVersion('2.0.0-beta.1'), { major: 2, minor: 0, patch: 0, prerelease: 'beta.1' });
  assert.equal(parseVersion('one.two.three'), null);
  assert.equal(isSemver('1.0.0'), true);
  assert.equal(isSemver('1.0'), false);
});

test('compareVersions orders releases correctly', () => {
  assert.equal(compareVersions('1.0.0', '1.0.1'), -1);
  assert.equal(compareVersions('2.0.0', '1.9.9'), 1);
  assert.equal(compareVersions('1.0.0', '1.0.0'), 0);
  assert.equal(compareVersions('1.0.0', '1.0.0-beta'), 1);
});

test('satisfiesRange supports caret, tilde, x and comparators', () => {
  assert.equal(satisfiesRange('1.4.2', '*'), true);
  assert.equal(satisfiesRange('1.4.2', '^1.2.0'), true);
  assert.equal(satisfiesRange('2.0.0', '^1.2.0'), false);
  assert.equal(satisfiesRange('1.2.9', '~1.2.0'), true);
  assert.equal(satisfiesRange('1.3.0', '~1.2.0'), false);
  assert.equal(satisfiesRange('1.9.0', '1.x'), true);
  assert.equal(satisfiesRange('2.9.0', '1.x'), false);
  assert.equal(satisfiesRange('1.2.5', '>=1.0.0 <2.0.0'), true);
  assert.equal(satisfiesRange('2.0.1', '>=1.0.0 <2.0.0'), false);
});

test('highestVersion picks the newest valid version', () => {
  assert.equal(highestVersion(['1.0.0', '1.10.0', '1.2.0']), '1.10.0');
  assert.equal(highestVersion(['bad', '1.0.0']), '1.0.0');
  assert.equal(highestVersion([]), undefined);
});
