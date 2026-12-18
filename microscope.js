import {
  OrnamentSession,
  SILENCE_MS,
  timeline,
  pitchWindow,
  pitchTraces,
  traceHints,
} from './ornament.mjs?v=7e01df9c7738'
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
    for (const button of $('focusModes').children) {
      button.onclick = () => {
        this.session.selected.focus = { mode: button.dataset.focus }
        this.draw()
      }
    }
    for (const control of [$('lowPitch'), $('highPitch')]) {
      control.onchange = () => {
        let low = Number($('lowPitch').value)
        let high = Number($('highPitch').value)
        // Moving one limit beyond the other selects a single pitch.
        if (low > high) low = high = Number(control.value)
        this.session.selected.focus = { mode: 'custom', low, high }
        this.draw()
      }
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
      $('takeHelp').textContent = 'Auto focuses on the busiest pitch range.'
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
    const reference = comparing ? pinned.notes : []
    const previous = recording && take === this.lastTake ? this.liveRange : null
    const view = pitchWindow(notes, reference, take.focus, previous)
    this.liveRange =
      recording && view.mode === 'auto' && notes.length >= 5
        ? { low: view.low, high: view.high }
        : null
    if (comparing && !view.reference.length)
      $('reference').textContent += ' outside range'
    this.drawFocus(view, notes.length - view.notes.length)
    this.chart(view, notes, reference)
  }

  drawFocus({ mode, pitches, low, high, split }, hidden) {
    for (const button of $('focusModes').children) {
      const choice = button.dataset.focus
      button.hidden =
        split === null && (choice === 'lower' || choice === 'upper')
      button.setAttribute('aria-pressed', String(mode === choice))
    }
    const key = pitches.join(',')
    for (const select of [$('lowPitch'), $('highPitch')]) {
      if (select.dataset.pitches !== key) {
        select.replaceChildren(
          ...pitches.map((p) => new Option(this.name(p), p))
        )
        select.dataset.pitches = key
      }
    }
    $('lowPitch').value = low
    $('highPitch').value = high
    $('hiddenNotes').textContent = hidden ? hidden + ' hidden' : ''
  }

  chart({ notes, reference, split }, allNotes, allReference) {
    const scroll = $('attackScroll')
    const svg = $('attackGraph')
    // Pitch zoom never stretches time or moves the horizontal scroll position.
    const count = Math.max(allNotes.length, allReference.length)
    const fullDuration = Math.max(
      allNotes.at(-1).onset,
      allReference.at(-1)?.onset ?? 0
    )
    const width = Math.max(scroll.clientWidth, count * 10 + 48)
    $('attackArea').style.width = width + 'px'
    const { x, lanes, height, duration, points, pinned } = timeline(
      notes,
      reference,
      width,
      fullDuration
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
    for (const group of pitchTraces(reference, split))
      html += trace(
        group.map((i) => pinned[i]),
        'pinnedLine'
      )
    for (const p of pinned) {
      html += `<circle cx="${p.x}" cy="${p.y}" r="7" stroke="var(--sage)" fill="var(--surface)"/>`
    }
    const hints = []
    for (const group of pitchTraces(notes, split)) {
      const series = group.map((i) => points[i])
      html += trace(series, 'actualLine')
      for (let i = 1; i < series.length; i++) {
        const p = series[i],
          prev = series[i - 1]
        if (prev.y === p.y)
          html += `<path class="repeat" d="M${prev.x} ${p.y}H${p.x}"/>`
      }
      if (!this.session.recording) hints.push(...traceHints(notes, group))
    }
    for (const p of points)
      html += `<circle class="attack" cx="${p.x}" cy="${p.y}" r="5"/>`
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
      scroll.scrollLeft = Math.max(
        0,
        x(allNotes.at(-1).onset) + 24 - scroll.clientWidth
      )
    } else if (this.lastTake !== this.session.selected) {
      scroll.scrollLeft = 0
    }
    this.lastTake = this.session.selected
  }
}
