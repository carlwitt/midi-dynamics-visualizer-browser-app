export const SILENCE_MS = 1500
const HISTORY = 10
const MAX_ATTACKS = 256

// A missing B in A B A B A would leave two A attacks about two gaps apart.
// Require an actual alternating run on at least one side of the repeat.
export function possibleOmissions(notes) {
  const hints = []
  for (let i = 1; i < notes.length; i++) {
    const current = notes[i]
    const same = (a, b) =>
      a && b && a.pitch === b.pitch && a.channel === b.channel
    if (!same(current, notes[i - 1])) continue
    const alternatives = []
    for (const direction of [-1, 1]) {
      const start = direction === 1 ? i : i - 1
      const other = notes[start + direction]
      if (
        same(current, notes[start + 2 * direction]) &&
        other.channel === current.channel &&
        other.pitch !== current.pitch
      )
        alternatives.push(other.pitch)
    }
    if (!alternatives.length || new Set(alternatives).size !== 1) continue
    const gaps = notes
      .slice(Math.max(1, i - 3), i + 4)
      .filter(
        (n) => n !== current && n.gap > 0 && n.channel === current.channel
      )
      .map((n) => n.gap)
      .sort((a, b) => a - b)
    if (gaps.length < 2) continue
    const median =
      (gaps[Math.floor((gaps.length - 1) / 2)] +
        gaps[Math.floor(gaps.length / 2)]) /
      2
    const ratio = current.gap / median
    if (ratio >= 1.6 && ratio <= 2.6)
      hints.push({ index: i, pitch: alternatives[0] })
  }
  return hints
}

// A centered, weighted average suppresses long–short alternation. Endpoints
// are omitted so the overlay never extrapolates beyond the measured gaps.
export function localTrend(notes) {
  return notes.map((n, i) =>
    i >= 2 && i + 1 < notes.length
      ? (notes[i - 1].gap + 2 * n.gap + notes[i + 1].gap) / 4
      : null
  )
}

// The reference and current take share a physical scale and time origin.
// Use at least 40 velocity units so small fluctuations stay in proportion.
export function velocityScale(current, reference) {
  const values = [...current, ...reference].map((n) => n.velocity)
  if (!values.length) return [0, 100]
  const low = Math.max(0, 10 * Math.floor((Math.min(...values) - 5) / 10))
  const high = Math.min(130, 10 * Math.ceil((Math.max(...values) + 5) / 10))
  if (high - low >= 40) return [low, high]
  const start = Math.min(90, Math.max(0, low - 10))
  return [start, start + 40]
}

export function timeline(notes, reference, width) {
  const duration = Math.max(
    notes.at(-1)?.onset ?? 0,
    reference.at(-1)?.onset ?? 0,
    200
  )
  const [low, high] = velocityScale(notes, reference)
  const x = (ms) => 20 + (ms / duration) * (width - 40)
  const y = (value) => 262 - ((value - low) / (high - low)) * 226
  const toPoints = (take) =>
    take.map((n) => ({ x: x(n.onset), y: y(n.velocity) }))
  return {
    x,
    y,
    low,
    high,
    duration,
    points: toPoints(notes),
    pinned: toPoints(reference),
  }
}

export class OrnamentSession {
  takes = []
  pinned = null
  selected = null
  recording = false
  index = 0
  serial = 0

  receive([status, pitch, velocity], time = performance.now()) {
    if (status >> 4 !== 9 || !velocity) return false
    const last = this.selected?.notes.at(-1)
    if (
      !this.recording ||
      time - last.time >= SILENCE_MS ||
      time < last.time ||
      this.selected.notes.length >= MAX_ATTACKS
    ) {
      this.finish()
      this.selected = { id: ++this.serial, notes: [], hints: [] }
      this.takes.unshift(this.selected)
      // Retain ten completed takes in addition to the one being played.
      this.takes.length = Math.min(this.takes.length, HISTORY + 1)
      this.recording = true
    }
    const notes = this.selected.notes
    this.index = notes.length
    notes.push({
      pitch,
      velocity,
      channel: status & 15,
      time,
      onset: notes.length ? time - notes[0].time : 0,
      gap: notes.length ? time - last.time : null,
    })
    return true
  }

  finish() {
    if (!this.recording) return
    this.recording = false
    const take = this.selected
    take.hints = possibleOmissions(take.notes)
    this.index = take.hints[0]?.index ?? take.notes.length - 1
  }

  get choices() {
    const list = [...this.takes]
    for (const take of [this.pinned, this.selected]) {
      if (take && !list.includes(take)) list.push(take)
    }
    return list
  }

  select(id) {
    if (this.recording) return
    const take = this.choices.find((t) => t.id === id)
    if (!take) return
    this.selected = take
    this.index = take.hints[0]?.index ?? take.notes.length - 1
  }

  togglePin() {
    if (!this.recording)
      this.pinned = this.pinned === this.selected ? null : this.selected
  }
}
