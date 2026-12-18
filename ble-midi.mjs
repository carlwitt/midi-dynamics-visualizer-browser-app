// Bluetooth LE MIDI 1.0 service and bidirectional MIDI I/O characteristic.
export const MIDI_SERVICE = '03b80e5a-ede8-4b33-a751-6ce34ec4c700'
const MIDI_IO = '7772e5db-3868-4112-a1a9-f2669d106bf3'

// Decode one notification. Running status never carries into the next packet.
// Preserve the keyboard's millisecond offsets even when several notes arrive together.
export function* decodeMidiPacket(value) {
  const bytes = new Uint8Array(value.buffer, value.byteOffset, value.byteLength)
  if (bytes.length < 3 || !(bytes[0] & 0x80)) return
  let high = (bytes[0] & 63) << 7
  let low = 0
  let running = 0
  let sysex = bytes[1] < 0x80 // continuation of a previous SysEx packet
  let i = 1
  while (i < bytes.length) {
    if (sysex && bytes[i] < 0x80) {
      i++
      continue
    }
    // A repeated channel message may omit both timestamp and status.
    if (bytes[i] & 0x80) {
      const next = bytes[i++] & 127
      if (next < low) high += 128
      low = next
    }
    if (i >= bytes.length) return
    if (bytes[i] & 0x80) {
      const status = bytes[i++]
      if (status >= 0xf0) {
        if (status === 0xf0) sysex = true
        if (status === 0xf7) sysex = false
        if (status === 0xf1 || status === 0xf3) i++
        if (status === 0xf2) i += 2
        continue
      }
      running = status
    }
    if (!running || sysex) return
    const type = running >> 4
    const size = type === 12 || type === 13 ? 1 : 2
    if (
      i + size > bytes.length ||
      bytes[i] >= 128 ||
      (size === 2 && bytes[i + 1] >= 128)
    )
      return
    if (type === 8 || type === 9 || type === 11) {
      yield {
        data: [running, bytes[i], bytes[i + 1]],
        tick: (high + low) % 8192,
      }
    }
    i += size
  }
}

// The device clock wraps every 8192 ms. Use the arrival gap to count
// whole wraps during pauses, without introducing packet jitter into a chord.
export class BluetoothClock {
  time
  arrival
  unwrap(tick, arrival) {
    if (this.time === undefined) this.time = tick
    const expected = this.time + (arrival - (this.arrival ?? arrival))
    this.time = tick + 8192 * Math.round((expected - tick) / 8192)
    this.arrival = arrival
    return this.time
  }
}

export async function openBluetoothMidi(device, receive, onDisconnect) {
  let characteristic
  const clock = new BluetoothClock()
  function notify(event) {
    const messages = []
    for (const { data, tick } of decodeMidiPacket(event.target.value)) {
      messages.push({ data, timeStamp: clock.unwrap(tick, event.timeStamp) })
    }
    receive(messages, event.timeStamp)
  }
  function detach() {
    characteristic?.removeEventListener('characteristicvaluechanged', notify)
    device.removeEventListener('gattserverdisconnected', lost)
  }
  function lost() {
    detach()
    onDisconnect()
  }
  function close() {
    detach()
    const disconnect = () => {
      if (device.gatt.connected) device.gatt.disconnect()
    }
    // On manual disconnect, finish sending releases before closing GATT.
    if (close.output) close.output.drain().then(disconnect)
    else disconnect()
  }
  try {
    const server = await device.gatt.connect()
    const service = await server.getPrimaryService(MIDI_SERVICE)
    characteristic = await service.getCharacteristic(MIDI_IO)
    // The BLE MIDI handshake is an empty read. Some keyboards only notify.
    if (characteristic.properties.read) await characteristic.readValue()
    characteristic.addEventListener('characteristicvaluechanged', notify)
    await characteristic.startNotifications()
    if (!server.connected)
      throw new Error('Keyboard disconnected during setup.')
    device.addEventListener('gattserverdisconnected', lost)
    close.output = bluetoothOutput(device, characteristic)
    return close
  } catch (error) {
    close()
    throw error
  }
}

// A BLE MIDI packet has a 13-bit millisecond timestamp followed by MIDI
// data. Serialize characteristic writes so simultaneous notes keep order.
export function bluetoothOutput(device, io) {
  const write = io.properties.writeWithoutResponse
    ? 'writeValueWithoutResponse'
    : io.properties.write
    ? 'writeValueWithResponse'
    : null
  if (!write || typeof io[write] !== 'function') return null
  let pending = Promise.resolve()
  let generation = 0
  return {
    id: 'ble-' + device.id,
    name: (device.name || 'Keyboard') + ' · Bluetooth MIDI',
    drain: () => pending,
    cancelStarts() {
      generation++
    },
    send(data, when = performance.now()) {
      const batch = generation
      const tick = Math.floor(when)
      const packet = Uint8Array.of(
        128 | ((tick >> 7) & 63),
        128 | (tick & 127),
        ...data
      )
      const result = pending.then(() => {
        if (batch !== generation && data[0] >> 4 === 9) return
        return io[write](packet)
      })
      pending = result.catch(() => {})
      return result
    },
  }
}
