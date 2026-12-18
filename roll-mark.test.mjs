import test from 'node:test'
import assert from 'node:assert/strict'
import { rollMark, connects } from './roll-mark.mjs'

test('velocity does not affect the roll or create a false onset at the left edge', () => {
  assert.deepEqual(
    rollMark({ value: 1, start: 5 }, 10),
    rollMark({ value: 127, start: 5 }, 10)
  )
  assert.equal(rollMark({ start: 5 }, 6005).onset, true)
  assert.equal(rollMark({ start: 5 }, 6006).onset, false)
})
test('connect successive notes and repeats, leaving chords, rests and separate channels alone', () => {
  const notes = [0, 80, 170, 170, 250, 330, 940, 1020].map((start, i) => ({
    start,
    channel: i === 7 ? 1 : 0,
    pitch: i < 5 ? 60 : 62,
  }))
  assert.deepEqual(
    notes.map((_, i) => connects(notes, i)),
    [false, true, false, false, false, true, false, false]
  )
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
