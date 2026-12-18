export const SILENCE_MS = 400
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

// Include both takes in the vertical scale. A 60 ms minimum span keeps a
// couple milliseconds of timestamp jitter from filling the whole chart.
export function gapScale(current, reference) {
  const values = [...current, ...reference]
    .map((n) => n.gap)
    .filter((g) => g != null)
  if (!values.length) return [0, 150]
  const low = Math.max(0, 20 * Math.floor((Math.min(...values) - 8) / 20))
  const high = 20 * Math.ceil((Math.max(...values) + 8) / 20)
  if (high - low >= 60) return [low, high]
  const start = Math.max(0, low - 10)
  return [start, start + 60]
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
