export const EARLY_LATE_MS = 8
export const VERY_EARLY_LATE_MS = 16

// The five columns run from very early to very late. Compare unrounded
// timestamps so opposite deviations always fall in symmetric bands.
export function timingBand(delta) {
  const magnitude = Math.abs(delta)
  const distance =
    magnitude >= VERY_EARLY_LATE_MS ? 2 : magnitude >= EARLY_LATE_MS ? 1 : 0
  return 2 + Math.sign(delta) * distance
}

// The live chart and matrix use the same pitch order and median.
export function chordTiming(notes) {
  if (!notes.length) return []
  const times = notes.map((n) => n.offset).sort((a, b) => a - b)
  const middle = Math.floor(times.length / 2)
  const core =
    times.length % 2 ? times[middle] : (times[middle - 1] + times[middle]) / 2
  return [...notes]
    .sort((a, b) => a.pitch - b.pitch || a.channel - b.channel)
    .map((note) => {
      const delta = note.offset - core
      return { ...note, delta, band: timingBand(delta) }
    })
}

export function chordBands(notes) {
  return chordTiming(notes).map((note) => note.band)
}

function addTake(summary, bands) {
  summary.takes++
  bands.forEach((band, rank) => summary.rows[rank][band]++)
}

function emptySummary(size) {
  return {
    takes: 0,
    rows: Array.from({ length: size }, () => [0, 0, 0, 0, 0]),
  }
}

export class ChordMatrix {
  totals = new Map()
  size = 0
  pending = null

  // Called once per strike in Chord timing. Only start tracking at the
  // first strike so a chord begun in another mode cannot leak into a take.
  strike(chord) {
    if (chord.size === 1) {
      this.finish()
      this.pending = []
    } else if (this.pending) {
      this.pending = chordBands([...chord.values()])
      this.size = chord.size
    }
  }

  finish() {
    const n = this.pending?.length
    if (n) {
      if (!this.totals.has(n)) this.totals.set(n, emptySummary(n))
      addTake(this.totals.get(n), this.pending)
    }
    this.pending = null
  }

  // Include the most recent chord immediately without committing a
  // partial take if another note arrives in the same MIDI window.
  snapshot() {
    const sizes = new Set(this.totals.keys())
    if (this.pending?.length) sizes.add(this.pending.length)
    const saved = this.totals.get(this.size)
    const summary = saved
      ? { takes: saved.takes, rows: saved.rows.map((row) => row.slice()) }
      : emptySummary(this.size)
    if (this.size && this.pending?.length === this.size)
      addTake(summary, this.pending)
    return { ...summary, sizes: [...sizes].sort((a, b) => a - b) }
  }
}
