export const $ = (id) => document.getElementById(id)
const name = (pitch) =>
  'C C♯ D D♯ E F F♯ G G♯ A A♯ B'.split(' ')[pitch % 12] +
  (Math.floor(pitch / 12) - 1)
for (const n of [0, 32, 64, 96, 127]) {
  $('grid').insertAdjacentHTML(
    'beforeend',
    '<div style="bottom:' + (n / 127) * 100 + '%"><span>' + n + '</span></div>'
  )
}

export function renderNotes(state, connected, demo) {
  const notes = [...state.notes.values()].sort(
    (a, b) => a.pitch - b.pitch || a.channel - b.channel
  )
  const values = notes.map((n) => n.value)
  $('bars').style.minWidth = notes.length * 56 + 'px'
  $('bars').innerHTML = notes
    .map(
      (n) =>
        '<div class="bar ' +
        (n.held ? 'held' : '') +
        '" title="Channel ' +
        (n.channel + 1) +
        '" style="height:' +
        (n.value / 127) * 100 +
        '%"><b>' +
        n.value +
        '</b><span>' +
        name(n.pitch) +
        '</span></div>'
    )
    .join('')
  $('count').textContent = notes.length
  $('spread').textContent =
    notes.length > 1 ? Math.max(...values) - Math.min(...values) : '—'
  $('pedal').textContent = state.sustain.size ? 'Sustain on' : 'Sustain off'
  $('pedal').classList.toggle('on', !!state.sustain.size)
  $('empty').hidden = !!notes.length
  $('empty').innerHTML =
    connected || demo
      ? '<b>Play a chord</b><p>Hold the keys to compare velocities.</p>'
      : '<b>Ready to play?</b><p>Connect a MIDI keyboard or try the demo.</p>'
  const keys = $('keyboard')
  const low = demo
    ? 48
    : Math.min(48, ...notes.map((n) => 12 * Math.floor(n.pitch / 12)))
  const high = demo
    ? 84
    : Math.min(
        127,
        Math.max(84, ...notes.map((n) => 12 * Math.ceil(n.pitch / 12)))
      )
  if (keys.dataset.range !== low + '-' + high) {
    keys.dataset.range = low + '-' + high
    const pitches = Array.from({ length: high - low + 1 }, (_, i) => low + i)
    const black = (p) => name(p).includes('♯')
    const width = 100 / pitches.filter((p) => !black(p)).length
    let x = 0
    keys.innerHTML = pitches
      .map((p) => {
        const dark = black(p)
        const left = x - (dark ? 0.31 : 0)
        if (!dark) x++
        return (
          '<div class="key ' +
          (dark ? 'black' : '') +
          '" data-note="' +
          p +
          '" style="left:' +
          left * width +
          '%;width:' +
          width * (dark ? 0.62 : 1) +
          '%">' +
          (p % 12 === 0 ? name(p) : '') +
          '</div>'
        )
      })
      .join('')
  }
  for (const key of keys.children) {
    const matching = notes.filter((n) => n.pitch === Number(key.dataset.note))
    key.classList.toggle('active', !!matching.length)
    key.classList.toggle(
      'held',
      !!matching.length && matching.every((n) => n.held)
    )
  }
}
export function status(message, live = false) {
  $('status').textContent = message
  $('status').classList.toggle('live', live)
}
export function checkSupport() {
  const agent = navigator.userAgent
  const browser =
    agent.match(/(?:Edg|Firefox|Chrome|CriOS)\/\d+/)?.[0] ||
    (agent.includes('Safari') && agent.match(/Version\/(\d+)/)
      ? 'Safari ' + RegExp.$1
      : 'Browser')
  const api = typeof navigator.requestMIDIAccess === 'function'
  const bluetooth = typeof navigator.bluetooth?.requestDevice === 'function'
  $('bluetoothAdvice').textContent = bluetooth
    ? 'For a direct wireless connection, enable Bluetooth MIDI on the keyboard and choose Bluetooth MIDI above. A Bluetooth audio connection alone cannot send notes.'
    : 'Direct Bluetooth MIDI is unavailable here. Use desktop Chrome or connect the keyboard through the operating system.'
  const blocked = document.featurePolicy?.allowsFeature('midi') === false
  $('environment').textContent = [
    browser,
    isSecureContext ? 'Secure page' : 'Insecure page',
    self === top ? 'Direct page' : 'Embedded page',
    api ? 'Web MIDI available' : 'Web MIDI missing',
    bluetooth ? 'Web Bluetooth available' : 'Web Bluetooth missing',
  ].join(' · ')
  let issue = ''
  if (!isSecureContext) issue = 'Open the HTTPS app link in a desktop browser.'
  else if (blocked || (!api && self !== top))
    issue =
      'This page restricts MIDI. Open the app link directly in a new Chrome window.'
  else if (!api && browser.startsWith('Safari'))
    issue =
      'Safari lacks built-in Web MIDI. Paste the app link into desktop Chrome or Firefox.'
  else if (!api)
    issue =
      'This browser does not expose Web MIDI. Try the app link in a Chrome Guest window to check whether your profile or extensions are interfering.'
  $('advice').textContent =
    issue ||
    'For USB or system MIDI, click Connect MIDI and allow access. Select your keyboard if multiple inputs appear.'
  return issue
}
