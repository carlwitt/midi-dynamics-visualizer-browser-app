import { ROLL_MS } from './notes.mjs?v=539c902f28db'
import { SOFT, LOUD } from './palette.mjs?v=eb040094f016'

// A mark has two measured portions: key down and pedal-only sustain.
export function rollMark(note, now) {
  const start = Math.max(now - ROLL_MS, note.start)
  const end = Math.min(now, note.end ?? now)
  const duration = Math.max(0, end - start)
  const release = Math.max(start, Math.min(end, note.released ?? end))
  const keyFraction = duration ? (release - start) / duration : 1
  const strength = Math.max(0, Math.min(1, (note.value - SOFT) / (LOUD - SOFT)))
  return { end, duration, keyFraction, thickness: 0.14 + 0.65 * strength }
}
