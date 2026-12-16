import { Notes } from './notes.mjs'
import { $, renderNotes, status, checkSupport } from './view.js'
function render() {
  renderNotes(state, Boolean(input), demo)
}
let state = new Notes(),
  access,
  input,
  demo = false
const pointers = new Map()
function reset() {
  pointers.clear()
  state = new Notes()
  render()
}
$('clear').onclick = reset
function selectInput(id) {
  if (input) input.onmidimessage = null
  input = access?.inputs.get(id)
  reset()
  if (!input) {
    status(
      access
        ? 'No MIDI input found. Plug in your keyboard.'
        : 'No device connected'
    )
    return
  }
  $('devices').value = id
  const port = input
  port.onmidimessage = (event) => {
    if (!demo && input === port && state.receive(event.data)) render()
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
if (checkSupport()) showIssue('MIDI unavailable in this window')
$('connect').onclick = async () => {
  if (demo) toggleDemo()
  if (checkSupport()) return showIssue('MIDI unavailable in this window')
  try {
    access = await navigator.requestMIDIAccess()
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
  }
}
function toggleDemo() {
  demo = !demo
  $('demo').textContent = demo ? 'Exit demo' : 'Try demo'
  $('hint').textContent = demo
    ? 'Tap the piano to try a new chord. Play lower on a key for higher velocity.'
    : 'Bars show how hard you struck each key, from 1 to 127. Purple bars show notes held by the pedal.'
  reset()
  if (demo) {
    $('devices').hidden = true
    status('Demo · Sample chord')
    for (const [pitch, v] of [
      [60, 52],
      [64, 39],
      [67, 65],
      [71, 108],
    ])
      state.receive([144, pitch, v])
    render()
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
  state.receive([
    144,
    pitch,
    Math.max(
      1,
      Math.min(127, Math.round(((e.clientY - rect.top) / rect.height) * 127))
    ),
  ])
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
