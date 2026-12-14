/**
 * Packaging contract for the decision-model host fixes.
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

test('the config directory ships with the host package', () => {
  assert.ok(pkg.files.includes('config'), 'config/ must ship so the R23 pattern registry and review records travel with the host')
  const patterns = JSON.parse(readFileSync(join(ROOT, 'config', 'task-shape-patterns.json'), 'utf8')) as {
    status: string
    reviewedAt: string | null
  }
  assert.equal(patterns.status, 'proposed', 'the committed pattern file stays proposed until operator review')
  assert.equal(patterns.reviewedAt, null)
})

test('the package version is a publishable semver distinct from the prior release', () => {
  assert.match(pkg.version, /^\d+\.\d+\.\d+$/)
  assert.notEqual(pkg.version, '0.5.119', 'the M1 describe fix requires a host release after 0.5.119')
})
