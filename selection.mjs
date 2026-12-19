// Snap in chart pixels and store real onsets across zoom and resize.
export function nearestOnset(notes, x, pixel) {
  return notes.reduce((nearest, n) =>
    Math.abs(x(n.onset) - pixel) < Math.abs(x(nearest.onset) - pixel)
      ? n
      : nearest
  ).onset
}

export function playbackNotes(notes, region) {
  if (!region) return notes
  const { start, end } = region
  const selected = notes.filter((n) => n.onset >= start && n.onset <= end)
  const next = notes.find((n) => n.onset > end)
  if (!next) return selected
  return selected.map((n) => ({
    ...n,
    duration: Math.min(n.duration ?? 150, next.onset - n.onset),
  }))
}
