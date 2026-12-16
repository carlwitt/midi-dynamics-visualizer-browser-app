import test from 'node:test'
import assert from 'node:assert/strict'
import { velocityColor } from './palette.mjs'

test('colors saturate at 10 and 100 and distinguish every velocity between them', () => {
  assert.deepEqual(velocityColor(1), velocityColor(10))
  assert.deepEqual(velocityColor(127), velocityColor(100))
  const fills = Array.from({ length: 91 }, (_, i) => velocityColor(i + 10).fill)
  assert.equal(new Set(fills).size, 91)
})

test('higher velocities are darker with legible labels across the ramp', () => {
  let previous = 1
  for (let v = 10; v <= 100; v++) {
    const { fill, ink } = velocityColor(v)
    const [r, g, b] = fill
      .match(/\d+/g)
      .map((c) => ((Number(c) / 255 + 0.055) / 1.055) ** 2.4)
    const light = 0.2126 * r + 0.7152 * g + 0.0722 * b
    assert.ok(light < previous)
    previous = light
    const contrast =
      ink === '#fff' ? 1.05 / (light + 0.05) : (light + 0.05) / 0.05
    assert.ok(contrast >= 4.5, 'low contrast at velocity ' + v)
  }
})
