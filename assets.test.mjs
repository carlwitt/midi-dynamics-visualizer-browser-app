import test from 'node:test'
import assert from 'node:assert/strict'
import { versionedFiles } from './assets.mjs'

test('the page and its imports request the current script and style versions', () => {
  const files = versionedFiles()
  assert.ok(files.has('app.js') && files.has('ble-midi.mjs'))
  assert.ok(files.has('keyweight.svg'))
  for (const [name, { source, updated }] of files) {
    assert.ok(source === updated, 'Refresh cache keys in ' + name + ' with node assets.mjs --write')
  }
})
