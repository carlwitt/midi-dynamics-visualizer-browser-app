// Use the original channel and velocity. End a repeated key before retriggering
// it, including when a missing note-off required a fallback hold.
export function midiEvents(notes) {
  const events = []
  const releases = new Map()
  for (const n of notes) {
    const key = n.channel * 128 + n.pitch
    const previous = releases.get(key)
    if (previous && previous.time > n.onset) previous.time = n.onset
    const off = {
      time: n.onset + Math.max(1, n.duration ?? 150),
      key,
      data: [0x80 | n.channel, n.pitch, 0],
    }
    releases.set(key, off)
    events.push(
      { time: n.onset, key, data: [0x90 | n.channel, n.pitch, n.velocity] },
      off
    )
  }
  // Stable sorting preserves note-off before the next note-on on the same key.
  return events.sort((a, b) => a.time - b.time)
}

export class MidiPlayer {
  speed = 0.5
  state = 'idle'
  sounding = new Map()
  echoes = []

  constructor(port, onState, onPosition) {
    this.port = port
    this.onState = onState
    this.onPosition = onPosition
  }

  get position() {
    return this.state === 'playing'
      ? (performance.now() - this.origin) * this.speed
      : this.offset
  }

  toggle(notes) {
    if (this.state === 'playing') {
      this.offset = this.position
      this.cancelQueue()
      this.state = 'paused'
      this.silence()
      this.onState(this.state)
      return
    }
    if (!notes.length) return
    if (this.state === 'idle') {
      this.events = midiEvents(notes)
      this.first = notes[0].onset
      this.last = notes.at(-1).onset
      this.offset = this.first
      this.next = 0
    }
    this.origin = performance.now() - this.offset / this.speed
    this.queued = this.next
    this.state = 'playing'
    this.onState(this.state)
    try {
      for (const data of this.sounding.values()) this.send(data)
      this.pump()
      this.animate()
    } catch {
      this.fail()
    }
  }

  // Account for messages that actually became due, independently of any
  // future messages queued on a timestamp-capable Web MIDI output.
  advance(position) {
    while (this.next < this.queued && this.events[this.next].time <= position) {
      const { key, data } = this.events[this.next++]
      if (data[0] >> 4 === 9) this.sounding.set(key, data)
      else this.sounding.delete(key)
    }
  }

  pump() {
    try {
      const now = performance.now()
      const ahead = this.port.clear ? 30 : 0
      while (this.queued < this.events.length) {
        const { time, data } = this.events[this.queued]
        const when = this.origin + time / this.speed
        if (when > now + ahead) break
        this.send(data, when)
        this.queued++
      }
      this.advance(this.position)
      if (this.next === this.events.length) {
        // Allow already dispatched Bluetooth writes to drain normally.
        this.finish()
        return
      }
      const upcoming = this.events[this.queued] ?? this.events.at(-1)
      const delay = this.origin + upcoming.time / this.speed - performance.now()
      this.timer = setTimeout(
        () => this.pump(),
        Math.max(1, ahead ? Math.min(15, delay) : delay)
      )
    } catch {
      this.fail()
    }
  }

  send(data, when = performance.now()) {
    if (data[0] >> 4 === 9) {
      this.echoes = this.echoes.filter((e) => e.when > performance.now() - 100)
      this.echoes.push({ data, when })
    }
    const batch = this.events
    const result = this.port.send(data, when)
    result?.catch(() => {
      if (batch !== this.events) return
      // An asynchronous release can fail after the clock passed its end.
      if (data[0] >> 4 === 8) this.port.send(data)?.catch(() => {})
      this.fail()
    })
  }

  // Some devices echo transmitted attacks back through the MIDI input.
  isEcho(data) {
    const now = performance.now()
    const i = this.echoes.findIndex(
      (e) =>
        now >= e.when - 2 &&
        now - e.when < 100 &&
        e.data.every((byte, j) => data[j] === byte)
    )
    if (i < 0) return false
    this.echoes.splice(i, 1)
    return true
  }

  animate() {
    if (this.state !== 'playing') return
    this.onPosition(Math.min(this.last, Math.max(this.first, this.position)))
    this.frame = requestAnimationFrame(() => this.animate())
  }

  setSpeed(speed) {
    if (this.state === 'playing') {
      const position = this.position
      this.cancelQueue()
      this.origin = performance.now() - position / speed
    }
    this.speed = speed
    if (this.state === 'playing') {
      this.pump()
      this.animate()
    }
  }

  cancelQueue() {
    clearTimeout(this.timer)
    cancelAnimationFrame(this.frame)
    this.advance(this.position)
    if (this.queued > this.next) {
      try {
        this.port.clear()
      } catch {
        /* The output may have disconnected. */
      }
      this.echoes = this.echoes.filter((e) => e.when <= performance.now())
    }
    this.queued = this.next
  }

  silence() {
    this.port.cancelStarts?.()
    for (const [status, pitch] of this.sounding.values()) {
      try {
        this.port.send([0x80 | (status & 15), pitch, 0])?.catch(() => {})
      } catch {
        /* A disconnected output cannot receive a release. */
      }
    }
  }

  stop() {
    if (this.state === 'idle') return
    if (this.state === 'playing') {
      this.cancelQueue()
      this.silence()
    }
    this.finish()
  }

  finish() {
    clearTimeout(this.timer)
    cancelAnimationFrame(this.frame)
    this.sounding.clear()
    this.state = 'idle'
    this.onPosition(null)
    this.onState(this.state)
  }

  fail() {
    this.stop()
    this.onState('error')
  }
}
