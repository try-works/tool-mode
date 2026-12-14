/**
 * R? extension update detection: compare the selected installed version with the
 * version the source of record offers, so the Extensions page can show Update.
 */
import assert from 'node:assert/strict'
import test from 'node:test'

import { compareExtensionVersions, extensionUpdateInfo } from '../src/extension-versions.ts'

test('update is offered only when the available version is newer', () => {
  assert.deepEqual(extensionUpdateInfo('1.0.3', '2.1.0'), { updateAvailable: true, availableVersion: '2.1.0' })
  assert.deepEqual(extensionUpdateInfo('2.1.0', '2.1.0'), { updateAvailable: false, availableVersion: null })
  assert.deepEqual(extensionUpdateInfo('2.1.0', '1.0.3'), { updateAvailable: false, availableVersion: null })
  assert.deepEqual(extensionUpdateInfo(undefined, '2.1.0'), { updateAvailable: false, availableVersion: null })
  assert.deepEqual(extensionUpdateInfo('1.0.3', undefined), { updateAvailable: false, availableVersion: null })
})

test('semver comparison handles numeric and prerelease parts', () => {
  assert.ok(compareExtensionVersions('2.1.0', '1.0.3') > 0)
  assert.equal(compareExtensionVersions('1.0.3', '1.0.3'), 0)
  assert.ok(compareExtensionVersions('1.0.3', '1.0.3-rc.1') > 0)
  assert.ok(compareExtensionVersions('1.0.3-rc.1', '1.0.3-rc.2') < 0)
})
