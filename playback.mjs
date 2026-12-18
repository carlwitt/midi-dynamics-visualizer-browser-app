// The audio clock runs in seconds. Capture and chart positions are milliseconds.
const TAIL = 0.12
const LOOKAHEAD = 0.18

export class TakePlayer {
  speed = 0.5
  state = 'idle'
  voices = new Map()

  constructor(onState, onPosition) {
    this.onState = onState
    this.onPosition = onPosition
  }

  get position() {
    return (this.context.currentTime - this.origin) * 1000 * this.speed
  }

  toggle(notes) {
    if (this.state === 'playing') {
      this.state = 'paused'
      cancelAnimationFrame(this.frame)
      this.context.suspend().catch(() => this.fail())
      this.onState(this.state)
      return
    }
    if (!notes.length) return
    try {
      if (!this.context) {
        const ctx = new AudioContext()
        // A rounded attack with a few upper partials, synthesized locally.
        this.wave = ctx.createPeriodicWave(
          new Float32Array(7),
          new Float32Array([0, 1, 0.44, 0.2, 0.1, 0.06, 0.025])
        )
        this.output = ctx.createDynamicsCompressor()
        this.output.threshold.value = -12
        this.output.ratio.value = 6
        this.output.connect(ctx.destination)
        this.context = ctx
      }
      const ctx = this.context
      clearTimeout(this.idleTimer)
      // Resume directly from the Play gesture. Pausing freezes this private
      // context, including the envelopes of notes already sounding.
      ctx.resume().catch(() => this.fail())
      if (this.state === 'idle') {
        this.notes = notes.map((n) => ({
          ...n,
          end: n.onset + Math.max(20, n.duration ?? 150),
        }))
        this.end = Math.max(...this.notes.map((n) => n.end))
        this.next = 0
        this.origin =
          ctx.currentTime + 0.03 - notes[0].onset / (1000 * this.speed)
      }
      this.state = 'playing'
      this.onState(this.state)
      this.tick()
    } catch {
      this.fail()
    }
  }

  setSpeed(speed) {
    if (this.state !== 'idle') {
      const now = this.context.currentTime
      // Keep the current musical position and sounding voices. Only notes
      // scheduled ahead of the playhead need to be queued again.
      this.origin = now - ((now - this.origin) * this.speed) / speed
      for (const [i, voice] of this.voices) {
        if (voice.start > now) {
          voice.osc.stop(now)
          this.voices.delete(i)
          this.next = Math.min(this.next, i)
        } else if (voice.release > now) {
          this.releaseAt(
            voice,
            this.origin + this.notes[i].end / (1000 * speed)
          )
        }
      }
    }
    this.speed = speed
    if (this.state === 'playing') this.schedule()
  }

  releaseAt(voice, time) {
    voice.release = time
    const gate = voice.gate.gain
    gate.cancelScheduledValues(this.context.currentTime)
    gate.setTargetAtTime(0, time, 0.02)
    voice.osc.stop(time + TAIL)
  }

  schedule() {
    const ctx = this.context
    const now = ctx.currentTime
    while (this.next < this.notes.length) {
      const note = this.notes[this.next]
      const start = this.origin + note.onset / (1000 * this.speed)
      if (start > now + LOOKAHEAD) break
      const i = this.next++
      const end = this.origin + note.end / (1000 * this.speed)
      if (end <= now) continue
      const osc = ctx.createOscillator()
      const envelope = ctx.createGain()
      const gate = ctx.createGain()
      osc.setPeriodicWave(this.wave)
      osc.frequency.value = 440 * 2 ** ((note.pitch - 69) / 12)
      const peak = 0.22 * (note.velocity / 127) ** 1.15
      envelope.gain.setValueAtTime(0, start)
      envelope.gain.linearRampToValueAtTime(peak, start + 0.004)
      envelope.gain.exponentialRampToValueAtTime(peak * 0.52, start + 0.12)
      envelope.gain.setTargetAtTime(0, start + 0.12, 1.1)
      osc.connect(envelope).connect(gate).connect(this.output)
      const voice = { osc, gate, start }
      this.voices.set(i, voice)
      osc.onended = () => {
        if (this.voices.get(i) === voice) this.voices.delete(i)
      }
      osc.start(start)
      this.releaseAt(voice, end)
    }
  }

  tick() {
    if (this.position >= this.end + TAIL * 1000 * this.speed) return this.stop()
    this.schedule()
    this.onPosition(
      Math.max(
        this.notes[0].onset,
        Math.min(this.position, this.notes.at(-1).onset)
      )
    )
    this.frame = requestAnimationFrame(() => this.tick())
  }

  stop() {
    if (this.state === 'idle') return
    cancelAnimationFrame(this.frame)
    const now = this.context.currentTime
    for (const { osc, gate, start } of this.voices.values()) {
      if (start >= now || this.state === 'paused') {
        osc.stop(now)
        continue
      }
      gate.gain.cancelScheduledValues(now)
      gate.gain.setTargetAtTime(0, now, 0.003)
      osc.stop(now + 0.018)
    }
    // Give the short fade time to finish, then release the audio device.
    this.idleTimer = setTimeout(
      () => this.context.suspend().catch(() => {}),
      60
    )
    this.voices.clear()
    this.notes = []
    this.state = 'idle'
    this.onPosition(null)
    this.onState(this.state)
  }

  fail() {
    this.stop()
    this.onState('error')
  }
}
