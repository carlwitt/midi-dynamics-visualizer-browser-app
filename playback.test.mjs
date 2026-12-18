import test from 'node:test'
import assert from 'node:assert/strict'
import { TakePlayer } from './playback.mjs'

// Control the Web Audio clock without a browser or wall-clock sleeps.
function fixture(t) {
  const saved = [
    globalThis.requestAnimationFrame,
    globalThis.cancelAnimationFrame,
  ]
  globalThis.requestAnimationFrame = () => 1
  globalThis.cancelAnimationFrame = () => {}
  const player = new TakePlayer(
    () => {},
    () => {}
  )
  t.after(() => {
    clearTimeout(player.idleTimer)
    ;[globalThis.requestAnimationFrame, globalThis.cancelAnimationFrame] = saved
  })
  const audio = {
    currentTime: 0,
    resume: async () => {},
    suspend: async () => {},
    createGain() {
      return {
        connect: (dest) => dest,
        gain: {
          setValueAtTime() {},
          linearRampToValueAtTime() {},
          exponentialRampToValueAtTime() {},
          setTargetAtTime() {},
          cancelScheduledValues() {},
        },
      }
    },
    createOscillator() {
      return {
        frequency: {},
        setPeriodicWave() {},
        connect: (dest) => dest,
        start(at) {
          this.started = at
        },
        stop(at) {
          this.stopped = at
        },
      }
    },
  }
  player.context = audio
  return { player, audio }
}
const strike = (onset, pitch = 69) => ({
  onset,
  pitch,
  velocity: 60,
  duration: 100,
})
const near = (a, b) => assert.ok(Math.abs(a - b) < 0.00001, `${a} vs ${b}`)

test('at half speed, simultaneous pitches stay aligned and holds and gaps double', (t) => {
  const { player, audio } = fixture(t)
  player.toggle([strike(600), strike(600, 81), strike(680)])
  const first = player.voices.get(0)
  const second = player.voices.get(1)
  near(first.start, 0.03)
  near(first.release - first.start, 0.2)
  near(second.start, first.start)
  near(first.osc.frequency.value, 440)
  near(second.osc.frequency.value, 880)
  audio.currentTime = 0.1
  player.tick()
  near(player.voices.get(2).start - first.start, 0.16)
  audio.currentTime = 0.6
  player.tick()
  assert.equal(player.state, 'idle')
  assert.equal(player.voices.size, 0)
})
test('a live speed change keeps the playhead and ringing note, rescheduling future starts', (t) => {
  const { player, audio } = fixture(t)
  player.toggle([strike(0), strike(60), strike(120)])
  const first = player.voices.get(0),
    future = player.voices.get(1)
  audio.currentTime = 0.09
  near(player.position, 30)
  player.setSpeed(1)
  near(player.position, 30)
  assert.equal(player.voices.get(0), first)
  near(first.release, 0.16)
  near(future.osc.stopped, 0.09)
  near(player.voices.get(1).start, 0.12)
  near(player.voices.get(2).start, 0.18)
  player.toggle([])
  assert.equal(player.state, 'paused')
  player.setSpeed(0.1)
  near(player.position, 30)
  player.toggle([strike(0)])
  assert.equal(player.state, 'playing')
  near(first.release, 0.79)
  player.stop()
  assert.equal(player.state, 'idle')
  assert.equal(player.voices.size, 0)
})

test('stop cancels the next attack even when it falls inside the fade', (t) => {
  const { player, audio } = fixture(t)
  player.toggle([strike(0), strike(60)])
  const current = player.voices.get(0)
  const pending = player.voices.get(1)
  audio.currentTime = pending.start - 0.005
  player.stop()
  near(pending.osc.stopped, audio.currentTime)
  assert.ok(current.osc.stopped > audio.currentTime)
  assert.equal(player.state, 'idle')
})
