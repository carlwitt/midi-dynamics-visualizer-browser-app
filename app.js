import { MIDI_SERVICE, openBluetoothMidi } from './ble-midi.mjs'
import { Notes } from './notes.mjs'
import { $, renderNotes, status, checkSupport } from './view.js'
let timing = false
function setMode(showTiming) {
  timing = showTiming
  $('velocityMode').setAttribute('aria-pressed', String(!timing))
  $('timingMode').setAttribute('aria-pressed', String(timing))
  $('velocityPlot').hidden = timing
  $('timingPlot').hidden = !timing
  $('spreadLabel').textContent = timing ? 'Chord window' : 'Velocity spread'
  updateDemoControls()
  render()
}
$('velocityMode').onclick = () => setMode(false)
$('timingMode').onclick = () => setMode(true)
function render() {
  renderNotes(state, Boolean(input || closeBluetooth), demo, timing)
}
let state = new Notes(),
  access,
  input,
  closeBluetooth,
  demo = false
const pointers = new Map()
function reset() {
  pointers.clear()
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
function selectInput(id) {
  if (input?.id !== id || access.inputs.get(id) !== input) releaseInput()
  input = access?.inputs.get(id)
  reset()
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
    if (!demo && input === port && state.receive(event.data, event.timeStamp))
      render()
  }
  status('Opening MIDI input…')
  port
    .open()
    .then(() => {
      if (input === port && !demo) status(port.name || 'MIDI connected', true)
    })
    .catch(() => {
      if (input === port && !demo)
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
  $('devices').hidden = demo || ports.length < 2
  if (demo) return
  if (!reopen && input && ports.includes(input)) $('devices').value = input.id
  else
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
  for (const id of ['connect', 'bluetooth', 'demo', 'devices']) {
    $(id).disabled = pending
  }
}
function stopBluetooth(message) {
  closeBluetooth?.()
  closeBluetooth = undefined
  $('bluetoothLabel').textContent = 'Bluetooth MIDI'
  if (!demo) {
    reset()
    status(message)
  }
}
$('bluetooth').onclick = async () => {
  if (closeBluetooth) return stopBluetooth('Bluetooth MIDI disconnected')
  checkSupport()
  if (!navigator.bluetooth?.requestDevice) {
    return showIssue(
      'Direct Bluetooth unavailable. Try Connect MIDI through your system.'
    )
  }
  busy(true)
  let device
  try {
    device = await navigator.bluetooth.requestDevice({
      filters: [{ services: [MIDI_SERVICE] }],
    })
    if (access) access.onstatechange = null
    access = undefined
    releaseInput()
    $('devices').hidden = true
    if (demo) toggleDemo()
    reset()
    const name = device.name || 'MIDI keyboard'
    status('Connecting to ' + name + '…')
    closeBluetooth = await openBluetoothMidi(
      device,
      (messages) => {
        if (demo) return
        let changed = false
        for (const { data, timeStamp } of messages) {
          if (state.receive(data, timeStamp)) changed = true
        }
        if (changed) render()
      },
      () =>
        stopBluetooth(
          'Keyboard disconnected. Choose Bluetooth MIDI to reconnect.'
        )
    )
    $('bluetoothLabel').textContent = 'Disconnect Bluetooth'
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
    if (!input && !demo)
      status(
        cancelled
          ? 'No Bluetooth MIDI device selected'
          : 'Bluetooth MIDI connection failed'
      )
  } finally {
    busy(false)
  }
}
if (checkSupport() && !navigator.bluetooth?.requestDevice)
  showIssue('MIDI unavailable in this window')
$('connect').onclick = async () => {
  if (checkSupport()) return showIssue('Web MIDI unavailable in this window')
  busy(true)
  try {
    const next = await navigator.requestMIDIAccess()
    if (closeBluetooth) stopBluetooth('Switching MIDI inputs…')
    if (access) access.onstatechange = null
    access = next
    if (demo) {
      // Restore the controls without reopening an old port.
      demo = false
      updateDemoControls()
    }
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
function updateDemoControls() {
  $('demo').textContent = demo ? 'Exit demo' : 'Try demo'
  $('hint').textContent = timing
    ? 'Each dot shows when a note started. A vertical line of dots means the notes landed together.'
    : demo
    ? 'Tap the piano to try a new chord. Play lower on a key for higher velocity.'
    : 'Bars show how hard you struck each key, from 1 to 127. Purple bars show notes held by the pedal.'
}
function toggleDemo() {
  demo = !demo
  updateDemoControls()
  reset()
  if (demo) {
    $('devices').hidden = true
    status('Demo · Sample chord')
    for (const [pitch, v, offset] of [
      [64, 39, 0],
      [60, 52, 6],
      [71, 108, 11],
      [67, 65, 23],
    ])
      state.receive([144, pitch, v], offset)
    render()
  } else if (closeBluetooth) {
    status('Bluetooth MIDI connected', true)
  } else if (access) {
    refresh(true)
  } else status('No device connected')
}
$('demo').onclick = toggleDemo
$('keyboard').onpointerdown = (e) => {
  if (!demo || !e.target.dataset.note) return
  if (!pointers.size) reset()
  status('Demo · On-screen keyboard')
  const rect = e.target.getBoundingClientRect()
  const pitch = Number(e.target.dataset.note)
  e.target.setPointerCapture(e.pointerId)
  pointers.set(e.pointerId, pitch)
  state.receive(
    [
      144,
      pitch,
      Math.max(
        1,
        Math.min(127, Math.round(((e.clientY - rect.top) / rect.height) * 127))
      ),
    ],
    e.timeStamp
  )
  render()
}
$('keyboard').onlostpointercapture = (e) => {
  const pitch = pointers.get(e.pointerId)
  if (pitch === undefined) return
  pointers.delete(e.pointerId)
  if (![...pointers.values()].includes(pitch)) state.receive([128, pitch, 0])
  render()
}
render()
