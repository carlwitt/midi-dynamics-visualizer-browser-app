import test from 'node:test'
import assert from 'node:assert/strict'
import { OrnamentSession, localTrend, gapScale } from './ornament.mjs'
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
test('400 ms gap splits even when timer callbacks are delayed', () => {
  const s = new OrnamentSession()
  s.receive([144, 60, 77], 10)
  s.receive([144, 62, 60], 409)
  s.receive([144, 60, 40], 809)
  assert.equal(s.takes.length, 2)
  assert.equal(s.selected.notes[0].onset, 0)
  assert.equal(s.takes[1].notes[1].gap, 399)
  s.finish()
  s.receive([144, 60, 84], 810)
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

test('gap scale includes both takes and magnifies rapid changes without amplifying tiny fluctuations', () => {
  const s = new OrnamentSession()
  const a = play(s, [60, 62, 60], [55, 60])
  const b = play(s, [60, 62, 60], [0, 185])
  const [min, max] = gapScale(a.notes, [])
  assert.equal(max - min, 60)
  assert.ok(min < 55 && max > 60)
  const [low, high] = gapScale(a.notes, b.notes)
  assert.equal(low, 0)
  assert.ok(high >= 185)
})
