import test from 'node:test'
import assert from 'node:assert/strict'
import { Notes } from './notes.mjs'

test('chord velocities remain independent until note off or zero velocity', () => {
  const state = new Notes()
  state.receive([144, 60, 1])
  state.receive([144, 64, 127])
  assert.deepEqual(
    [...state.notes.values()].map((n) => n.value),
    [1, 127]
  )
  state.receive([128, 60, 50])
  assert.deepEqual([...state.notes.keys()], [64])
  state.receive([144, 64, 0])
  assert.equal(state.notes.size, 0)
})
test('sustain applies only to its channel and released notes', () => {
  const state = new Notes()
  state.receive([176, 64, 64])
  for (const channel of [0, 1]) {
    state.receive([144 + channel, 60, 90])
    state.receive([128 + channel, 60, 0])
  }
  assert.equal(state.notes.size, 1)
  assert.equal(state.notes.get(60).held, true)
  state.receive([144, 65, 70])
  state.receive([176, 64, 63])
  assert.deepEqual([...state.notes.keys()], [65])
})
test('restriking a sustained note replaces its velocity and survives pedal release', () => {
  const state = new Notes()
  for (const event of [
    [176, 64, 127],
    [144, 60, 90],
    [128, 60, 0],
    [144, 60, 40],
    [176, 64, 0],
  ])
    state.receive(event)
  assert.equal(state.notes.get(60).value, 40)
  assert.equal(state.notes.get(60).held, false)
})
test('all notes off respects sustain, all sound off clears immediately', () => {
  const state = new Notes()
  for (const event of [
    [176, 64, 127],
    [144, 60, 90],
    [176, 123, 0],
  ])
    state.receive(event)
  assert.equal(state.notes.get(60).held, true)
  state.receive([176, 120, 0])
  assert.equal(state.notes.size, 0)
})

test('onsets are measured from the first note and survive release and pedal changes', () => {
  const state = new Notes()
  state.receive([144, 64, 80], 1000)
  state.receive([144, 67, 75], 1000)
  state.receive([144, 60, 30], 1014.5)
  state.receive([176, 64, 127], 1020)
  state.receive([128, 67, 0], 1030)
  state.receive([144, 60, 0], 1040)
  state.receive([128, 64, 0], 1050)
  state.receive([176, 64, 0], 1100)
  assert.equal(state.notes.size, 0)
  assert.deepEqual(
    [...state.chord.values()].map((n) => n.offset),
    [0, 0, 14.5]
  )
})

test('the chord window is anchored to the first note, even with pedal down', () => {
  const state = new Notes()
  state.receive([176, 64, 127], 0)
  state.receive([144, 60, 80], 0)
  state.receive([144, 64, 80], 160)
  assert.equal(state.chord.size, 2)
  state.receive([144, 67, 80], 161)
  assert.deepEqual([...state.chord.keys()], [67])
  assert.equal(state.notes.size, 3)
})

test('a repeated key starts another attempt within the window', () => {
  const state = new Notes()
  state.receive([144, 60, 80], 0)
  state.receive([144, 64, 80], 20)
  state.receive([144, 60, 80], 100)
  state.receive([144, 67, 80], 104)
  assert.deepEqual(
    [...state.chord.values()].map((n) => [n.pitch, n.offset]),
    [
      [60, 0],
      [67, 4],
    ]
  )
})

test('piano roll keeps separate strokes and distinguishes sustain from physical hold', () => {
  const state = new Notes()
  state.receive([144, 60, 29], 0)
  state.receive([176, 64, 127], 50)
  state.receive([144, 60, 0], 100)
  state.receive([144, 60, 114], 300)
  state.receive([128, 60, 40], 440)
  state.receive([176, 64, 0], 750)
  assert.deepEqual(
    state.history.map((n) => [n.start, n.released, n.end, n.value]),
    [
      [0, 100, 300, 29],
      [300, 440, 750, 114],
    ]
  )
})

test('piano roll discards old releases while keeping long notes, including across channels', () => {
  const state = new Notes()
  state.receive([144, 60, 40], 0)
  state.receive([145, 60, 98], 200)
  state.receive([177, 120, 0], 300)
  state.pruneHistory(6299)
  assert.equal(state.history.length, 2)
  state.pruneHistory(6300)
  assert.deepEqual(
    state.history.map((n) => n.channel),
    [0]
  )
  state.receive([176, 123, 0], 7000)
  assert.equal(state.history[0].end, 7000)
  state.pruneHistory(13000)
  assert.equal(state.history.length, 0)
})

test('Bluetooth roll uses the browser clock while timing keeps device offsets', () => {
  const state = new Notes()
  state.receive([144, 60, 52], 8182, 50000)
  state.receive([144, 64, 78], 8200, 50021)
  assert.deepEqual(
    state.history.map((n) => n.start),
    [50000, 50021]
  )
  assert.equal(state.chord.get(64).offset, 18)
  state.receive([128, 60, 0], 8460, 50280)
  assert.equal(state.history[0].end, 50280)
})
