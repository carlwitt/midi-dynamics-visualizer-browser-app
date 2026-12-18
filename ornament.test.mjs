import test from 'node:test'
import assert from 'node:assert/strict'
import {
  OrnamentSession,
  localTrend,
  velocityScale,
  timeline,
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
    s.selected.notes.map((n) => [n.gap, n.onset, n.velocity]),
    [
      [null, 0, 81],
      [75.5, 75.5, 55],
      [0, 75.5, 60],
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
  assert.deepEqual(take.hints, [{ index: 4, pitch: 62 }])
  assert.equal(s.index, 4)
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
    assert.deepEqual(play(s, keys, gaps).hints, [])
  s.receive([144, 60, 40], 0)
  s.receive([144, 62, 40], 80)
  s.receive([144, 60, 40], 160)
  s.receive([145, 60, 40], 320)
  s.finish()
  assert.deepEqual(s.selected.hints, [])
})
test('the optional trend preserves linear acceleration and the original measurements', () => {
  const s = new OrnamentSession()
  const take = play(s, [62, 60, 62, 60, 62], [120, 110, 100, 90])
  assert.deepEqual(localTrend(take.notes), [null, null, 110, 100, null])
  assert.deepEqual(
    take.notes.map((n) => n.gap),
    [null, 120, 110, 100, 90]
  )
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

test('microscope positions reflect true onsets and velocity, including coincidences', () => {
  const s = new OrnamentSession()
  const a = play(s, [60, 62, 60, 62], [120, 60, 0])
  const layout = timeline(a.notes, [], 640)
  const [p, q, r, t] = layout.points
  assert.equal(q.x - p.x, 2 * (r.x - q.x))
  assert.equal(t.x, r.x)
  assert.ok(p.y < q.y)
  assert.equal(layout.high - layout.low, 40)
})
test('pins use the same time and velocity axes even with a missing note', () => {
  const s = new OrnamentSession()
  const a = play(s, [60, 62, 60], [80, 80])
  const b = play(s, [60, 60], [160])
  b.notes[1].velocity = a.notes[2].velocity
  const layout = timeline(a.notes, b.notes, 340)
  assert.deepEqual(layout.points[2], layout.pinned[1])
  const [low, high] = velocityScale([{ velocity: 1 }], [{ velocity: 127 }])
  assert.ok(low <= 1 && high >= 127)
})
