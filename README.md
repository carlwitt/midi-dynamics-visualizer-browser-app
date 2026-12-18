# Keyweight

[Open Keyweight](https://carlwitt.github.io/midi-dynamics-visualizer-browser-app/) in desktop Chrome.

- **Bluetooth MIDI** opens Chrome’s device picker. Enable Bluetooth LE MIDI on the keyboard, select it, and allow pairing if prompted. If the keyboard is connected to another host, disconnect it there first. Bluetooth audio alone does not carry MIDI notes.
- **Connect MIDI** uses a USB keyboard or a MIDI input already connected to the operating system. If several appear, select the keyboard from the dropdown.

On a Mac, you can also [connect via Audio MIDI Setup](https://support.apple.com/guide/audio-midi-setup/ams33f013765/mac). Choose Window → Show MIDI Studio → Configure Bluetooth, connect the keyboard, then use **Connect MIDI** in the app. This also works for keyboards missing from the direct picker.

## Practice modes

On the keyboard and velocity chart, the color scale runs from honey at velocity 10 through terracotta at 55 to burgundy at 100. Softer and louder strikes use the end colors. The numbers, bar heights and spread still use the full MIDI range.

**Note velocity** shows how hard you struck each sounding key. Spread is the difference between the strongest and weakest sounding notes. Stripes mark released keys still sounding under sustain. MIDI data stays in the browser.

**Chord timing** plots one dot per note. The first strike is at 0 ms. The large number measures the gap between the first and last note. Dots line up vertically for simultaneous MIDI events. The scale expands from 40 to 80 or 160 ms for wider chords.

Notes within 160 ms of the first strike form a chord. Repeating a key on the same channel or playing after this window starts a new attempt. The result stays visible through note releases and pedal changes. Switch modes without losing the last timing result.

Timing uses Web MIDI event timestamps or the keyboard’s embedded Bluetooth LE MIDI timestamps. Keyboard scanning, transport and timestamp resolution can affect the measurements.

**Piano roll** shows the last six seconds of playing. Higher pitches appear higher up. Each strike creates a ridge on its pitch line. Peak height uses the same 10–100 range as the velocity colors. The line underneath tracks key duration, with a dashed extension for pedal sustain. The shape is generated from MIDI events, not sampled audio. Toggle **Show velocities** to hide or reveal the exact numbers. Hover over a note for its pitch, velocity and MIDI channel.

**Pause roll** freezes the displayed passage while MIDI input continues. **Resume live** jumps to the latest six seconds. Switching modes retains recent notes. Reset clears the three live views.

## [Ornament microscope](https://carlwitt.github.io/midi-dynamics-visualizer-browser-app/#ornament)

Choose the microscope and play the ornament on its own. Every MIDI note-on with positive velocity counts, including accompaniment. Releases and pedal events are ignored. A pause of 400 ms between attacks holds the result for review. The next strike starts a new take. A continuous run splits after 256 attacks.

- Each column represents one attack in order. The upper number is the gap since the preceding attack, in milliseconds. The first attack has no gap. A downward slope shows acceleration. A zigzag can indicate that one direction of the trill takes longer.
- Velocity appears under the same attack. Select a column or use the arrows to see the transition, onset from the start, gap and velocity. Timing labels are rounded to whole milliseconds on the graph and tenths in the detail view.
- **Local trend** draws a dotted curve using each gap and its two neighbors with weights 1, 2, 1. This preserves a steady acceleration while reducing alternating long and short gaps. The original measurements remain visible.
- **Pin take** overlays its timing as a dashed line. Takes align by attack number, so check the note sequence if one take skips a note. The scale adapts to both takes. No tempo or regularity target is imposed.
- A repeated pitch in an alternating pattern with a gap 1.6 to 2.6 times the median nearby gap can indicate a missing attack. A ring marks it for inspection. This is a clue only. MIDI cannot establish whether a key failed to register or what you intended.
- The latest take, ten previous takes and any older pin stay in memory until you clear them or reload the page. Other practice modes do not add takes.

## Development

Run `python3 -m http.server 8765 --bind 127.0.0.1` from the repository root and visit http://127.0.0.1:8765/. Use HTTP locally so the browser can load JavaScript modules.

- `index.html` and `style.css` define the interface and layout.
- `app.js` manages MIDI ports and connection events.
- `ble-midi.mjs` connects to the Bluetooth LE MIDI service and decodes MIDI notifications.
- `notes.mjs` tracks notes and pedal state per channel.
- `palette.mjs` defines the shared velocity colors.
- `roll.js` handles scrolling, labels and pause. `ridges.mjs` draws the contours.
- `ornament.mjs` groups and analyzes attacks. `microscope.js` handles recording, take selection and chart interaction.
- `view.js` renders the chart, keyboard, and browser diagnostics.

After changing scripts or styles, run `node assets.mjs --write` and commit the updated import URLs together with the changes. This keeps browsers from using cached scripts with a newer page. Run `node --test` to check cache keys and MIDI behavior. No dependencies or build step are needed.

GitHub Pages publishes the root of `main`. Keep the files together and use relative asset paths.
