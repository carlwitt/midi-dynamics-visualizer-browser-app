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

// Give each played pitch one row, shared with the pinned take. Keep time
// proportional, including rests, acceleration and simultaneous attacks.
export function timeline(notes, reference, width) {
  const duration = Math.max(
    notes.at(-1)?.onset ?? 0,
    reference.at(-1)?.onset ?? 0,
    200
  )
  const pitches = [
    ...new Set([...notes, ...reference].map((n) => n.pitch)),
  ].sort((a, b) => b - a)
  const rows = Math.max(1, pitches.length)
  const height = Math.max(190, Math.min(280, rows * 76), rows * 20)
  const spacing = Math.min(96, height / rows)
  const lanes = new Map(
    pitches.map((pitch, i) => [
      pitch,
      height / 2 + (i - (rows - 1) / 2) * spacing,
    ])
  )
  const x = (ms) => 24 + (ms / duration) * (width - 48)
  const toPoints = (take) =>
    take.map((n) => ({ x: x(n.onset), y: lanes.get(n.pitch) }))
  return {
    x,
    lanes,
    height,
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
    notes.push({
      pitch,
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
  }

  togglePin() {
    if (!this.recording)
      this.pinned = this.pinned === this.selected ? null : this.selected
  }
}
