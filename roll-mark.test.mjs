import test from 'node:test'
import assert from 'node:assert/strict'
import { rollMark, connects, rollConnections } from './roll-mark.mjs'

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

test('each register follows its own previous attack across interleaved or simultaneous notes', () => {
  const notes = [
    [72, 0],
    [44, 0],
    [74, 80],
    [45, 130],
    [72, 160],
    [46, 240],
    [72, 240],
  ].map(([pitch, start]) => ({ pitch, start, channel: 0 }))
  const links = rollConnections(notes, 300)
  assert.equal(links.size, 5)
  for (const [to, from] of [
    [2, 0],
    [3, 1],
    [4, 2],
    [5, 3],
    [6, 4],
  ])
    assert.equal(links.get(notes[to]), notes[from])
})
test('a lone bass note stays unconnected and an upper chord breaks only the upper trace', () => {
  const notes = [
    [40, 0],
    [72, 10],
    [74, 100],
    [76, 100],
    [43, 120],
    [74, 190],
    [72, 260],
  ].map(([pitch, start]) => ({ pitch, start, channel: 0 }))
  const links = rollConnections(notes, 300)
  assert.equal(links.size, 2)
  assert.equal(links.get(notes[4]), notes[0])
  assert.equal(links.get(notes[6]), notes[5])
  const clipped = rollConnections(notes, 6050)
  assert.ok(!clipped.has(notes[4]))
})
