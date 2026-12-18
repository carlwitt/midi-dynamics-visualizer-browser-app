import { rollMark } from './roll-mark.mjs?v=fea5a314d354'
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
    }
    const resize = new ResizeObserver(() => {
      if (!this.state) return
      if (this.paused && this.snapshot)
        this.draw(this.snapshot.notes, this.snapshot.now)
      else this.schedule()
    })
    resize.observe($('rollBars'))
    $('pauseRoll').onclick = () => this.setPaused(!this.paused)
  }

  setPaused(paused) {
    this.paused = paused
    if (paused) {
      this.snapshot = {
        notes: this.state.history.map((n) => ({ ...n, original: n })),
        now: performance.now(),
      }
      this.draw(this.snapshot.notes, this.snapshot.now)
    } else {
      this.snapshot = null
    }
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
      if (!this.paused && note.end != null && note.end <= cutoff) {
        bar.remove()
        this.bars.delete(note)
      }
    }
    // Latest label wins if fast repeats would overlap.
    const nextLabel = new Map()
    for (let index = notes.length - 1; index >= 0; index--) {
      const note = notes[index]
      const key = note.original ?? note
      let bar = this.bars.get(key)
      if (!bar) {
        bar = document.createElement('div')
        bar.className = 'rollNote'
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
        this.bars.set(key, bar)
      }
      const { end, duration, keyFraction, thickness } = rollMark(note, now)
      bar.style.setProperty('--key-end', keyFraction * 100 + '%')
      bar.style.setProperty('--thickness', thickness * 100 + '%')
      bar.style.top = (100 * (range.high - note.pitch)) / range.rows + '%'
      bar.style.height = 100 / range.rows + '%'
      bar.style.right = percent(now - end)
      bar.style.width = percent(duration)
      const x = (width * (end - cutoff)) / ROLL_MS
      const label = bar.firstChild
      label.hidden =
        height / range.rows < 13 ||
        x < 26 ||
        x + 28 > (nextLabel.get(note.pitch) ?? Infinity)
      label.classList.toggle('outside', (width * duration) / ROLL_MS < 28)
      label.classList.toggle(
        'inverted',
        (width * duration) / ROLL_MS >= 28 &&
          (height / range.rows) * thickness >= 12 &&
          keyFraction === 1
      )
      if (!label.hidden) nextLabel.set(note.pitch, x)
    }
  }
}
