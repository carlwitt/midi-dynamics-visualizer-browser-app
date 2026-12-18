export const SILENCE_MS = 1500
const HISTORY = 10
const MAX_ATTACKS = 256

// Slide a window over attacks, including duplicates. Equal-width windows
// favor the one containing more attacks when pitches tie at a boundary.
function densestRange(notes, previous) {
  const sorted = notes.map((n) => n.pitch).sort((a, b) => a - b)
  const target = Math.ceil(sorted.length * 0.8)
  let best
  let end = 0
  for (let start = 0; start + target <= sorted.length; start++) {
    if (sorted[start] === sorted[start - 1]) continue
    end = Math.max(end, start + target - 1)
    while (sorted[end + 1] === sorted[end]) end++
    const low = sorted[start],
      high = sorted[end]
    const span = high - low,
      count = end - start + 1
    if (!best || span < best.span || (span === best.span && count > best.count))
      best = { low, high, span, count }
  }
  // At four trill strikes per melody note, the next melody note can
  // temporarily push the trill just below 80%. Allow one strike of slack
  // before widening a live range. Completed takes always use the exact fit.
  if (
    previous &&
    previous.low < previous.high &&
    previous.high - previous.low < best.span
  ) {
    const inside = sorted.filter((p) => p >= previous.low && p <= previous.high)
    if (inside.length >= target - 1) return previous
  }
  return best
}

// The active take chooses the focus. A pin shares its bounds and clock,
// but doesn't influence which pitches are most frequent.
export function pitchWindow(
  notes,
  reference = [],
  focus = { mode: 'auto' },
  previous
) {
  const played = [...new Set(notes.map((n) => n.pitch))].sort((a, b) => a - b)
  const pitches = [
    ...new Set([...played, ...reference.map((n) => n.pitch)]),
  ].sort((a, b) => a - b)
  let low = pitches[0],
    high = pitches.at(-1)
  let split = null
  let widest = 4
  for (let i = 1; i < played.length; i++) {
    const gap = played[i] - played[i - 1]
    if (gap > widest) {
      widest = gap
      split = (played[i] + played[i - 1]) / 2
    }
  }
  let mode = focus.mode
  if (mode === 'custom') {
    const available = pitches.filter((p) => p >= focus.low && p <= focus.high)
    if (available.length) {
      low = available[0]
      high = available.at(-1)
    } else mode = 'auto'
  }
  if ((mode === 'lower' || mode === 'upper') && split === null) mode = 'auto'
  if (mode === 'lower') high = pitches.findLast((p) => p <= split)
  if (mode === 'upper') low = pitches.find((p) => p > split)
  // Keep the entire turn visible for a short or close-position ornament.
  if (mode === 'auto' && notes.length >= 5 && played.at(-1) - played[0] >= 5) {
    const range = densestRange(notes, previous)
    low = range.low
    high = range.high
  }
  const visible = (n) => n.pitch >= low && n.pitch <= high
  return {
    mode,
    low,
    high,
    pitches,
    split,
    notes: notes.filter(visible),
    reference: reference.filter(visible),
  }
}

// Link consecutive starts within each register, even if the other hand
// played in between. Keep indices into the plotted points for hint rings.
export function pitchTraces(notes, split) {
  const groups = [[], []]
  notes.forEach((note, i) => {
    const group = split !== null && note.pitch > split ? 1 : 0
    groups[group].push(i)
  })
  return groups.filter((group) => group.length)
}

export function traceHints(notes, indices) {
  const line = indices.map((index, i) => ({
    ...notes[index],
    gap: i ? notes[index].onset - notes[indices[i - 1]].onset : null,
  }))
  return possibleOmissions(line).map((h) => ({ ...h, index: indices[h.index] }))
}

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

// Magnify changes in successive gaps, not absolute timestamps. A uniform
// trill stays uniform. Use the busiest visible register as the clock so
// intervening melody notes don't become tiny gaps in the trill.
function timingScale(notes, split, gain) {
  const identity = (ms) => ms
  if (gain === 1) return identity
  const groups = pitchTraces(notes, split)
  const main = groups.sort((a, b) => b.length - a.length)[0] ?? []
  const times = [...new Set(main.map((i) => notes[i].onset))]
  if (times.length < 3) return identity

  const gaps = times.slice(1).map((t, i) => t - times[i])
  const sorted = [...gaps].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  const median =
    sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2
  // Near the median, relative widths follow (gap / median) ** gain.
  // Limit the extra stretch or compression to 3x so one rest can't
  // overwhelm the rest of the passage at high sensitivity.
  const limit = Math.log(3)
  const offsets = [0]
  for (const gap of gaps) {
    const boost = (gain - 1) * Math.log(gap / median)
    const length = gap * Math.exp(limit * Math.tanh(boost / limit))
    offsets.push(offsets.at(-1) + length)
  }

  // Anchor both ends of the phrase. Interpolate other onsets, pins and
  // real-time tick marks through the same map, including coincidences.
  const first = times[0],
    last = times.at(-1)
  const factor = (last - first) / offsets.at(-1)
  return (ms) => {
    if (ms <= first || ms >= last) return ms
    const right = times.findIndex((t) => t >= ms)
    const left = right - 1
    const fraction = (ms - times[left]) / gaps[left]
    return (
      first +
      factor * (offsets[left] + fraction * (offsets[right] - offsets[left]))
    )
  }
}

// Give each played pitch one row, shared with the pinned take.
export function timeline(
  notes,
  reference,
  width,
  fullDuration = 0,
  { gain = 1, split = null } = {}
) {
  const duration = Math.max(
    fullDuration,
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
  const scale = timingScale(notes, split, gain)
  const x = (ms) => 24 + (scale(ms) / duration) * (width - 48)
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
  held = new Map()

  receive([status, pitch, velocity], time = performance.now()) {
    const type = status >> 4
    if (type !== 8 && type !== 9) return false
    // Note-offs and retriggers end a key hold for playback only. Neither
    // the capture timer nor the timing analysis depends on key releases.
    const key = (status & 15) * 128 + pitch
    const held = this.held.get(key)
    if (held) {
      if (
        time >= held.time &&
        time - this.selected.notes.at(-1).time < SILENCE_MS
      )
        held.duration = time - held.time
      this.held.delete(key)
    }
    if (type === 8 || !velocity) return false
    const last = this.selected?.notes.at(-1)
    if (
      !this.recording ||
      time - last.time >= SILENCE_MS ||
      time < last.time ||
      this.selected.notes.length >= MAX_ATTACKS
    ) {
      this.finish()
      this.selected = { id: ++this.serial, notes: [] }
      this.takes.unshift(this.selected)
      // Retain ten completed takes in addition to the one being played.
      this.takes.length = Math.min(this.takes.length, HISTORY + 1)
      this.recording = true
    }
    const notes = this.selected.notes
    notes.push({
      pitch,
      velocity,
      channel: status & 15,
      time,
      onset: notes.length ? time - notes[0].time : 0,
      gap: notes.length ? time - last.time : null,
    })
    this.held.set(key, notes.at(-1))
    return true
  }

  finish() {
    this.held.clear()
    this.recording = false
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
