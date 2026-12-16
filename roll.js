import { velocityColor } from './palette.mjs?v=5129677d21eb'
import { ROLL_MS } from './notes.mjs?v=539c902f28db'

const $ = (id) => document.getElementById(id)
const percent = (ms) => (100 * ms) / ROLL_MS + '%'

// Keep a stable pitch range while a phrase is visible.
function rangeFor(notes, previous) {
  const pitches = notes.map((n) => n.pitch)
  const bottom = notes.length ? Math.min(...pitches) : 60
  const top = notes.length ? Math.max(...pitches) : 72
  const rows = Math.max(19, Math.min(128, top - bottom + 3))
  if (
    previous &&
    previous.rows === rows &&
    bottom >= previous.low &&
    top <= previous.high
  )
    return previous
  const low = Math.max(
    0,
    Math.min(128 - rows, Math.floor((bottom + top - rows + 1) / 2))
  )
  return { low, high: low + rows - 1, rows }
}

export class PianoRoll {
  bars = new Map()
  frame = 0

  constructor(name) {
    this.name = name
    for (let ms = 0; ms <= ROLL_MS; ms += 1000) {
      const label = document.createElement('span')
      label.style.right = percent(ms)
      label.textContent = ms ? '−' + ms / 1000 + 's' : 'Now'
      $('rollAxis').append(label)
      const line = document.createElement('div')
      line.style.right = percent(ms)
      $('rollTime').append(line)
    }
    $('pauseRoll').onclick = () => this.setPaused(!this.paused)
  }

  setPaused(paused) {
    this.paused = paused
    $('pauseRoll').textContent = paused ? 'Resume live' : 'Pause roll'
    $('pauseRoll').setAttribute('aria-pressed', String(paused))
    $('rollAxis').firstChild.textContent = paused ? 'Paused' : 'Now'
    if (paused) cancelAnimationFrame(this.frame)
    this.frame = 0
    this.schedule()
  }

  update(state) {
    if (state !== this.state) {
      cancelAnimationFrame(this.frame)
      this.frame = 0
      this.bars.clear()
      $('rollBars').replaceChildren()
      this.range = null
      this.state = state
      this.setPaused(false)
    }
    this.schedule()
  }

  schedule() {
    if (!this.state || this.frame || this.paused) return
    this.frame = requestAnimationFrame(() => {
      this.frame = 0
      const now = performance.now()
      this.state.pruneHistory(now)
      this.draw(this.state.history, now)
      if (this.state.history.length) this.schedule()
    })
  }

  drawRows(range) {
    this.range = range
    const rows = $('rollRows')
    rows.replaceChildren()
    const step = Math.ceil((14 * range.rows) / Math.max(1, rows.clientHeight))
    for (let pitch = range.high; pitch >= range.low; pitch--) {
      const row = document.createElement('div')
      const name = this.name(pitch)
      if (name.includes('♯')) row.className = 'accidental'
      if (pitch % 12 === 0) row.className = 'octave'
      if (pitch % step === 0) row.textContent = name
      rows.append(row)
    }
  }

  draw(notes, now) {
    const range = rangeFor(notes, this.range)
    const area = $('rollBars')
    const width = area.clientWidth
    if (range !== this.range) {
      $('rollBody').style.minHeight = Math.min(620, range.rows * 16) + 'px'
    }
    const height = area.clientHeight
    if (range !== this.range || height !== this.height) {
      this.height = height
      this.drawRows(range)
    }
    $('rollEmpty').hidden = !!notes.length
    const cutoff = now - ROLL_MS
    for (const [note, bar] of this.bars) {
      if (note.end != null && note.end <= cutoff) {
        bar.remove()
        this.bars.delete(note)
      }
    }
    // Latest label wins if fast repeats would overlap.
    const nextLabel = new Map()
    for (let index = notes.length - 1; index >= 0; index--) {
      const note = notes[index]
      let bar = this.bars.get(note)
      if (!bar) {
        bar = document.createElement('div')
        bar.className = 'rollNote'
        const color = velocityColor(note.value)
        bar.style.backgroundColor = color.fill
        bar.style.color = color.ink
        bar.title =
          this.name(note.pitch) +
          ' · Velocity ' +
          note.value +
          ' · Channel ' +
          (note.channel + 1)
        const label = document.createElement('span')
        label.textContent = note.value
        bar.append(label)
        area.prepend(bar)
        this.bars.set(note, bar)
      }
      const start = Math.max(note.start, cutoff)
      const end = note.end ?? now
      const duration = Math.max(0, end - start)
      bar.style.top = (100 * (range.high - note.pitch)) / range.rows + '%'
      bar.style.height = 100 / range.rows + '%'
      bar.style.right = percent(now - end)
      bar.style.width = percent(duration)
      bar.style.setProperty(
        '--tail',
        note.held && duration
          ? 100 * Math.min(1, (end - note.released) / duration) + '%'
          : '0%'
      )
      const x = (width * (end - cutoff)) / ROLL_MS
      const label = bar.firstChild
      label.hidden =
        height / range.rows < 13 ||
        x < 26 ||
        x + 28 > (nextLabel.get(note.pitch) ?? Infinity)
      if (!label.hidden) nextLabel.set(note.pitch, x)
      label.className = (width * duration) / ROLL_MS < 28 ? 'shortNote' : ''
    }
  }
}
