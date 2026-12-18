// Look for the largest gap of at least five semitones in the played pitches.
export function registerSplit(notes) {
  const pitches = [...new Set(notes.map((n) => n.pitch))].sort((a, b) => a - b)
  let split = null
  let widest = 4
  for (let i = 1; i < pitches.length; i++) {
    const gap = pitches[i] - pitches[i - 1]
    if (gap > widest) {
      widest = gap
      split = (pitches[i] + pitches[i - 1]) / 2
    }
  }
  return split
}

// Keep indices in attack order within each register. A pinned comparison
// must respect its own register boundary as well as the active chart's.
export function pitchTraces(notes, split, pinSplit = null) {
  const groups = [[], [], []]
  notes.forEach((note, i) => {
    const upper = split !== null && note.pitch > split
    const pinUpper = pinSplit !== null && note.pitch > pinSplit
    groups[Number(upper) + Number(pinUpper)].push(i)
  })
  return groups.filter((group) => group.length)
}
