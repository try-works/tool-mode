/**
 * Extension update path: a selected installed version older than the source of
 * record must surface availableVersion/updateAvailable; equal/newer must not.
 */
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'

import { createExtensionsService } from '../src/extensions-service.ts'

const SOURCE_DIR = join(process.cwd(), 'packages')
const LAYA = '@try-works/extension-laya'
/** Read the source package version so a release bump does not stale this test. */
const LAYA_SOURCE_VERSION = (JSON.parse(
  readFileSync(join(SOURCE_DIR, 'extension-laya', 'package.json'), 'utf8'),
) as { version: string }).version

function tempStore(version: string): { store: string; done: () => void } {
  const store = mkdtempSync(join(tmpdir(), 'extension-update-'))
  const oldDir = join(store, 'old-install')
  mkdirSync(oldDir)
  writeFileSync(join(oldDir, 'package.json'), JSON.stringify({ name: LAYA, version }))
  writeFileSync(join(store, 'extensions.lock.json'), JSON.stringify({
    lockVersion: 1,
    extensions: [{
      extensionId: LAYA,
      version,
      installPath: oldDir,
      archiveDigest: 'a'.repeat(64),
      contentDigest: 'a'.repeat(64),
      source: { kind: 'local-directory', requested: join(SOURCE_DIR, 'extension-laya') },
    }],
  }))
  return { store, done: () => rmSync(store, { recursive: true, force: true }) }
}

test('offers an update when the source version is newer than the installed selection', async () => {
  const space = tempStore('1.0.3')
  try {
    const service = createExtensionsService({ storeDir: space.store, sourceDir: SOURCE_DIR, profile: 'default' })
    const row = (await service.describeFast()).extensions.find(candidate => candidate.id === LAYA)
    assert.equal(row?.version, '1.0.3')
    assert.equal(row?.availableVersion, LAYA_SOURCE_VERSION)
    assert.equal(row?.updateAvailable, true)
  } finally {
    space.done()
  }
})

test('does not offer an update when the installed selection equals the source version', async () => {
  const space = tempStore(LAYA_SOURCE_VERSION)
  try {
    const service = createExtensionsService({ storeDir: space.store, sourceDir: SOURCE_DIR, profile: 'default' })
    const row = (await service.describeFast()).extensions.find(candidate => candidate.id === LAYA)
    assert.equal(row?.version, LAYA_SOURCE_VERSION)
    assert.equal(row?.availableVersion, null)
    assert.equal(row?.updateAvailable, false)
  } finally {
    space.done()
  }
})
