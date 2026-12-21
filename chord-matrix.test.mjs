import test from 'node:test'
import assert from 'node:assert/strict'
import {
  chordBands,
  chordTiming,
  ChordMatrix,
  timingBand,
} from './chord-matrix.mjs'
import { Notes } from './notes.mjs'

test('early and late have symmetric inclusive cutoffs at 8 and 16 ms', () => {
  const values = [-40, -16, -15.9, -8, -7.9, -7, 0, 7, 7.9, 8, 15.9, 16, 40]
  assert.deepEqual(
    values.map(timingBand),
    [0, 0, 1, 1, 2, 2, 2, 2, 2, 3, 3, 4, 4]
  )
})

test('pitch order is independent of onset order and an outlier leaves the core in place', () => {
  const notes = [
    { pitch: 72, offset: 0 },
    { pitch: 48, offset: 12 },
    { pitch: 55, offset: 20 },
    { pitch: 67, offset: 28 },
    { pitch: 60, offset: 155 },
  ]
  assert.deepEqual(chordBands(notes), [1, 2, 4, 3, 0])
  assert.deepEqual(
    chordTiming(notes).map((n) => n.delta),
    [-8, 0, 135, 8, -20]
  )
  assert.equal(notes[0].pitch, 72)
})

test('live offsets and matrix columns share the unrounded median and band edges', () => {
  const timing = (...offsets) =>
    chordTiming(offsets.map((offset, pitch) => ({ pitch, offset })))
  assert.deepEqual(timing(), [])
  assert.equal(timing(0)[0].delta, 0)
  assert.deepEqual(
    timing(0, 17).map((n) => n.delta),
    [-8.5, 8.5]
  )
  const chord = timing(0, 8, 16, 24, 32)
  assert.deepEqual(
    chord.map((n) => n.delta),
    [-16, -8, 0, 8, 16]
  )
  assert.deepEqual(
    chord.map((n) => n.band),
    [0, 1, 2, 3, 4]
  )
  assert.deepEqual(
    timing(0, 160, 160).map((n) => n.delta),
    [-160, 0, 0]
  )
})

test('even chords use the midpoint of the two central onsets, including dyads', () => {
  const bands = (...offsets) =>
    chordBands(offsets.map((offset, pitch) => ({ pitch, offset })))
  assert.deepEqual(bands(0, 40, 42, 48), [0, 2, 2, 2])
  assert.deepEqual(bands(0, 14), [2, 2])
  assert.deepEqual(bands(0, 16), [1, 3])
  assert.deepEqual(bands(0, 32), [0, 4])
})

function practice() {
  const notes = new Notes()
  const matrix = new ChordMatrix()
  const strike = (pitch, time) => {
    notes.receive([144, pitch, 72], time)
    matrix.strike(notes.chord)
  }
  return { matrix, strike, notes }
}

test('repeated previews, pedal and releases never double-count a growing chord', () => {
  const { matrix, strike, notes } = practice()
  strike(60, 0)
  assert.equal(matrix.snapshot().takes, 0)
  strike(67, 10)
  assert.equal(matrix.snapshot().takes, 1)
  notes.receive([176, 64, 127], 16)
  notes.receive([128, 60, 0], 24)
  strike(64, 160)
  const expected = {
    sizes: [3],
    takes: 1,
    rows: [
      [0, 1, 0, 0, 0],
      [0, 0, 0, 0, 1],
      [0, 0, 1, 0, 0],
    ],
  }
  assert.deepEqual(matrix.snapshot(), expected)
  matrix.finish()
  matrix.finish()
  assert.deepEqual(matrix.snapshot(), expected)
})

test('transposed chords accumulate by rank, while different sizes and single notes stay separate', () => {
  const { matrix, strike } = practice()
  strike(48, 0)
  strike(52, 16)
  strike(55, 24)
  strike(72, 300)
  strike(76, 300)
  strike(79, 300)
  const triads = matrix.snapshot()
  assert.equal(triads.takes, 2)
  assert.deepEqual(triads.rows, [
    [1, 0, 1, 0, 0],
    [0, 0, 2, 0, 0],
    [0, 0, 1, 1, 0],
  ])
  strike(79, 333)
  assert.deepEqual(matrix.snapshot(), triads)
  strike(72, 620)
  strike(76, 621)
  assert.deepEqual(matrix.snapshot().sizes, [2, 3])
  assert.equal(matrix.snapshot().takes, 1)
  matrix.size = 3
  assert.deepEqual(matrix.snapshot().rows, triads.rows)
  matrix.finish()
  assert.deepEqual(matrix.snapshot().rows, triads.rows)
})

test('a chord started outside Chord timing is excluded, even when re-entering mid-window', () => {
  const { matrix, strike, notes } = practice()
  notes.receive([144, 60, 90], 0)
  strike(64, 16)
  assert.equal(matrix.snapshot().takes, 0)
  strike(60, 200)
  strike(64, 200)
  matrix.finish()
  strike(67, 210)
  assert.equal(matrix.snapshot().takes, 1)
  assert.deepEqual(matrix.snapshot().sizes, [2])
})
