import { rollMark, rollConnections } from './roll-mark.mjs?v=53dfa973d4e8'
import { ROLL_MS } from './notes.mjs?v=539c902f28db'

const $ = (id) => document.getElementById(id)
const percent = (ms) => (100 * ms) / ROLL_MS + '%'

// Keep a stable pitch range while a phrase is visible.
function rangeFor(notes, previous) {
  const pitches = notes.map((n) => n.pitch)
  const bottom = notes.length ? Math.min(...pitches) : 60
  const top = notes.length ? Math.max(...pitches) : 72
  const rows = Math.max(7, Math.min(128, top - bottom + 3))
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
    // Hide partial time labels at either edge of a scrolled roll.
    const ticks = new IntersectionObserver(
      (entries) => {
        for (const entry of entries)
          entry.target.style.opacity = entry.intersectionRatio < 0.98 ? 0 : 1
      },
      { root: $('rollWindow'), threshold: 0.98 }
    )
    for (let ms = 0; ms <= ROLL_MS; ms += 1000) {
      const label = document.createElement('span')
      label.style.right = percent(ms)
      label.textContent = ms ? '−' + ms / 1000 + 's' : 'Now'
      $('rollAxis').append(label)
      ticks.observe(label)
    }
    const resize = new ResizeObserver(() => {
      if (!this.state) return
      if (this.paused && this.snapshot)
        this.draw(this.snapshot.notes, this.snapshot.now)
      else this.schedule()
    })
    resize.observe($('rollBars'))
    resize.observe($('rollWindow'))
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
      $('rollLinks').removeAttribute('d')
      $('rollRepeats').removeAttribute('d')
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
      $('rollPlot').style.setProperty(
        '--roll-height',
        Math.min(620, range.rows * 16) + 'px'
      )
    }
    // Keep fast passages readable on narrow screens. Pausing brings the
    // last attack into view and allows scrolling through the full six seconds.
    const viewport = $('rollWindow')
    if (viewport.clientWidth < width) {
      const last = notes.at(-1)
      const focus =
        this.paused && last ? ((last.start - now) * width) / ROLL_MS : 0
      viewport.scrollLeft =
        width - viewport.clientWidth + Math.min(0, focus + 20)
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
    let links = ''
    let repeats = ''
    const previous = rollConnections(notes, now)
    const timeX = (start) => (width * (start - cutoff)) / ROLL_MS
    const pitchY = (pitch) => (height * (range.high - pitch + 0.5)) / range.rows
    notes.forEach((note) => {
      const key = note.original ?? note
      let bar = this.bars.get(key)
      if (!bar) {
        bar = document.createElement('div')
        bar.className = 'rollNote'
        bar.title = this.name(note.pitch)
        bar.append(document.createElement('span'))
        area.append(bar)
        this.bars.set(key, bar)
      }
      const { start, duration, keyFraction, onset } = rollMark(note, now)
      const x = timeX(start)
      const y = pitchY(note.pitch)
      bar.style.setProperty('--key-end', keyFraction * 100 + '%')
      bar.style.top = y + 'px'
      bar.style.left = x + 'px'
      bar.style.width = percent(duration)
      bar.firstChild.hidden = !onset
      const prior = previous.get(note)
      const repeat = prior?.pitch === note.pitch
      bar.classList.toggle('repeat', repeat)
      if (prior) {
        const segment = `M${timeX(prior.start)} ${pitchY(
          prior.pitch
        )}L${x} ${y}`
        if (repeat) repeats += segment
        else links += segment
      }
    })
    $('rollLinks').setAttribute('d', links)
    $('rollRepeats').setAttribute('d', repeats)
  }
}
