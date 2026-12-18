import { ROLL_MS } from './notes.mjs?v=539c902f28db'

// A mark has two measured portions: key down and pedal-only sustain.
export function rollMark(note, now) {
  const cutoff = now - ROLL_MS
  const start = Math.max(cutoff, note.start)
  const end = Math.min(now, note.end ?? now)
  const duration = Math.max(0, end - start)
  const release = Math.max(start, Math.min(end, note.released ?? end))
  const keyFraction = duration ? (release - start) / duration : 1
  const onset = note.start >= cutoff && note.start <= now
  return { start, duration, keyFraction, onset }
}

// Join successive starts in a run. Leave rests, separate channels and
// simultaneous groups unconnected so chord order doesn't suggest a melody.
export function connects(notes, i) {
  const a = notes[i - 1]
  const b = notes[i]
  return (
    i > 0 &&
    a.channel === b.channel &&
    b.start > a.start &&
    b.start - a.start <= 500 &&
    notes[i - 2]?.start !== a.start &&
    notes[i + 1]?.start !== b.start
  )
}
