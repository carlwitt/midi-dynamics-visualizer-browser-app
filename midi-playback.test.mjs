import test from 'node:test'
import assert from 'node:assert/strict'
import { midiEvents, MidiPlayer } from './midi-playback.mjs'
import { playbackNotes, nearestOnset } from './selection.mjs'
import { timeline } from './ornament.mjs'
import { bluetoothOutput, decodeMidiPacket } from './ble-midi.mjs'

const note = (onset, pitch = 60, channel = 2, duration = 65) => ({
  onset,
  pitch,
  channel,
  velocity: 72,
  duration,
})

test('selection snaps on the zoomed chart, includes chords and cuts overlapping holds', () => {
  const notes = [
    note(0),
    note(85, 62),
    note(180, 60, 2, 900),
    note(180, 40),
    note(265, 62),
    note(350),
  ]
  const { x } = timeline(notes, [], 900, 0, { zoom: { start: 85, end: 265 } })
  assert.equal(nearestOnset(notes, x, x(180) - 1), 180)
  const part = playbackNotes(notes, { start: 180, end: 265 })
  assert.deepEqual(
    part.map((n) => n.pitch),
    [60, 40, 62]
  )
  assert.equal(part[0].duration, 170)
  assert.equal(notes[2].duration, 900)
  assert.deepEqual(playbackNotes(notes, { start: 100, end: 160 }), [])
  assert.equal(playbackNotes(notes, null), notes)
})

test('MIDI messages keep channel, velocity, chord timing and release before retrigger', () => {
  const events = midiEvents([
    note(20, 60, 0, 320),
    note(20, 60, 15, 100),
    note(100, 60, 0, 70),
  ])
  assert.deepEqual(
    events.map((e) => [e.time, ...e.data]),
    [
      [20, 144, 60, 72],
      [20, 159, 60, 72],
      [100, 128, 60, 0],
      [100, 144, 60, 72],
      [120, 143, 60, 0],
      [170, 128, 60, 0],
    ]
  )
})

function fixture(t) {
  const savedRAF = globalThis.requestAnimationFrame,
    savedCancel = globalThis.cancelAnimationFrame
  globalThis.requestAnimationFrame = () => 1
  globalThis.cancelAnimationFrame = () => {}
  const messages = []
  let now = 5000
  t.mock.method(performance, 'now', () => now)
  const port = {
    send(data, time = now) {
      messages.push({ data, time })
    },
    clear() {
      for (let i = messages.length - 1; i >= 0; i--)
        if (messages[i].time > now) messages.splice(i, 1)
    },
  }
  const player = new MidiPlayer(
    port,
    () => {},
    () => {}
  )
  t.after(() => {
    player.stop()
    globalThis.requestAnimationFrame = savedRAF
    globalThis.cancelAnimationFrame = savedCancel
  })
  return {
    player,
    port,
    messages,
    advance(ms) {
      now += ms
      clearTimeout(player.timer)
      player.pump()
    },
  }
}
test('a late selection begins immediately even at 10%, and pause silences the held notes', (t) => {
  const { player, messages, advance } = fixture(t)
  const notes = [note(8200, 64), note(8270, 65)]
  player.setSpeed(0.1)
  player.toggle(notes)
  assert.deepEqual(messages, [{ data: [146, 64, 72], time: 5000 }])
  assert.ok(player.isEcho([146, 64, 72]))
  assert.ok(!player.isEcho([146, 64, 72]))
  advance(200)
  player.toggle(notes)
  assert.equal(player.state, 'paused')
  assert.deepEqual(messages.at(-1).data, [130, 64, 0])
  player.setSpeed(1)
  player.toggle(notes)
  assert.deepEqual(messages.at(-1).data, [146, 64, 72])
  advance(52)
  assert.equal(messages.at(-1).time, 5250)
  assert.deepEqual(messages.at(-1).data, [146, 65, 72])
  player.stop()
  assert.deepEqual(messages.at(-1).data, [130, 65, 0])
})
test('speed change replaces pending messages and stopping cancels later notes', (t) => {
  const { player, messages, advance } = fixture(t)
  player.setSpeed(1)
  player.toggle([note(0, 60, 2, 20), note(25, 62)])
  assert.equal(messages.length, 3)
  advance(10)
  player.setSpeed(0.5)
  assert.deepEqual(
    messages.map((m) => m.time),
    [5000, 5030, 5040]
  )
  player.stop()
  assert.deepEqual(
    messages.map((m) => m.data),
    [
      [146, 60, 72],
      [130, 60, 0],
    ]
  )
})
test('a failed MIDI output stops the transport', (t) => {
  const { port, player } = fixture(t)
  const states = []
  player.onState = (s) => states.push(s)
  port.send = () => {
    throw new Error('device gone')
  }
  player.toggle([note(0)])
  assert.equal(player.state, 'idle')
  assert.deepEqual(states, ['playing', 'idle', 'error'])
})
test('Bluetooth writes use BLE timestamps and serialize chords and releases', async () => {
  const packets = []
  const io = {
    properties: { writeWithoutResponse: true },
    async writeValueWithoutResponse(packet) {
      packets.push(...decodeMidiPacket(packet))
    },
  }
  const out = bluetoothOutput({ id: '1', name: 'Piano' }, io)
  await Promise.all([
    out.send([144, 60, 72], 8191),
    out.send([145, 62, 90], 8191),
    out.send([128, 60, 0], 8200),
  ])
  assert.deepEqual(packets, [
    { data: [144, 60, 72], tick: 8191 },
    { data: [145, 62, 90], tick: 8191 },
    { data: [128, 60, 0], tick: 8 },
  ])
  assert.equal(bluetoothOutput({}, { properties: { notify: true } }), null)
})

test('cancel queued Bluetooth attacks but flush note-offs in order', async () => {
  const writes = []
  const output = bluetoothOutput(
    { id: '1' },
    {
      properties: { write: true },
      async writeValueWithResponse(bytes) {
        writes.push(bytes[2])
      },
    }
  )
  output.send([144, 60, 80])
  output.cancelStarts()
  output.send([128, 60, 0])
  await output.drain()
  assert.deepEqual(writes, [128])
})
