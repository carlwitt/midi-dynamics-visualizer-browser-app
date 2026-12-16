export const CHORD_WINDOW_MS = 160

export const ROLL_MS = 6000

export class Notes {
  history = []

  pruneHistory(now) {
    const cutoff = now - ROLL_MS
    if (this.history.some((note) => note.end != null && note.end <= cutoff)) {
      this.history = this.history.filter(
        (note) => note.end == null || note.end > cutoff
      )
    }
  }

  // Keep the last attack group independent of note-offs and the sustain pedal.
  chord = new Map()
  startedAt = 0
  notes = new Map()
  sustain = new Set()

  receive([status, pitch, value], time = performance.now(), rollTime = time) {
    const channel = status & 15
    const type = status >> 4
    const id = channel * 128 + pitch
    const finish = (note) => {
      note.end = Math.max(note.start, rollTime)
      this.notes.delete(note.id)
    }
    const release = (note) => {
      note.released ??= Math.max(note.start, rollTime)
      if (this.sustain.has(channel)) note.held = true
      else finish(note)
    }
    if (type === 9 && value) {
      const elapsed = time - this.startedAt
      if (elapsed < 0 || elapsed > CHORD_WINDOW_MS || this.chord.has(id)) {
        this.chord.clear()
      }
      if (!this.chord.size) this.startedAt = time
      this.chord.set(id, { channel, pitch, offset: time - this.startedAt })
      if (this.notes.has(id)) finish(this.notes.get(id))
      const note = { id, channel, pitch, value, held: false, start: rollTime }
      this.notes.set(id, note)
      this.pruneHistory(rollTime)
      this.history.push(note)
    } else if (type === 8 || type === 9) {
      if (this.notes.has(id)) release(this.notes.get(id))
    } else if (type === 11 && [64, 120, 121, 123].includes(pitch)) {
      if (pitch === 64 && value >= 64) this.sustain.add(channel)
      else if (pitch === 64 || pitch === 121) this.sustain.delete(channel)
      for (const note of this.notes.values()) {
        if (note.channel !== channel) continue
        if (pitch === 120) finish(note)
        else if (pitch === 123 || note.held) release(note)
      }
    } else return false
    return true
  }
}
