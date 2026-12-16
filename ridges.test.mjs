import { test } from 'node:test'
import assert from 'node:assert/strict'
import { peakHeight, profile } from './ridges.mjs'

test('peak heights distinguish velocities within the 10–100 range', () => {
  for (const gap of [6, 16, 24]) {
    assert.equal(peakHeight(1, gap), peakHeight(10, gap))
    assert.equal(peakHeight(127, gap), peakHeight(100, gap))
    for (let v = 11; v <= 100; v++)
      assert.ok(peakHeight(v, gap) > peakHeight(v - 1, gap))
  }
})

test('each strike reaches its maximum at the attack and ends at release', () => {
  for (const duration of [2, 150, 1000, 6200]) {
    assert.equal(profile(0, duration, 12), 1)
    assert.equal(profile(-150, duration, 12), 0)
    assert.equal(profile(duration, duration, 12), 0)
    assert.equal(profile(duration + 1, duration, 12), 0)
    for (let t = -145; t < duration; t++) {
      if (t === 0) continue
      const value = profile(t, duration, 12)
      assert.ok(value >= 0 && value < 1)
      assert.equal(value, profile(t, duration, 12))
    }
  }
})
