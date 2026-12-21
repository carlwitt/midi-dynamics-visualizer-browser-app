import { Microscope } from './microscope.js?v=05fedd08034a'
import { MIDI_SERVICE, openBluetoothMidi } from './ble-midi.mjs?v=93354c56c545'
import { Notes, CHORD_WINDOW_MS } from './notes.mjs?v=539c902f28db'
import { ChordMatrix } from './chord-matrix.mjs?v=6c6d1c8ecaff'
import {
  $,
  name,
  renderNotes,
  renderMatrix,
  status,
  checkSupport,
} from './view.js?v=e8d9f794bed0'
const microscope = new Microscope(name)
const hints = {
  ornament:
    'Stems point toward the next pitch. A rightward stem marks a repeated key.',
  velocity:
    'Bar height shows velocity from 1 to 127. Stripes mark notes held by the pedal.',
  timing:
    'Dots show the latest chord. The matrix tracks each note position across chords of the same size.',
  roll: 'Dots mark note starts. A flat orange line joins repeated notes. Dashes show pedal sustain.',
}
let mode, matrixTimer
let matrix = new ChordMatrix()
$('matrixSize').onchange = (event) => {
  matrix.size = Number(event.target.value)
  renderMatrix(matrix)
}
function setMode(selected) {
  if (mode === 'ornament' && selected !== 'ornament') microscope.finish()
  if (mode === 'timing' && selected !== 'timing') {
    clearTimeout(matrixTimer)
    matrix.finish()
  }
  mode = selected
  for (const key of Object.keys(hints)) {
    $(key + 'Mode').setAttribute('aria-pressed', String(mode === key))
    $(key + 'Plot').hidden = mode !== key
  }
  $('countStat').hidden = mode === 'timing'
  $('spreadStat').hidden = mode !== 'velocity'
  $('matrixKey').hidden = mode !== 'timing'
  $('liveStats').hidden = mode === 'ornament'
  if (mode === 'ornament') microscope.draw()
  if (mode === 'timing') renderMatrix(matrix)
  $('hint').textContent = hints[mode]
  render()
}
for (const key of Object.keys(hints)) {
  $(key + 'Mode').onclick = () => setMode(key)
}
function render() {
  renderNotes(state, Boolean(input || closeBluetooth), mode)
}
let state = new Notes(),
  access,
  input,
  closeBluetooth
function receive(data, time, rollTime) {
  if (microscope.player.isEcho?.(data)) return false
  if (mode === 'ornament') microscope.receive(data, time)
  const changed = state.receive(data, time, rollTime)
  if (mode === 'timing' && data[0] >> 4 === 9 && data[2]) {
    matrix.strike(state.chord)
    // Keep the table stable as individual notes of a chord arrive.
    clearTimeout(matrixTimer)
    if (state.chord.size === 1) renderMatrix(matrix)
    else matrixTimer = setTimeout(() => renderMatrix(matrix), CHORD_WINDOW_MS)
  }
  return changed
}
function resetMatrix() {
  clearTimeout(matrixTimer)
  matrix = new ChordMatrix()
  if (mode === 'timing') renderMatrix(matrix)
}
$('resetMatrix').onclick = resetMatrix
function reset() {
  microscope.finish()
  resetMatrix()
  state = new Notes()
  render()
}
$('clear').onclick = reset
function releaseInput() {
  if (!input) return
  input.onmidimessage = null
  input.close().catch(() => {})
  input = undefined
}
function refreshOutputs() {
  const outputs = [...(access?.outputs?.values() ?? [])].filter(
    (p) => p.state !== 'disconnected'
  )
  microscope.setOutputs(outputs, input?.name)
}
function selectInput(id) {
  if (input?.id !== id || access.inputs.get(id) !== input) releaseInput()
  input = access?.inputs.get(id)
  reset()
  refreshOutputs()
  if (!input) {
    status(
      access
        ? 'No system MIDI input found. For a wireless keyboard, try Bluetooth MIDI.'
        : 'No device connected'
    )
    return
  }
  $('devices').value = id
  const port = input
  port.onmidimessage = (event) => {
    if (input === port && receive(event.data, event.timeStamp)) render()
  }
  status('Opening MIDI input…')
  port
    .open()
    .then(() => {
      if (input === port) status(port.name || 'MIDI connected', true)
    })
    .catch(() => {
      if (input === port)
        status('Cannot open this input. Check your keyboard and reconnect.')
    })
}
function refresh(reopen = false) {
  const ports = [...access.inputs.values()].filter(
    (p) => p.state === 'connected'
  )
  $('devices').replaceChildren(
    ...ports.map((p) => new Option(p.name || p.id, p.id))
  )
  $('devices').hidden = ports.length < 2
  if (!reopen && !input && !ports.length) refreshOutputs()
  else if (!reopen && input && ports.includes(input)) {
    $('devices').value = input.id
    refreshOutputs()
  } else
    selectInput(ports.find((port) => port.id === input?.id)?.id ?? ports[0]?.id)
}
$('devices').onchange = (e) => selectInput(e.target.value)
function showIssue(message) {
  status(message)
  $('diagnostics').open = true
}
$('copy').onclick = async () => {
  const url = 'https://carlwitt.github.io/midi-dynamics-visualizer-browser-app/'
  try {
    await navigator.clipboard.writeText(url)
    $('copy').textContent = 'Link copied'
  } catch {
    window.prompt('Copy the app link', url)
  }
}
function busy(pending) {
  for (const control of document.querySelectorAll(
    '.controls :is(button, select)'
  )) {
    control.disabled = pending
  }
}
function stopBluetooth(message) {
  microscope.setOutputs([])
  closeBluetooth?.()
  closeBluetooth = undefined
  $('bluetoothLabel').textContent = 'Bluetooth MIDI'
  reset()
  status(message)
}
$('bluetooth').onclick = async () => {
  if (closeBluetooth) return stopBluetooth('Bluetooth MIDI disconnected')
  checkSupport()
  if (!navigator.bluetooth?.requestDevice) {
    return showIssue(
      'Direct Bluetooth unavailable. Try Connect MIDI through your system.'
    )
  }
  let device
  try {
    busy(true)
    $('bluetoothLabel').textContent = 'Select keyboard…'
    device = await navigator.bluetooth.requestDevice({
      filters: [{ services: [MIDI_SERVICE] }],
    })
    $('bluetoothLabel').textContent = 'Connecting…'
    if (access) access.onstatechange = null
    access = undefined
    microscope.setOutputs([])
    releaseInput()
    $('devices').hidden = true
    reset()
    const name = device.name || 'MIDI keyboard'
    status('Connecting to ' + name + '…')
    closeBluetooth = await openBluetoothMidi(
      device,
      (messages, arrival) => {
        if (!messages.length) return
        // Put this Bluetooth packet on the browser timeline for scrolling.
        // Keep device timestamps for chord timing between packets.
        const offset = arrival - messages.at(-1).timeStamp
        let changed = false
        for (const { data, timeStamp } of messages) {
          if (receive(data, timeStamp, timeStamp + offset)) changed = true
        }
        if (changed) render()
      },
      () =>
        stopBluetooth(
          'Keyboard disconnected. Choose Bluetooth MIDI to reconnect.'
        )
    )
    if (closeBluetooth.output)
      microscope.setOutputs([closeBluetooth.output], closeBluetooth.output.name)
    $('diagnostics').open = false
    status(name + ' · Bluetooth MIDI', true)
    render()
  } catch (error) {
    if (device) reset()
    const cancelled = !device && error.name === 'NotFoundError'
    const denied = ['SecurityError', 'NotAllowedError'].includes(error.name)
    $('bluetoothAdvice').textContent = cancelled
      ? 'No keyboard selected. Enable Bluetooth MIDI on the instrument and disconnect it from other hosts before trying again.'
      : denied
      ? 'Allow Bluetooth access for your browser in system and site settings, then try again.'
      : 'Check that your keyboard supports Bluetooth LE MIDI. ' + error.message
    $('diagnostics').open = true
    if (!input)
      status(
        cancelled
          ? 'No Bluetooth MIDI device selected'
          : 'Bluetooth MIDI connection failed'
      )
  } finally {
    $('bluetoothLabel').textContent = closeBluetooth
      ? 'Disconnect Bluetooth'
      : 'Bluetooth MIDI'
    busy(false)
  }
}
if (checkSupport() && !navigator.bluetooth?.requestDevice)
  showIssue('MIDI unavailable in this window')
$('connect').onclick = async () => {
  if (checkSupport()) return showIssue('Web MIDI unavailable in this window')
  try {
    busy(true)
    const next = await navigator.requestMIDIAccess()
    if (closeBluetooth) stopBluetooth('Switching MIDI inputs…')
    if (access) access.onstatechange = null
    access = next
    $('diagnostics').open = false
    access.onstatechange = () => refresh()
    refresh(true)
  } catch (error) {
    const denied = ['NotAllowedError', 'SecurityError'].includes(error.name)
    $('advice').textContent = denied
      ? 'Open the site controls beside the address bar, allow MIDI devices for this site, then reload.'
      : 'Reconnect the keyboard and retry. Browser message: ' + error.message
    showIssue(
      (denied ? 'MIDI permission blocked' : 'MIDI connection failed') +
        ' (' +
        error.name +
        ')'
    )
  } finally {
    busy(false)
  }
}
const initialMode = location.hash.slice(1)
setMode(['ornament', 'timing'].includes(initialMode) ? initialMode : 'velocity')
