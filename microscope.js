import {
  OrnamentSession,
  SILENCE_MS,
  localTrend,
  gapScale,
} from './ornament.mjs?v=3507052462b5'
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
    $('previousAttack').onclick = () => this.inspect(this.session.index - 1)
    $('nextAttack').onclick = () => this.inspect(this.session.index + 1)
    $('trend').onchange = () => this.draw()
    $('attackGraph').onclick = (e) => {
      const rect = e.currentTarget.getBoundingClientRect()
      this.inspect(Math.floor((e.clientX - rect.left) / this.step))
    }
    $('attackScroll').onkeydown = (e) => {
      if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return
      e.preventDefault()
      this.inspect(this.session.index + (e.key === 'ArrowLeft' ? -1 : 1))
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
    $('takeSummary').textContent = take
      ? take.notes.length +
        (take.notes.length === 1 ? ' attack · ' : ' attacks · ') +
        ms(take.notes.at(-1).onset)
      : ''
    $('ornamentEmpty').hidden = !!take
    $('takeReview').hidden = !take
    $('clearTakes').disabled = !take
    $('takes').parentElement.hidden = !take
    if (!take) {
      $('takeHelp').textContent = 'Only note starts are measured.'
      $('attackGraph').replaceChildren()
      $('takes').replaceChildren()
      return
    }
    const notes = take.notes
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
      ? 'Pinned timing aligned by attack number' +
        (pinned.notes.length !== notes.length ? ' · Different note counts' : '')
      : pinned
      ? 'Play again to compare with this take.'
      : 'Pin a take to compare its timing with your next attempt.'
    $('trend').disabled = notes.length < 4
    this.chart(notes, comparing ? pinned.notes : [], take.hints)
    const n = notes[index]
    const before = notes[index - 1]
    const pair =
      (before ? this.name(before.pitch) + ' → ' : '') + this.name(n.pitch)
    $('attackDetail').innerHTML =
      `<b>${index + 1} / ${notes.length} · ${pair}</b>
      <span>Onset <b>${ms(n.onset)}</b></span>
      <span>Gap <b>${ms(n.gap)}</b></span>
      <span>Velocity <b>${n.velocity}</b></span>` +
      (comparing && index > 0 && pinned.notes[index]
        ? `<span>Pinned gap <b>${ms(pinned.notes[index].gap)}</b></span>`
        : '')
    $('previousAttack').disabled = index === 0
    $('nextAttack').disabled = index === notes.length - 1
    $('omissions').replaceChildren(
      ...take.hints.map((h) => {
        const button = document.createElement('button')
        button.textContent = `Attack ${
          h.index + 1
        } · Possible missing ${this.name(h.pitch)} · ${ms(
          notes[h.index].gap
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
    const width = Math.max(scroll.clientWidth, count * 34)
    const step = width / count
    this.step = step
    $('attackArea').style.width = width + 'px'
    const x = (i) => (i + 0.5) * step
    const [min, max] = gapScale(notes, reference)
    const y = (gap) => 142 - ((gap - min) / (max - min)) * 110
    const label = (i, cy, value, bold = false) =>
      `<text x="${x(i)}" y="${cy}" text-anchor="middle" font-weight="${
        bold ? 700 : 500
      }">${value}</text>`
    const path = (values, cls) => {
      const points = values
        .flatMap((v, i) => (v == null ? [] : [x(i) + ',' + y(v)]))
        .join(' ')
      return `<polyline class="${cls}" points="${points}"/>`
    }
    let html = `<rect x="${step * selected + 1}" width="${
      step - 2
    }" height="310" rx="7" fill="#f3e8da"/>`
    html += `<path d="M0 276H${width}" stroke="var(--line)"/>`
    if (count > 1) {
      for (const tick of [min, (min + max) / 2, max]) {
        html += `<path d="M${step} ${y(tick)}H${width}" stroke="var(--line)"/>
        <text x="${x(0)}" y="${
          y(tick) + 4
        }" text-anchor="middle" fill="var(--muted)" font-size="11">${tick}</text>`
      }
    }
    if (reference.length) {
      html += path(
        reference.map((n) => n.gap),
        'pinnedLine'
      )
      reference.forEach((n, i) => {
        if (i)
          html += `<circle cx="${x(i)}" cy="${y(
            n.gap
          )}" r="3" stroke="var(--sage)" fill="var(--surface)"/>`
      })
    }
    if ($('trend').checked && notes.length >= 4) {
      const trend = localTrend(notes)
      html += path(trend, 'trendLine')
      if (notes.length === 4)
        html += `<circle cx="${x(2)}" cy="${y(
          trend[2]
        )}" r="4" fill="var(--ink)"/>`
    }
    html += path(
      notes.map((n) => n.gap),
      'actualLine'
    )
    notes.forEach((n, i) => {
      const focus = i === selected
      const cy = y(n.gap)
      if (i) {
        html += `<circle cx="${x(i)}" cy="${cy}" r="${
          focus ? 5.7 : 4
        }" fill="var(--accent)"/>`
        if (hints.some((h) => h.index === i))
          html += `<circle cx="${x(
            i
          )}" cy="${cy}" r="9" stroke="var(--accent)" fill="none"/>`
      }
      html += label(i, 18, i ? Math.round(n.gap) : '—', focus)
      const h = (78 * n.velocity) / 127
      const bw = Math.min(34, step * 0.52)
      html += `<rect x="${x(i) - bw / 2}" y="${
        276 - h
      }" width="${bw}" height="${h}" rx="2" fill="${
        velocityColor(n.velocity).fill
      }"/>`
      html += label(i, 269 - h, n.velocity, focus)
      html += label(i, 300, this.name(n.pitch), true)
    })
    svg.innerHTML = html
    svg.setAttribute(
      'aria-label',
      notes
        .map(
          (n, i) =>
            this.name(n.pitch) +
            ', ' +
            (i ? ms(n.gap) + ' after previous note' : 'first note') +
            ', velocity ' +
            n.velocity
        )
        .join('. ')
    )
    const left = step * selected
    if (left < scroll.scrollLeft) scroll.scrollLeft = left
    if (left + step > scroll.scrollLeft + scroll.clientWidth)
      scroll.scrollLeft = left + step - scroll.clientWidth
  }
}
