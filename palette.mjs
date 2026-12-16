// Fixed across passages so the same strike always has the same color.
export const SOFT = 10
export const LOUD = 100
const stops = [
  [240, 201, 142],
  [214, 119, 79],
  [116, 41, 58],
]

const rgb = (channels) => 'rgb(' + channels.join(',') + ')'
export const velocityGradient =
  'linear-gradient(to right,' + stops.map(rgb).join(',') + ')'

// Precompute the small MIDI palette once, including contrasting number labels.
const ramp = Array.from({ length: LOUD - SOFT + 1 }, (_, index) => {
  const x = (index / (LOUD - SOFT)) * (stops.length - 1)
  const left = Math.min(Math.floor(x), stops.length - 2)
  const channels = stops[left].map((start, i) =>
    Math.round(start + (stops[left + 1][i] - start) * (x - left))
  )
  const [r, g, b] = channels.map((v) => ((v / 255 + 0.055) / 1.055) ** 2.4)
  const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b
  return { fill: rgb(channels), ink: luminance > 0.18 ? '#000' : '#fff' }
})

export function velocityColor(value) {
  return ramp[Math.min(LOUD, Math.max(SOFT, value)) - SOFT]
}
