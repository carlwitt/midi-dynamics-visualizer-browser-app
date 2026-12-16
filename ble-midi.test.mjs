import test from 'node:test'
import assert from 'node:assert/strict'
import {
  BluetoothClock,
  decodeMidiPacket,
  MIDI_SERVICE,
  openBluetoothMidi,
} from './ble-midi.mjs'
import { Notes } from './notes.mjs'

function packet(...bytes) {
  // A notification can be a slice of a larger buffer.
  return new DataView(Uint8Array.of(0, ...bytes, 0).buffer, 1, bytes.length)
}
const decode = (...bytes) =>
  [...decodeMidiPacket(packet(...bytes))].map((event) => event.data)

test('a chord can share status and timestamp or include new timestamps', () => {
  assert.deepEqual(
    decode(0xbf, 0xff, 0x92, 60, 1, 64, 100, 0x80, 67, 127, 0x81, 0x90, 71, 55),
    [
      [0x92, 60, 1],
      [0x92, 64, 100],
      [0x92, 67, 127],
      [0x90, 71, 55],
    ]
  )
})

test('Bluetooth pedal and note releases use the same state as system MIDI', () => {
  const state = new Notes()
  for (const msg of decode(
    128,
    128,
    144,
    60,
    85,
    64,
    100,
    128,
    176,
    64,
    127,
    128,
    128,
    60,
    55,
    128,
    144,
    64,
    0
  )) {
    state.receive(msg)
  }
  assert.deepEqual(
    [...state.notes.values()].map((n) => n.held),
    [true, true]
  )
  for (const msg of decode(128, 128, 176, 64, 0)) state.receive(msg)
  assert.equal(state.notes.size, 0)
})

test('other MIDI traffic does not introduce notes', () => {
  assert.deepEqual(
    decode(
      128,
      128,
      0xc0,
      10,
      128,
      0xd0,
      42,
      128,
      144,
      60,
      90,
      128,
      0xf8,
      128,
      61,
      75,
      128,
      0xf2,
      1,
      2,
      128,
      62,
      70
    ),
    [
      [144, 60, 90],
      [144, 61, 75],
      [144, 62, 70],
    ]
  )
  assert.deepEqual(decode(128, 128, 0xf0, 11, 22, 33), [])
  assert.deepEqual(decode(128, 11, 22, 128, 0xf7, 128, 144, 60, 90), [
    [144, 60, 90],
  ])
})

test('truncated messages and running status across packet boundaries are ignored', () => {
  assert.deepEqual(decode(128, 128, 144, 60, 90, 64), [[144, 60, 90]])
  assert.deepEqual(decode(128, 128, 64, 100), [])
  assert.deepEqual(decode(0, 128, 144, 60, 127), [])
  assert.deepEqual(decode(128, 128, 144, 60, 128), [])
})

function keyboard() {
  const device = new EventTarget()
  const io = new EventTarget()
  const steps = []
  device.gatt = {
    connected: false,
    async connect() {
      this.connected = true
      return this
    },
    async getPrimaryService(uuid) {
      assert.equal(uuid, MIDI_SERVICE)
      return this
    },
    async getCharacteristic(uuid) {
      assert.equal(uuid, '7772e5db-3868-4112-a1a9-f2669d106bf3')
      return io
    },
    disconnect() {
      this.connected = false
      device.dispatchEvent(new Event('gattserverdisconnected'))
    },
  }
  io.properties = { read: true }
  io.readValue = async () => steps.push('read')
  io.startNotifications = async () => steps.push('subscribe')
  io.value = packet(128, 128, 144, 60, 88)
  const play = () => io.dispatchEvent(new Event('characteristicvaluechanged'))
  return { device, io, steps, play }
}

test('reconnect after link loss installs a single listener and manual close removes it', async () => {
  const { device, steps, play } = keyboard()
  const messages = []
  let losses = 0
  const connect = () =>
    openBluetoothMidi(
      device,
      (batch) => messages.push(...batch.map((event) => event.data)),
      () => losses++
    )
  await connect()
  assert.deepEqual(steps, ['read', 'subscribe'])
  play()
  device.gatt.disconnect()
  play()
  const close = await connect()
  play()
  close()
  play()
  assert.equal(losses, 1)
  assert.deepEqual(messages, [
    [144, 60, 88],
    [144, 60, 88],
  ])
})

test('failure to subscribe releases the device and event listener', async () => {
  const { device, io, play } = keyboard()
  io.properties.read = false
  io.startNotifications = async () => {
    throw new Error('subscription failed')
  }
  let calls = 0
  await assert.rejects(
    openBluetoothMidi(
      device,
      () => calls++,
      () => calls++
    ),
    /subscription failed/
  )
  play()
  assert.equal(device.gatt.connected, false)
  assert.equal(calls, 0)
})

test('Bluetooth timing survives shared timestamps, low-byte rollover, and clock wrap', () => {
  const clock = new BluetoothClock()
  const ticks = [
    ...decodeMidiPacket(
      packet(0xbf, 0xfe, 0x90, 60, 1, 64, 100, 0x83, 67, 127)
    ),
  ].map((e) => e.tick)
  assert.deepEqual(ticks, [8190, 8190, 3])
  assert.deepEqual(
    ticks.map((tick) => clock.unwrap(tick, 100)),
    [8190, 8190, 8195]
  )
  assert.equal(clock.unwrap(10, 125), 8202)
  assert.equal(clock.unwrap(10, 125 + 8192 * 2), 8202 + 8192 * 2)
})
