import test from 'node:test'
import assert from 'node:assert/strict'
import { rollMark } from './roll-mark.mjs'

test('the roll uses constant thickness for the same velocity throughout a note', () => {
  const note = { value: 42, start: 0 }
  assert.equal(rollMark(note, 100).thickness, rollMark(note, 8000).thickness)
  const size = (value) => rollMark({ ...note, value }, 500).thickness
  assert.equal(size(1), size(10))
  assert.equal(size(127), size(100))
  for (let i = 11; i <= 100; i++) assert.ok(size(i) > size(i - 1))
})
test('only the measured key and pedal durations appear in the visible window', () => {
  const note = { value: 52, start: 1000, released: 1200, end: 1600 }
  assert.equal(rollMark(note, 1100).duration, 100)
  assert.equal(rollMark(note, 2000).duration, 600)
  assert.equal(rollMark(note, 2000).keyFraction, 1 / 3)
  assert.equal(rollMark(note, 7300).keyFraction, 0)
  assert.equal(rollMark(note, 7300).duration, 300)
  assert.equal(rollMark(note, 8000).duration, 0)
})
