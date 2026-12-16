// Bluetooth LE MIDI 1.0 service and bidirectional MIDI I/O characteristic.
export const MIDI_SERVICE = '03b80e5a-ede8-4b33-a751-6ce34ec4c700'
const MIDI_IO = '7772e5db-3868-4112-a1a9-f2669d106bf3'

// Decode one notification. Running status never carries into the next packet.
// Timestamps are framing bytes only here, since the chart shows live state.
export function* decodeMidiPacket(value) {
  const bytes = new Uint8Array(value.buffer, value.byteOffset, value.byteLength)
  if (bytes.length < 3 || !(bytes[0] & 0x80)) return
  let running = 0
  let sysex = bytes[1] < 0x80 // continuation of a previous SysEx packet
  let i = 1
  while (i < bytes.length) {
    if (sysex && bytes[i] < 0x80) {
      i++
      continue
    }
    // A repeated channel message may omit both timestamp and status.
    if (bytes[i] & 0x80) i++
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
      yield [running, bytes[i], bytes[i + 1]]
    }
    i += size
  }
}

export async function openBluetoothMidi(device, receive, onDisconnect) {
  let characteristic
  function notify(event) {
    receive(decodeMidiPacket(event.target.value))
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
    if (device.gatt.connected) device.gatt.disconnect()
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
    return close
  } catch (error) {
    close()
    throw error
  }
}
