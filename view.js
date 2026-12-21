import { velocityColor } from './palette.mjs?v=6f50af3a002b'
import { PianoRoll } from './roll.js?v=5c53a67be8c5'
import {
  chordTiming,
  timingBand,
  EARLY_LATE_MS,
  VERY_EARLY_LATE_MS,
} from './chord-matrix.mjs?v=8711014fcaa8'
export const $ = (id) => document.getElementById(id)
export const name = (pitch) =>
  'C C♯ D D♯ E F F♯ G G♯ A A♯ B'.split(' ')[pitch % 12] +
  (Math.floor(pitch / 12) - 1)
for (const n of [0, 32, 64, 96, 127]) {
  $('grid').insertAdjacentHTML(
    'beforeend',
    '<div style="bottom:' + (n / 127) * 100 + '%"><span>' + n + '</span></div>'
  )
}

const bandLabels = ['Very early', 'Early', 'On time', 'Late', 'Very late']
const outer = '≥' + VERY_EARLY_LATE_MS + ' ms'
const inner = EARLY_LATE_MS + '–' + (VERY_EARLY_LATE_MS - 1) + ' ms'
const bandRanges = [
  outer,
  inner,
  '±' + (EARLY_LATE_MS - 1) + ' ms',
  inner,
  outer,
]

// Counts run from early to late. Both views put positive offsets at the top.
const bandsTopDown = bandLabels.map((_, band) => band).reverse()
$('timingBands').innerHTML = bandsTopDown
  .map((band) => `<div data-band="${band}"></div>`)
  .join('')

function signedMs(value) {
  let rounded = Number(value.toFixed(2))
  // Don't round a strike just inside a band into the next category.
  if (timingBand(rounded) !== timingBand(value))
    rounded = Math.trunc(value * 100) / 100
  return (rounded > 0 ? '+' : '') + rounded
}

function renderTiming(chord) {
  const notes = chordTiming([...chord.values()])
  const spread = Math.max(0, ...notes.map((n) => n.offset))
  const peak = Math.max(0, ...notes.map((n) => Math.abs(n.delta)))
  // Expand both sides together. Zero stays centered and the band edges
  // always represent the original 8 and 16 ms thresholds.
  let limit = 3 * EARLY_LATE_MS
  while (peak > limit) limit *= 2
  const position = (delta) => 50 - (50 * delta) / limit
  $('timingEmpty').hidden = !!notes.length
  $('duration').textContent =
    notes.length > 1 ? Number(spread.toFixed(1)) + ' ms' : '— ms'
  $('timingBands').style.gridTemplateRows = [
    limit - VERY_EARLY_LATE_MS,
    VERY_EARLY_LATE_MS - EARLY_LATE_MS,
    2 * EARLY_LATE_MS,
    VERY_EARLY_LATE_MS - EARLY_LATE_MS,
    limit - VERY_EARLY_LATE_MS,
  ]
    .map((height) => height + 'fr')
    .join(' ')
  $('ticks').innerHTML = [2, 1, 0, -1, -2]
    .map((i) => {
      const ms = (limit * i) / 3
      return `<small style="top:${position(ms)}%">${signedMs(ms)}</small>`
    })
    .join('')
  $('lanes').innerHTML = notes
    .map(({ pitch, delta, channel, band }) => {
      const note = name(pitch)
      const category = bandLabels[band]
      const title = `${category} · Channel ${channel + 1}`
      const label = `${note}, ${category}, ${signedMs(delta)} milliseconds`
      const y = position(delta)
      return `<div class="lane" data-band="${band}" title="${title}">
        <b>${note}</b>
        <div class="track" role="img" aria-label="${label}" style="--onset:${y}%"></div>
      </div>`
    })
    .join('')
}

export function renderMatrix(matrix) {
  const { takes, sizes, rows } = matrix.snapshot()
  const select = $('matrixSize')
  if (select.dataset.sizes !== sizes.join(',')) {
    select.replaceChildren(...sizes.map((n) => new Option(n + ' notes', n)))
    select.dataset.sizes = sizes.join(',')
  }
  select.value = matrix.size
  select.hidden = sizes.length < 2
  $('matrixTakes').textContent = takes + (takes === 1 ? ' take' : ' takes')
  const ranks = $('matrixRanks')
  ranks.hidden = !takes
  ranks.innerHTML =
    '<th scope="col">Note</th>' +
    rows.map((_, i) => `<th scope="col">${i + 1}</th>`).join('')
  $('matrixRows').closest('table').style.setProperty('--notes', rows.length)
  const cell = (count) => {
    const title = count + ' of ' + takes + (takes === 1 ? ' take' : ' takes')
    if (!count) return `<td title="${title}" aria-label="0%"></td>`
    const share = count / takes
    const percent = Math.round(share * 100)
    const label = !percent
      ? '&lt;1%'
      : percent === 100 && count < takes
      ? '&gt;99%'
      : percent + '%'
    const weight = Math.round(8 + 26 * share)
    return `<td title="${title}" style="--weight:${weight}%">${label}</td>`
  }
  // The totals are stored by pitch rank. Display one column per rank.
  $('matrixRows').innerHTML = bandsTopDown
    .map((band, row) => {
      const label = bandLabels[band]
      const header = `<th scope="row">${label}<small>${bandRanges[band]}</small></th>`
      const values = takes
        ? rows.map((counts) => cell(counts[band])).join('')
        : row === 0
        ? `<td id="matrixEmpty" rowspan="${bandLabels.length}">Play two or more keys together to start tracking.</td>`
        : ''
      return `<tr>${header}${values}</tr>`
    })
    .join('')
}

const roll = new PianoRoll(name)

export function renderNotes(state, connected, mode) {
  const notes = [...state.notes.values()].sort(
    (a, b) => a.pitch - b.pitch || a.channel - b.channel
  )
  $('pedal').textContent = state.sustain.size ? 'Sustain on' : 'Sustain off'
  $('pedal').classList.toggle('on', !!state.sustain.size)
  roll.update(mode === 'roll' ? state : null)
  if (mode === 'timing') renderTiming(state.chord)
  else if (mode === 'roll') $('count').textContent = notes.length
  else if (mode === 'velocity') {
    const velocities = notes.map((n) => n.value)
    $('count').textContent = notes.length
    $('spread').textContent =
      notes.length > 1 ? Math.max(...velocities) - Math.min(...velocities) : '—'
    renderVelocity(notes, connected)
  }
  renderKeyboard(notes, mode !== 'roll' && mode !== 'ornament')
}

function renderVelocity(notes, connected) {
  $('bars').style.minWidth = notes.length * 56 + 'px'
  $('bars').innerHTML = notes
    .map(
      (n) =>
        `<div class="bar ${n.held ? 'held' : ''}" title="Channel ${
          n.channel + 1
        }"
      style="height:${(n.value / 127) * 100}%;background-color:${
          velocityColor(n.value).fill
        }"><b>${n.value}</b><span>${name(n.pitch)}</span></div>`
    )
    .join('')
  $('empty').hidden = !!notes.length
  $('empty').innerHTML = connected
    ? '<b>Play a chord</b><p>Hold the keys to compare velocities.</p>'
    : '<b>Ready to play?</b><p>Connect a MIDI keyboard.</p>'
}

function renderKeyboard(notes, showVelocity) {
  const keys = $('keyboard')
  const low = Math.min(48, ...notes.map((n) => 12 * Math.floor(n.pitch / 12)))
  const high = Math.min(
    127,
    Math.max(84, ...notes.map((n) => 12 * Math.ceil(n.pitch / 12)))
  )
  if (keys.dataset.range !== low + '-' + high) {
    keys.dataset.range = low + '-' + high
    const pitches = Array.from({ length: high - low + 1 }, (_, i) => low + i)
    const black = (p) => name(p).includes('♯')
    const width = 100 / pitches.filter((p) => !black(p)).length
    let x = 0
    keys.innerHTML = pitches
      .map((p) => {
        const dark = black(p)
        const left = x - (dark ? 0.31 : 0)
        if (!dark) x++
        return (
          '<div class="key ' +
          (dark ? 'black' : '') +
          '" data-note="' +
          p +
          '" style="left:' +
          left * width +
          '%;width:' +
          width * (dark ? 0.62 : 1) +
          '%">' +
          (p % 12 === 0 ? name(p) : '') +
          '</div>'
        )
      })
      .join('')
  }
  for (const key of keys.children) {
    const matching = notes.filter((n) => n.pitch === Number(key.dataset.note))
    if (matching.length) {
      const color = showVelocity
        ? velocityColor(Math.max(...matching.map((n) => n.value)))
        : { fill: 'var(--accent)', ink: 'var(--surface)' }
      key.style.setProperty('--key-fill', color.fill)
      key.style.setProperty('--key-ink', color.ink)
    }
    key.classList.toggle('active', !!matching.length)
    key.classList.toggle(
      'held',
      !!matching.length && matching.every((n) => n.held)
    )
  }
}
export function status(message, live = false) {
  $('status').textContent = message
  $('status').classList.toggle('live', live)
}
export function checkSupport() {
  const agent = navigator.userAgent
  const browser =
    agent.match(/(?:Edg|Firefox|Chrome|CriOS)\/\d+/)?.[0] ||
    (agent.includes('Safari') && agent.match(/Version\/(\d+)/)
      ? 'Safari ' + RegExp.$1
      : 'Browser')
  const api = typeof navigator.requestMIDIAccess === 'function'
  const bluetooth = typeof navigator.bluetooth?.requestDevice === 'function'
  $('bluetoothAdvice').textContent = bluetooth
    ? 'For a direct wireless connection, enable Bluetooth MIDI on the keyboard and choose Bluetooth MIDI above. A Bluetooth audio connection alone cannot send notes.'
    : 'Direct Bluetooth MIDI is unavailable here. Use desktop Chrome or connect the keyboard through the operating system.'
  const blocked = document.featurePolicy?.allowsFeature('midi') === false
  $('environment').textContent = [
    browser,
    isSecureContext ? 'Secure page' : 'Insecure page',
    self === top ? 'Direct page' : 'Embedded page',
    api ? 'Web MIDI available' : 'Web MIDI missing',
    bluetooth ? 'Web Bluetooth available' : 'Web Bluetooth missing',
  ].join(' · ')
  let issue = ''
  if (!isSecureContext) issue = 'Open the HTTPS app link in a desktop browser.'
  else if (blocked || (!api && self !== top))
    issue =
      'This page restricts MIDI. Open the app link directly in a new Chrome window.'
  else if (!api && browser.startsWith('Safari'))
    issue =
      'Safari lacks built-in Web MIDI. Paste the app link into desktop Chrome or Firefox.'
  else if (!api)
    issue =
      'This browser does not expose Web MIDI. Try the app link in a Chrome Guest window to check whether your profile or extensions are interfering.'
  $('advice').textContent =
    issue ||
    'For USB or system MIDI, click Connect MIDI and allow access. Select your keyboard if multiple inputs appear.'
  return issue
}
