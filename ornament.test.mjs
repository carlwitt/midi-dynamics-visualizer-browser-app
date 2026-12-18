import test from 'node:test'
import assert from 'node:assert/strict'
import {
  OrnamentSession,
  timeline,
  pitchWindow,
  pitchTraces,
  traceHints,
  possibleOmissions,
} from './ornament.mjs'
function play(session, pitches, gaps, start = 0) {
  let time = start
  pitches.forEach((p, i) => {
    if (i) time += gaps[i - 1]
    session.receive([144, p, 70 - i], time)
  })
  session.finish()
  return session.selected
}
test('only attacks affect timing, including simultaneous and fractional timestamps', () => {
  const s = new OrnamentSession()
  s.receive([144, 62, 81], 500)
  assert.equal(s.receive([128, 62, 55], 515), false)
  assert.equal(s.receive([144, 62, 0], 525), false)
  assert.equal(s.receive([176, 64, 127], 536), false)
  s.receive([144, 60, 55], 575.5)
  s.receive([144, 62, 60], 575.5)
  assert.deepEqual(
    s.selected.notes.map((n) => [n.gap, n.onset]),
    [
      [null, 0],
      [75.5, 75.5],
      [0, 75.5],
    ]
  )
})
test('1.5 second gap splits even when timer callbacks are delayed', () => {
  const s = new OrnamentSession()
  s.receive([144, 60, 77], 10)
  s.receive([144, 62, 60], 1509)
  s.receive([144, 60, 40], 3009)
  assert.equal(s.takes.length, 2)
  assert.equal(s.selected.notes[0].onset, 0)
  assert.equal(s.takes[1].notes[1].gap, 1499)
  s.finish()
  s.receive([144, 60, 84], 3010)
  assert.equal(s.takes.length, 3)
})
test('repeat plus a doubled local gap suggests a possible missing alternating attack', () => {
  const s = new OrnamentSession()
  const take = play(
    s,
    [62, 60, 62, 60, 60, 62, 59, 60],
    [116, 104, 93, 160, 70, 80, 96]
  )
  assert.deepEqual(possibleOmissions(take.notes), [{ index: 4, pitch: 62 }])
  assert.equal(take.notes.length, 8)
  assert.equal(take.notes[4].onset, 473)
})
test('a slow note, ordinary repeat, different channels or turn alone do not imply an omission', () => {
  const s = new OrnamentSession()
  for (const [keys, gaps] of [
    [
      [62, 60, 62, 60, 62],
      [80, 80, 160, 80],
    ],
    [
      [62, 60, 62, 62, 60],
      [80, 80, 80, 80],
    ],
    [
      [62, 60, 59, 59, 60],
      [80, 80, 160, 80],
    ],
    [
      [62, 60, 62, 59, 60],
      [100, 91, 82, 125],
    ],
  ])
    assert.deepEqual(possibleOmissions(play(s, keys, gaps).notes), [])
  s.receive([144, 60, 40], 0)
  s.receive([144, 62, 40], 80)
  s.receive([144, 60, 40], 160)
  s.receive([145, 60, 40], 320)
  s.finish()
  assert.deepEqual(possibleOmissions(s.selected.notes), [])
})
test('pin survives history rotation, old takes are selectable and retries follow the newest', () => {
  const s = new OrnamentSession()
  const first = play(s, [62, 60], [90])
  s.togglePin()
  for (let i = 0; i < 13; i++) play(s, [62, 60], [100 + i])
  assert.equal(s.takes.length, 11)
  assert.equal(s.pinned, first)
  s.select(first.id)
  assert.equal(s.selected, first)
  s.togglePin()
  assert.equal(s.pinned, null)
  s.receive([144, 62, 50], 5000)
  assert.equal(s.selected.id, 15)
  assert.equal(s.choices.length, 11)
})

test('a trill zigzags on two pitch rows, even with changing velocities', () => {
  const s = new OrnamentSession()
  const a = play(s, [60, 62, 60, 62], [120, 60, 0])
  const layout = timeline(a.notes, [], 648)
  const [p, q, r, t] = layout.points
  assert.equal(q.x - p.x, 2 * (r.x - q.x))
  assert.equal(t.x, r.x)
  assert.ok(p.y > q.y)
  assert.equal(p.y, r.y)
  assert.equal(q.y, t.y)
  assert.deepEqual([...layout.lanes.keys()], [62, 60])
})
test('pins use the same pitch and time axes, even with a missing note', () => {
  const s = new OrnamentSession()
  const a = play(s, [60, 62, 60], [80, 80])
  const b = play(s, [60, 60], [160])
  const layout = timeline(a.notes, b.notes, 340)
  assert.deepEqual(layout.points[2], layout.pinned[1])
  assert.equal(layout.pinned[0].y, layout.pinned[1].y)
  assert.ok(layout.points[1].y < layout.pinned[0].y)
})
test('pitch rows fit single pitches, accidentals and the full MIDI range', () => {
  for (const pitches of [
    [61],
    [58, 59, 60, 62],
    Array.from({ length: 128 }, (_, i) => i),
  ]) {
    const { lanes, height } = timeline(
      pitches.map((pitch) => ({ pitch, onset: 0 })),
      [],
      400
    )
    assert.equal(lanes.size, pitches.length)
    let prev = height + 10
    for (const pitch of pitches) {
      const y = lanes.get(pitch)
      assert.ok(y >= 10 && y <= height - 10 && prev - y >= 20)
      prev = y
    }
  }
})

const phrase = (pitches) =>
  pitches.map((pitch, i) => ({ pitch, onset: i * 80, channel: 0 }))

test('auto finds the narrowest interval containing 80% of attacks in either hand', () => {
  for (const melody of [
    [38, 45],
    [77, 85],
    [38, 85],
  ]) {
    const notes = phrase([melody[0], 60, 62, 60, 62, melody[1], 60, 62, 60, 62])
    const view = pitchWindow(notes)
    assert.deepEqual([view.low, view.high], [60, 62])
    assert.equal(view.notes.length, 8)
    assert.equal(view.notes[0].onset, 80)
    assert.deepEqual(pitchWindow(notes, [], { mode: 'all' }).notes, notes)
  }
})
test('an isolated ornament keeps its neighboring turn and short takes stay intact', () => {
  for (const pitches of [
    [48, 72, 74, 72],
    [60, 62, 60, 62, 59, 62, 60, 62, 60, 62],
  ]) {
    const notes = phrase(pitches)
    assert.deepEqual(pitchWindow(notes).notes, notes)
  }
})
test('a 3:1 passage keeps both lines independent inside the 80% window', () => {
  const notes = phrase([72, 74, 72, 46, 74, 72, 74, 43, 72, 74, 72, 45])
  const view = pitchWindow(notes)
  assert.deepEqual([view.low, view.high], [46, 74])
  assert.equal(view.notes.length, 10)
  const [bass, trill] = pitchTraces(view.notes, view.split)
  assert.deepEqual(bass, [3])
  assert.deepEqual(
    trill.map((i) => view.notes[i].pitch),
    [72, 74, 72, 74, 72, 74, 72, 74, 72]
  )
  assert.deepEqual(
    pitchWindow(notes, [], { mode: 'lower' }).notes.map((n) => n.pitch),
    [46, 43, 45]
  )
  assert.equal(pitchWindow(notes, [], { mode: 'upper' }).notes.length, 9)
})
test('manual zoom shares the original clock and pitch filter with a pin', () => {
  const notes = phrase([40, 60, 62, 60, 44, 62, 60, 62, 42])
  const pin = phrase([43, 60, 62, 60, 45, 62, 60, 62, 48])
  const view = pitchWindow(notes, pin, { mode: 'custom', low: 60, high: 62 })
  const zoom = timeline(view.notes, view.reference, 500, notes.at(-1).onset)
  const full = timeline(notes, pin, 500)
  assert.equal(zoom.duration, full.duration)
  assert.deepEqual(zoom.points, zoom.pinned)
  assert.equal(zoom.points[0].x, full.points[1].x)
  assert.equal(zoom.points.at(-1).x, full.points.at(-2).x)
  assert.deepEqual([...zoom.lanes.keys()], [62, 60])
  assert.equal(
    pitchWindow(notes, pin, { mode: 'custom', low: 60, high: 60 }).notes.length,
    3
  )
})
test('an interleaved accompaniment neither masks nor invents omission hints', () => {
  const notes = phrase([62, 60, 62, 60, 40, 60, 62, 60, 62, 60])
  const view = pitchWindow(notes)
  const [trill] = pitchTraces(view.notes, view.split)
  assert.deepEqual(traceHints(view.notes, trill), [{ index: 4, pitch: 62 }])
  const [, upper] = pitchTraces(notes, view.split)
  assert.deepEqual(traceHints(notes, upper), [{ index: 5, pitch: 62 }])
  notes[4].onset = notes[5].onset = notes[3].onset + 80
  assert.deepEqual(traceHints(notes, upper), [])
})

test('live focus tolerates one incoming melody note, then settles to the exact 80% range', () => {
  const notes = phrase([40, 72, 74, 72, 74, 42])
  const first = pitchWindow(notes.slice(0, 5))
  const live = pitchWindow(notes, [], undefined, first)
  assert.deepEqual([live.low, live.high], [72, 74])
  const finished = pitchWindow(notes)
  assert.deepEqual([finished.low, finished.high], [42, 74])
  const wider = pitchWindow(
    phrase([40, 72, 74, 72, 74, 42, 44]),
    [],
    undefined,
    live
  )
  assert.equal(wider.low, 42)
})
