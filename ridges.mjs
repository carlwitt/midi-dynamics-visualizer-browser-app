import { ROLL_MS } from './notes.mjs?v=539c902f28db'
import { SOFT, LOUD } from './palette.mjs?v=eb040094f016'

// A crest is anchored to the MIDI attack. Its silhouette is a visualization
// of note velocity and duration, not a reconstruction of the audio.
export function peakHeight(velocity, spacing) {
  const strength = Math.min(1, Math.max(0, (velocity - SOFT) / (LOUD - SOFT)))
  return (
    spacing * 0.32 + strength * Math.min(spacing * 2.45, 47 + spacing * 0.18)
  )
}

// Deterministic texture travels with the note instead of flickering per frame.
function noise(i, seed) {
  const h = Math.imul(i ^ seed, 0x45d9f3b)
  return (Math.imul(h ^ (h >>> 16), 0x45d9f3b) >>> 0) / 2147483648 - 1
}

function grain(t, seed) {
  const i = Math.floor(t)
  return noise(i, seed) * (1 - (t - i)) + noise(i + 1, seed) * (t - i)
}

export function profile(age, duration, seed) {
  if (age < -145 || age > duration) return 0
  if (age === 0) return 1
  const distance = Math.abs(age)
  const texture =
    0.38 * grain(age / 51, seed) +
    0.19 * grain(age / 16, seed) +
    0.09 * grain(age / 5, seed)
  const jagged = 1 + texture * Math.min(1, distance / 22)
  if (age < 0) return Math.min(0.98, (1 - distance / 145) ** 2 * jagged)
  const envelope = 0.2 + 0.8 * Math.exp(-age / 170)
  const taper = Math.min(1, (duration - age) / Math.min(duration, 95))
  return Math.min(0.98, envelope * jagged * taper)
}

export function drawRidges(canvas, notes, now, range, width, height) {
  if (!width || !height) return
  const scale = window.devicePixelRatio || 1
  const pad = 48
  const w = Math.round(width * scale)
  const h = Math.round((height + pad) * scale)
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w
    canvas.height = h
  }
  const ctx = canvas.getContext('2d')
  ctx.setTransform(scale, 0, 0, scale, 0, 0)
  ctx.fillStyle = '#181715'
  ctx.fillRect(0, 0, width, height + pad)
  const gap = height / range.rows
  const layers = Math.max(1, Math.min(3, Math.floor(gap / 5)))
  const px = width / ROLL_MS
  const cutoff = now - ROLL_MS
  const groups = new Map()
  for (const note of notes) {
    if (!groups.has(note.pitch)) groups.set(note.pitch, [])
    groups.get(note.pitch).push(note)
  }
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
  // Paint from high to low pitch. The ink beneath each contour hides the
  // lines behind it, so adjacent peaks appear as a stack of reliefs.
  for (let row = 0; row < range.rows; row++) {
    const pitch = range.high - row
    const attacks = groups.get(pitch)
    const baseline = pad + (row + 0.5) * gap
    for (let k = 0; k < layers; k++) {
      const y = baseline + (k * gap) / layers
      const seed = pitch * 379 + k * 71
      const path = new Path2D()
      const step = attacks ? 1 : 2
      for (let sample = 0; sample < width + step; sample += step) {
        const x = Math.min(width, sample)
        const time = cutoff + x / px
        let lift = 0
        if (attacks) {
          for (const note of attacks) {
            // Snap the crest to its nearest pixel so even a short tap
            // reaches its full height on narrow screens.
            const age =
              x === Math.round((note.start - cutoff) * px)
                ? 0
                : time - note.start
            const duration = (note.end ?? now + 100) - note.start
            if (age < -145 || age > duration) continue
            const shape = profile(age, duration, seed + Math.floor(note.start))
            lift = Math.max(
              lift,
              shape * peakHeight(note.value, gap) * (1 - k * 0.24)
            )
          }
        }
        const texture =
          (0.42 * grain(x / 5, seed) + 0.22 * grain(x / 1.5, seed)) / (1 + lift)
        if (x === 0) path.moveTo(x, y - lift + texture)
        else path.lineTo(x, y - lift + texture)
      }
      if (attacks) {
        const mask = new Path2D(path)
        mask.lineTo(width, y + 2)
        mask.lineTo(0, y + 2)
        ctx.fill(mask)
      }
      ctx.strokeStyle = k === 0 ? '#fff9ee' : '#c8c2b9'
      ctx.lineWidth = k === 0 ? 1.05 : 0.7
      ctx.stroke(path)
    }
    if (!attacks) continue
    for (const note of attacks) {
      const start = (note.start - cutoff) * px
      const end = ((note.end ?? now) - cutoff) * px
      const release = ((note.released ?? note.end ?? now) - cutoff) * px
      ctx.strokeStyle = '#fff9ee'
      ctx.lineWidth = 1.6
      ctx.beginPath()
      ctx.moveTo(start, baseline)
      ctx.lineTo(release, baseline)
      ctx.stroke()
      if (end > release) {
        ctx.setLineDash([3, 3])
        ctx.beginPath()
        ctx.moveTo(release, baseline)
        ctx.lineTo(end, baseline)
        ctx.stroke()
        ctx.setLineDash([])
      }
    }
  }
}
