import {
  OrnamentSession,
  SILENCE_MS,
  timeline,
  timeWindow,
  pitchWindow,
  pitchTraces,
  traceHints,
} from './ornament.mjs?v=b0c16b1917d9'
import { MidiPlayer } from './midi-playback.mjs?v=d8f3955cd0f2'
import { playbackNotes, nearestOnset } from './selection.mjs?v=765c331fe17b'
import { TakePlayer } from './playback.mjs?v=f36d48a08132'
import { dotColor } from './palette.mjs?v=6f50af3a002b'
const $ = (id) => document.getElementById(id)

// Use one dot size across the chart so it never implies velocity.
function markerRadius(points, groups) {
  const last = new Map()
  const spacing = []
  let limit = 5
  for (const group of groups) {
    let previousY
    for (const index of group) {
      const { x, y } = points[index]
      const gap = x - (last.get(y) ?? x)
      if (gap > 0) {
        spacing.push(gap)
        // Leave room for a rightward stem even for an isolated repeat.
        if (previousY === y) limit = Math.min(limit, gap / 2 - 3)
      }
      last.set(y, x)
      previousY = y
    }
  }
  if (!spacing.length) return 5
  spacing.sort((a, b) => a - b)
  const typical = spacing[Math.floor(spacing.length / 10)]
  return Math.max(2.5, Math.min(limit, Math.max(3, typical / 3)))
}

// Point halfway toward the next pitch in this register, or halfway
// across the time gap when the same key is struck again.
function stems(points, indices, cls) {
  let html = ''
  for (let i = 1; i < indices.length; i++) {
    const { x, y } = points[indices[i - 1]]
    const next = points[indices[i]]
    if (next.x === x) continue
    const tipX = next.y === y ? (x + next.x) / 2 : x
    const tipY = (y + next.y) / 2
    html += `<line class="${cls}" x1="${x}" y1="${y}" x2="${tipX}" y2="${tipY}"/>`
  }
  return html
}

export class Microscope {
  session = new OrnamentSession()
  constructor(name) {
    this.name = name
    this.onState = (state) => this.showPlayer(state)
    this.onPosition = (position) => this.movePlayhead(position)
    this.audio = new TakePlayer(this.onState, this.onPosition)
    this.player = this.audio
    $('playOutput').onchange = () => {
      this.outputChoice = $('playOutput').value
      this.useOutput(this.outputs?.find((p) => p.id === this.outputChoice))
    }
    $('playTake').onclick = () => this.player.toggle(this.playNotes)
    this.bindSelection()
    window.addEventListener('pagehide', () => this.player.stop())
    $('stopTake').onclick = () => this.player.stop()
    $('playSpeed').oninput = () => {
      const percent = $('playSpeed').value
      $('speedValue').value = percent + '%'
      $('playSpeed').setAttribute('aria-valuetext', percent + '%')
      this.player.setSpeed(Number(percent) / 100)
    }
    $('playSpeed').oninput()
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.player.stop()
    })
    for (const velocity of [10, 18, 32, 56, 100]) {
      const sample = document.createElement('span')
      sample.style.backgroundColor = dotColor(velocity)
      $('dotSamples').append(sample)
    }
    $('takes').onchange = () => {
      this.session.select(Number($('takes').value))
      this.draw()
    }
    $('pinTake').onclick = () => {
      this.session.togglePin()
      this.draw()
    }
    $('clearTakes').onclick = () => {
      this.player.stop()
      this.visibleNotes = []
      this.chartNotes = []
      this.playNotes = []
      this.drag = null
      this.lastTake = null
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
      if (
        $('ornamentPlot').hidden ||
        !this.session.selected ||
        e.defaultPrevented ||
        e.altKey ||
        e.ctrlKey ||
        e.metaKey ||
        e.shiftKey ||
        e.target.isContentEditable ||
        e.target.matches?.('textarea, input:not([type="range"])')
      )
        return
      if (e.code === 'Space' || e.key === ' ') {
        if (
          this.session.recording ||
          $('playTake').disabled ||
          e.target.matches?.('select, summary') ||
          e.target.closest?.('header, .connection')
        )
          return
        e.preventDefault()
        if (!e.repeat) $('playTake').click()
        return
      }
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
      if (e.target.matches?.('input, select:not(#takes)')) return
      e.preventDefault()
      this.browse(e.key === 'ArrowLeft' ? 1 : -1)
    })
    new ResizeObserver(() => {
      if (!$('ornamentPlot').hidden && this.session.selected) this.draw()
    }).observe($('attackScroll'))
  }

  bindSelection() {
    const graph = $('attackGraph')
    const scroll = $('attackScroll')
    const at = (clientX) =>
      nearestOnset(
        this.chartNotes,
        this.timeX,
        clientX - graph.getBoundingClientRect().left
      )
    $('zoomSelection').onclick = () => {
      const take = this.session.selected
      if (!take?.region || this.session.recording) return
      take.zoom = take.zoom ? null : take.region
      this.draw()
      if (!take.zoom) {
        const center = (take.region.start + take.region.end) / 2
        scroll.scrollLeft = this.timeX(center) - scroll.clientWidth / 2
      }
      scroll.focus({ preventScroll: true })
    }
    const clear = () => {
      if (!this.session.selected?.region) return
      this.player.stop()
      this.session.selected.region = null
      this.session.selected.zoom = null
      this.draw()
    }
    $('clearRegion').onclick = clear
    const select = (a, b) => {
      this.session.selected.region = {
        start: Math.min(a, b),
        end: Math.max(a, b),
      }
      this.updateSelection()
    }
    graph.onpointerdown = (e) => {
      if (
        !e.isPrimary ||
        e.button !== 0 ||
        this.session.recording ||
        !this.chartNotes.length
      )
        return
      e.preventDefault()
      this.player.stop()
      scroll.focus({ preventScroll: true })
      graph.setPointerCapture(e.pointerId)
      const take = this.session.selected
      const start =
        e.shiftKey && take.region ? take.region.start : at(e.clientX)
      this.drag = { id: e.pointerId, start, take, original: take.region }
      select(start, at(e.clientX))
    }
    const move = (e) => {
      if (
        !this.drag ||
        this.drag.id !== e.pointerId ||
        this.drag.take !== this.session.selected
      )
        return
      cancelAnimationFrame(this.panFrame)
      const box = scroll.getBoundingClientRect()
      const before = scroll.scrollLeft
      if (e.clientX < box.left + 8) scroll.scrollLeft -= 7
      if (e.clientX > box.right - 8) scroll.scrollLeft += 7
      select(this.drag.start, at(e.clientX))
      if (scroll.scrollLeft !== before)
        this.panFrame = requestAnimationFrame(() => move(e))
    }
    graph.onpointermove = move
    graph.onpointerup = (e) => {
      move(e)
      this.drag = null
    }
    graph.onpointercancel = () => {
      if (!this.drag) return
      this.drag.take.region = this.drag.original
      this.drag = null
      this.updateSelection()
    }
    scroll.onkeydown = (e) => {
      const take = this.session.selected
      if (!take || this.session.recording) return
      if (e.key === 'Escape') return clear()
      if (!this.chartNotes.length) return
      if (!e.shiftKey || !['ArrowLeft', 'ArrowRight'].includes(e.key)) return
      e.preventDefault()
      this.player.stop()
      const times = [...new Set(this.chartNotes.map((n) => n.onset))]
      const right = e.key === 'ArrowRight'
      const edge = right ? times[0] : times.at(-1)
      const start = take.region?.start ?? edge
      const end = take.region?.end ?? edge
      if (right) select(start, times.find((t) => t > end) ?? end)
      else select(times.findLast((t) => t < start) ?? start, end)
      const x = this.timeX(right ? take.region.end : take.region.start)
      if (x < scroll.scrollLeft || x > scroll.scrollLeft + scroll.clientWidth)
        scroll.scrollLeft = x - scroll.clientWidth / 2
    }
  }

  updateSelection() {
    const take = this.session.selected
    const region = take.region
    const overlay = $('playRegion')
    this.playNotes = playbackNotes(this.visibleNotes, region)
    if (this.player.state === 'idle')
      $('playTake').title = region
        ? 'Play selection (Space)'
        : 'Play visible notes (Space)'
    $('playTake').disabled = this.session.recording || !this.playNotes.length
    const zoom = $('zoomSelection')
    zoom.textContent = take.zoom ? 'Show full take' : 'Zoom to selection'
    zoom.disabled =
      !take.zoom &&
      (!region || region.start === region.end || !this.playNotes.length)
    $('clearRegion').hidden = !region
    overlay.hidden = !region || take.zoom === region
    if (region) {
      const x = this.timeX(region.start)
      overlay.style.left = x - 7 + 'px'
      overlay.style.width = this.timeX(region.end) - x + 14 + 'px'
      $('playScope').textContent = this.playNotes.length
        ? ''
        : 'No visible notes in selection'
    } else {
      $('playScope').textContent =
        this.visibleNotes.length < take.notes.length ? 'Visible notes only' : ''
    }
  }

  setOutputs(outputs, inputName) {
    this.outputs = outputs
    const select = $('playOutput')
    const match = outputs.find((p) => p.name === inputName)
    const preferred =
      this.outputChoice === undefined
        ? match ?? (outputs.length === 1 ? outputs[0] : null)
        : outputs.find((p) => p.id === this.outputChoice)
    select.replaceChildren(
      new Option('Browser audio', ''),
      ...outputs.map((p) => new Option(p.name || p.id, p.id))
    )
    select.value = preferred?.id ?? ''
    this.useOutput(preferred)
  }

  useOutput(port) {
    if ((port ?? null) === (this.player.port ?? null)) return
    this.player.stop()
    if (this.player.port) this.player.onState = () => {}
    this.player = port
      ? new MidiPlayer(port, this.onState, this.onPosition)
      : this.audio
    this.player.setSpeed(Number($('playSpeed').value) / 100)
    this.showPlayer('idle')
  }

  showPlayer(state) {
    const playing = state === 'playing'
    const label = playing ? 'Pause' : state === 'paused' ? 'Resume' : 'Play'
    $('playTake').querySelector('span').textContent = label
    $('playTake').title =
      label +
      (this.session.selected?.region ? ' selection' : ' visible notes') +
      ' (Space)'
    $('playTake')
      .querySelector('path')
      .setAttribute(
        'd',
        playing ? 'M1 1H5V13H1ZM7 1H11V13H7Z' : 'M1 1L11 7L1 13Z'
      )
    $('stopTake').disabled = !playing && state !== 'paused'
    $('playError').textContent = this.player.port
      ? 'MIDI send failed. Check the output or choose browser audio.'
      : 'Audio unavailable. Check your browser’s sound settings.'
    $('playError').hidden = state !== 'error'
  }

  movePlayhead(position) {
    this.position = position
    const head = $('playhead')
    head.hidden = position == null
    if (head.hidden) return
    const left = this.timeX(position)
    head.style.transform = 'translateX(' + left + 'px)'
    const scroll = $('attackScroll')
    if (
      left < scroll.scrollLeft + 12 ||
      left > scroll.scrollLeft + scroll.clientWidth - 12
    )
      scroll.scrollLeft = Math.max(0, left - scroll.clientWidth * 0.25)
  }

  receive(data, time) {
    if (!this.session.receive(data, time)) return
    this.player.stop()
    this.drag = null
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
    this.player.stop()
    this.drag = null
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
    $('dotLegend').hidden = !take
    if (!take) {
      $('reference').hidden = true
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
    $('takeHelp').textContent = 'Drag to select. Space plays or pauses.'
    const reference = comparing ? pinned.notes : []
    const previous = recording && take === this.lastTake ? this.liveRange : null
    const view = pitchWindow(notes, reference, take.focus, previous)
    this.liveRange =
      recording && view.mode === 'auto' && notes.length >= 5
        ? { low: view.low, high: view.high }
        : null
    const chartView = timeWindow(view, take.zoom)
    if (comparing && !chartView.reference.length)
      $('reference').textContent += ' outside range'
    // A redraw or zoom can keep playing. A different selection
    // must never leave the old passage sounding under the new chart.
    if (
      this.player.state !== 'idle' &&
      (take !== this.lastTake ||
        view.notes.length !== this.visibleNotes.length ||
        view.notes.some((n, i) => n !== this.visibleNotes[i]))
    )
      this.player.stop()
    // Playback needs the next onset outside the zoom to clip long holds.
    // Pointer and keyboard selection can only snap to dots on screen.
    this.visibleNotes = view.notes
    this.chartNotes = chartView.notes
    if (take !== this.lastTake) $('playError').hidden = true
    this.drawFocus(view, notes.length - view.notes.length)
    this.chart(chartView, notes, reference, take.zoom)
    this.updateSelection()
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

  chart({ notes, reference, split, pinSplit }, allNotes, allReference, zoom) {
    const scroll = $('attackScroll')
    const svg = $('attackGraph')
    // Fit a zoomed interval to the viewport, including on narrow screens.
    const count = Math.max(allNotes.length, allReference.length)
    const fullDuration = Math.max(
      allNotes.at(-1).onset,
      allReference.at(-1)?.onset ?? 0
    )
    const width = zoom
      ? scroll.clientWidth
      : Math.max(scroll.clientWidth, count * 10 + 48)
    const area = $('attackArea')
    area.style.width = width + 'px'
    area.classList.toggle('overflowing', width > scroll.clientWidth)
    const { x, lanes, height, points, pinned } = timeline(
      notes,
      reference,
      width,
      fullDuration,
      { zoom, split }
    )
    this.timeX = x
    $('playhead').style.height = $('playRegion').style.height = height + 'px'
    $('attackGraph').classList.toggle('selectable', !this.session.recording)
    if (this.position != null) this.movePlayhead(this.position)
    svg.setAttribute('height', height)
    $('pitchTicks').setAttribute('height', height)
    let html = ''
    let ticks = ''
    for (const [pitch, y] of lanes) {
      ticks += `<text x="36" y="${y + 4}" text-anchor="end">${this.name(
        pitch
      )}</text>`
      html += `<path d="M0 ${y}H${width}" stroke="var(--line)"/>`
    }
    $('pitchTicks').innerHTML = ticks
    const groups = pitchTraces(notes, split)
    const pinGroups = pitchTraces(reference, split, pinSplit)
    const radius = Math.min(
      markerRadius(points, groups),
      markerRadius(pinned, pinGroups)
    )
    for (const group of pinGroups) html += stems(pinned, group, 'pinnedStem')
    pinned.forEach((p, i) => {
      const color = dotColor(reference[i].velocity)
      html += `<circle class="pinDot" cx="${p.x}" cy="${p.y}" r="${
        radius + 2
      }" stroke="${color}" fill="var(--surface)"/>`
    })
    const hints = []
    for (const group of groups) {
      html += stems(points, group, 'stem')
      if (!this.session.recording) hints.push(...traceHints(notes, group))
    }
    points.forEach((p, i) => {
      const color = dotColor(notes[i].velocity)
      html += `<circle class="attack" cx="${p.x}" cy="${p.y}" r="${radius}" fill="${color}"/>`
    })
    for (const hint of hints) {
      const p = points[hint.index]
      html += `<circle cx="${p.x}" cy="${p.y}" r="${
        radius + 4
      }" stroke="var(--accent)" fill="transparent"><title>Possible missing ${this.name(
        hint.pitch
      )}</title></circle>`
    }
    svg.innerHTML = html
    svg.setAttribute(
      'aria-label',
      notes
        .map(
          (n) =>
            this.name(n.pitch) +
            ' at ' +
            Math.round(n.onset) +
            ' ms, velocity ' +
            n.velocity
        )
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
