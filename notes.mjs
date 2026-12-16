export const CHORD_WINDOW_MS = 160

export class Notes {
  // Keep the last attack group independent of note-offs and the sustain pedal.
  chord = new Map()
  startedAt = 0
  notes = new Map()
  sustain = new Set()

  receive([status, pitch, value], time = performance.now()) {
    const channel = status & 15
    const type = status >> 4
    const id = channel * 128 + pitch
    const release = (note) => {
      if (this.sustain.has(channel)) note.held = true
      else this.notes.delete(note.id)
    }
    if (type === 9 && value) {
      const elapsed = time - this.startedAt
      if (elapsed < 0 || elapsed > CHORD_WINDOW_MS || this.chord.has(id)) {
        this.chord.clear()
      }
      if (!this.chord.size) this.startedAt = time
      this.chord.set(id, { channel, pitch, offset: time - this.startedAt })
      this.notes.set(id, { id, channel, pitch, value, held: false })
    } else if (type === 8 || type === 9) {
      if (this.notes.has(id)) release(this.notes.get(id))
    } else if (type === 11 && [64, 120, 121, 123].includes(pitch)) {
      if (pitch === 64 && value >= 64) this.sustain.add(channel)
      else if (pitch === 64 || pitch === 121) this.sustain.delete(channel)
      for (const note of this.notes.values()) {
        if (note.channel !== channel) continue
        if (pitch === 120) this.notes.delete(note.id)
        else if (pitch === 123 || note.held) release(note)
      }
    } else return false
    return true
  }
}
