/**
 * Packaging contract for the M1 release identity.
 * @module tests/packaging
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import assert from 'node:assert/strict'

const ROOT = join(import.meta.dirname, '..')
const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')) as {
  version: string
  files: string[]
}
const manifest = JSON.parse(readFileSync(join(ROOT, 'tool-mode.extension.json'), 'utf8')) as {
  version: string
  tools: { name: string, contractVersion: string }[]
}

test('the package version matches the manifest version (one release identity)', () => {
  assert.equal(pkg.version, manifest.version, 'package.json and tool-mode.extension.json must agree')
  assert.equal(pkg.version, '2.2.0', 'the typed-decisions checkpoint swap is a minor extension release')
})

test('the reviewed-thresholds config ships in the package', () => {
  assert.ok(pkg.files.includes('config'), 'config/ must be listed in files or the loader can never read a shipped threshold file')
  const thresholds = readFileSync(join(ROOT, 'config', 'decision-thresholds.json'), 'utf8')
  assert.match(thresholds, /"status"\s*:\s*"proposed"/, 'the committed file stays proposed until operator review')
})

test('every manifest tool carries a version and the local decision contracts are 2.1.0', () => {
  for (const tool of manifest.tools) {
    assert.equal(typeof tool.contractVersion, 'string', tool.name + ' must declare contractVersion')
  }
  for (const name of ['decision_choose_local', 'decision_test', 'decision_score']) {
    const tool = manifest.tools.find(candidate => candidate.name === name)
    assert.ok(tool, name + ' must be declared')
    assert.equal(tool.contractVersion, '2.1.0', name + ' is a local 2.1.0 contract')
  }
  const batch = manifest.tools.find(candidate => candidate.name === 'decision_batch')
  assert.ok(batch, 'decision_batch must be declared')
  assert.equal(batch.contractVersion, '1.1.0', 'the shadow-additive batch contract is 1.1.0')
})
