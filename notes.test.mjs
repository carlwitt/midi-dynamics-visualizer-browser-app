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
