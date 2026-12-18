import {
  OrnamentSession,
  SILENCE_MS,
  localTrend,
  timeline,
} from './ornament.mjs?v=c721df2d7831'
import { velocityColor } from './palette.mjs?v=eb040094f016'

const $ = (id) => document.getElementById(id)
const ms = (n) => (n == null ? '—' : Number(n.toFixed(1)) + ' ms')

export class Microscope {
  session = new OrnamentSession()
  constructor(name) {
    this.name = name
    $('takes').onchange = () => {
      this.session.select(Number($('takes').value))
      this.draw()
    }
    $('pinTake').onclick = () => {
      this.session.togglePin()
      this.draw()
    }
    $('clearTakes').onclick = () => {
      clearTimeout(this.timer)
      this.session = new OrnamentSession()
      this.draw()
    }
    $('previousTake').onclick = () => this.browse(1)
    $('nextTake').onclick = () => this.browse(-1)
    document.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
      if (
        $('ornamentPlot').hidden ||
        !this.session.selected ||
        e.defaultPrevented ||
        e.altKey ||
        e.ctrlKey ||
        e.metaKey ||
        e.shiftKey ||
        e.target.isContentEditable ||
        e.target.matches?.('input, textarea, select:not(#takes)')
      )
        return
      e.preventDefault()
      this.browse(e.key === 'ArrowLeft' ? 1 : -1)
    })
    $('attackGraph').onclick = (e) => {
      const rect = e.currentTarget.getBoundingClientRect()
      const label = e.target.closest('[data-index]')
      if (label) return this.inspect(Number(label.dataset.index))
      const x = e.clientX - rect.left,
        y = e.clientY - rect.top
      let nearest = 0,
        distance = Infinity
      this.points.forEach((point, i) => {
        const d = Math.hypot(point.x - x, point.y - y)
        if (d < distance) {
          nearest = i
          distance = d
        }
      })
      this.inspect(nearest)
    }
    $('attackScroll').onkeydown = (e) => {
      if (!['ArrowUp', 'ArrowDown'].includes(e.key)) return
      e.preventDefault()
      this.inspect(this.session.index + (e.key === 'ArrowUp' ? -1 : 1))
    }
    new ResizeObserver(() => {
      if (!$('ornamentPlot').hidden && this.session.selected) this.draw()
    }).observe($('attackScroll'))
  }

  receive(data, time) {
    if (!this.session.receive(data, time)) return
    clearTimeout(this.timer)
    this.timer = setTimeout(() => this.finish(), SILENCE_MS)
    // Render one frame for all attacks in a Bluetooth packet.
    if (!this.frame)
      this.frame = requestAnimationFrame(() => {
        this.frame = 0
        if (!$('ornamentPlot').hidden) this.draw()
      })
  }
  finish() {
    clearTimeout(this.timer)
    if (!this.session.recording) return
    this.session.finish()
    this.draw()
  }
  // The take picker lists newest first, so older takes have higher indices.
  browse(offset) {
    const { choices, selected, recording } = this.session
    const target = choices[choices.indexOf(selected) + offset]
    if (recording || !target) return
    this.session.select(target.id)
    this.draw()
  }
  inspect(index) {
    const take = this.session.selected
    if (!take?.notes[index]) return
    this.session.index = index
    this.draw()
  }

  draw() {
    const { selected: take, pinned, recording, choices, index } = this.session
    const comparing = pinned && pinned !== take
    $('captureStatus').textContent = recording
      ? 'Listening…'
      : take
      ? 'Captured'
      : 'Ready'
    $('ornamentEmpty').hidden = !!take
    $('takeReview').hidden = !take
    $('clearTakes').disabled = !take
    $('takeActions').hidden = !take
    if (!take) {
      $('takeHelp').textContent = 'Only note starts are measured.'
      $('attackGraph').replaceChildren()
      $('takes').replaceChildren()
      return
    }
    const notes = take.notes
    $('previousTake').disabled = recording || take === choices.at(-1)
    $('nextTake').disabled = recording || take === choices[0]
    $('takes').disabled = recording
    $('takes').replaceChildren(
      ...choices.map(
        (t) =>
          new Option('Take ' + t.id + (t === pinned ? ' · pinned' : ''), t.id)
      )
    )
    $('takes').value = take.id
    $('pinTake').disabled = recording || notes.length < 2
    $('pinTake').textContent =
      pinned === take ? 'Unpin' : comparing ? 'Replace pin' : 'Pin take'
    $('pinTake').setAttribute('aria-pressed', String(pinned === take))
    $('reference').hidden = !comparing
    $('reference').textContent = comparing ? 'Take ' + pinned.id : ''
    $('takeHelp').textContent = comparing
      ? 'Both takes start at 0 ms.'
      : pinned
      ? 'Play again to compare with this take.'
      : 'Pin a take to compare with your next attempt.'
    this.chart(notes, comparing ? pinned.notes : [], take.hints)
    const n = notes[index]
    const nearby = localTrend(notes)[index]
    $('attackDetail').innerHTML =
      `<b>${this.name(n.pitch)}</b>
      <span>Velocity <b>${n.velocity}</b></span>
      <span>Onset ${ms(n.onset)}</span>` +
      (index ? `<span>Gap ${ms(n.gap)}</span>` : '') +
      (nearby != null
        ? `<span title="Weighted average of three neighboring gaps">Local trend ${ms(
            nearby
          )}</span>`
        : '')

    $('omissions').replaceChildren(
      ...take.hints.map((h) => {
        const button = document.createElement('button')
        button.textContent = `Possible missing ${this.name(
          h.pitch
        )} between repeated ${this.name(notes[h.index].pitch)} notes`
        button.onclick = () => this.inspect(h.index)
        return button
      })
    )
  }

  chart(notes, reference, hints) {
    const scroll = $('attackScroll')
    const svg = $('attackGraph')
    const selected = this.session.index
    const count = Math.max(notes.length, reference.length)
    const width = Math.max(scroll.clientWidth, count * 30 + 10)
    $('attackArea').style.width = width + 'px'
    const { x, y, low, high, duration, points, pinned } = timeline(
      notes,
      reference,
      width
    )
    this.points = points
    let html = ''
    let ticks = ''
    const interval = high - low > 70 ? 20 : 10
    for (
      let v = Math.ceil(low / interval) * interval;
      v <= Math.min(high, 127);
      v += interval
    ) {
      ticks += `<text x="24" y="${y(v) + 4}" text-anchor="end">${v}</text>`
      html += `<path d="M0 ${y(v)}H${width}" stroke="var(--line)"/>`
    }
    $('velocityTicks').innerHTML = ticks
    const step =
      [10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000, 5000, 10000].find(
        (d) => x(d) - x(0) >= 60
      ) ?? 20000
    for (let t = 0; t <= duration; t += step) {
      html += `<path d="M${x(t)} 280v5" stroke="var(--muted)"/>
        <text class="timeTick" x="${x(t)}" y="302" text-anchor="middle">${t}${
        t === 0 ? ' ms' : ''
      }</text>`
    }
    const trace = (series, cls) =>
      series.length > 1
        ? `<polyline class="${cls}" points="${series
            .map((p) => p.x + ',' + p.y)
            .join(' ')}"/>`
        : ''
    html += trace(pinned, 'pinnedLine')
    for (const p of pinned) {
      html += `<circle cx="${p.x}" cy="${p.y}" r="6.5" stroke="var(--sage)" fill="var(--surface)"/>`
    }
    const focus = points[selected]
    html += `<path d="M${focus.x} ${focus.y}V280" stroke="var(--accent)" stroke-opacity=".5" stroke-dasharray="3 4"/>`
    html += trace(points, 'actualLine')
    points.forEach((p, i) => {
      const color = velocityColor(notes[i].velocity).fill
      const ring = i === selected || hints.some((h) => h.index === i)
      if (ring)
        html += `<circle cx="${p.x}" cy="${p.y}" r="9" stroke="var(--accent)" fill="none"/>`
      html += `<circle data-index="${i}" cx="${p.x}" cy="${p.y}" r="5" fill="${color}" stroke="#774732" stroke-width=".7"/>`
    })

    // Move labels, never measured points. Give the selected note first choice.
    const labels = []
    const order = [
      selected,
      ...points.map((_, i) => i).filter((i) => i !== selected),
    ]
    for (const i of order) {
      const p = points[i]
      const pitch = this.name(notes[i].pitch)
      const half = pitch.length * 4 + 3
      const side = [points[i - 1], points[i + 1]].some((q) => q && q.y < p.y)
        ? 1
        : -1
      let cy
      for (const delta of [17, -17, 34, -34, 51, -51, 68, -68]) {
        const trial = p.y + side * delta
        if (trial < 9 || trial > 275) continue
        if (
          points.some(
            (q) => Math.abs(p.x - q.x) < half + 5 && Math.abs(trial - q.y) < 13
          )
        )
          continue
        if (
          labels.some(
            (q) =>
              Math.abs(p.x - q.x) < half + q.half && Math.abs(trial - q.y) < 16
          )
        )
          continue
        cy = trial
        break
      }
      if (cy == null) continue
      labels.push({ x: p.x, y: cy, half })
      if (Math.abs(cy - p.y) > 20) {
        const sign = Math.sign(cy - p.y)
        html += `<path d="M${p.x} ${p.y + sign * 10}V${
          cy - sign * 8
        }" stroke="var(--line)"/>`
      }
      html += `<text class="pitchLabel" data-index="${i}" x="${p.x}" y="${
        cy + 4
      }" text-anchor="middle" font-weight="${
        i === selected ? 700 : 500
      }">${pitch}</text>`
    }
    svg.innerHTML = html
    svg.setAttribute(
      'aria-label',
      notes
        .map(
          (n) =>
            this.name(n.pitch) +
            ', onset ' +
            ms(n.onset) +
            ', velocity ' +
            n.velocity
        )
        .join('. ')
    )
    if (focus.x - 20 < scroll.scrollLeft) scroll.scrollLeft = focus.x - 20
    if (focus.x + 20 > scroll.scrollLeft + scroll.clientWidth)
      scroll.scrollLeft = focus.x + 20 - scroll.clientWidth
  }
}
