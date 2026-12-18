import {
  OrnamentSession,
  SILENCE_MS,
  timeline,
} from './ornament.mjs?v=3b7d0956f740'
const $ = (id) => document.getElementById(id)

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

  draw() {
    const { selected: take, pinned, recording, choices } = this.session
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
  }

  chart(notes, reference, hints) {
    const scroll = $('attackScroll')
    const svg = $('attackGraph')
    const count = Math.max(notes.length, reference.length)
    const width = Math.max(scroll.clientWidth, count * 10 + 48)
    $('attackArea').style.width = width + 'px'
    const { x, lanes, height, duration, points, pinned } = timeline(
      notes,
      reference,
      width
    )
    svg.setAttribute('height', height + 38)
    $('pitchTicks').setAttribute('height', height + 38)
    let html = ''
    let ticks = ''
    for (const [pitch, y] of lanes) {
      ticks += `<text x="36" y="${y + 4}" text-anchor="end">${this.name(
        pitch
      )}</text>`
      html += `<path d="M0 ${y}H${width}" stroke="var(--line)"/>`
    }
    $('pitchTicks').innerHTML = ticks
    const step =
      [10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000, 5000, 10000].find(
        (d) => x(d) - x(0) >= 70
      ) ?? 20000
    for (let t = 0; t <= duration; t += step) {
      html += `<path d="M${x(t)} ${height}v5" stroke="var(--muted)"/>
        <text class="timeTick" x="${x(t)}" y="${
        height + 22
      }" text-anchor="middle">${t}${t === 0 ? ' ms' : ''}</text>`
    }
    const trace = (series, cls) =>
      series.length > 1
        ? `<polyline class="${cls}" points="${series
            .map((p) => p.x + ',' + p.y)
            .join(' ')}"/>`
        : ''
    html += trace(pinned, 'pinnedLine')
    for (const p of pinned) {
      html += `<circle cx="${p.x}" cy="${p.y}" r="7" stroke="var(--sage)" fill="var(--surface)"/>`
    }
    html += trace(points, 'actualLine')
    points.forEach((p, i) => {
      const prev = points[i - 1]
      if (prev?.y === p.y)
        html += `<path class="repeat" d="M${prev.x} ${p.y}H${p.x}"/>`
      html += `<circle class="attack" cx="${p.x}" cy="${p.y}" r="5"/>`
    })
    for (const hint of hints) {
      const p = points[hint.index]
      html += `<circle cx="${p.x}" cy="${
        p.y
      }" r="9" stroke="var(--accent)" fill="transparent"><title>Possible missing ${this.name(
        hint.pitch
      )}</title></circle>`
    }
    svg.innerHTML = html
    svg.setAttribute(
      'aria-label',
      notes
        .map((n) => this.name(n.pitch) + ' at ' + Math.round(n.onset) + ' ms')
        .join(', ')
    )
    if (this.session.recording) {
      scroll.scrollLeft = Math.max(0, points.at(-1).x + 24 - scroll.clientWidth)
    } else if (this.lastTake !== this.session.selected) {
      scroll.scrollLeft = 0
    }
    this.lastTake = this.session.selected
  }
}
