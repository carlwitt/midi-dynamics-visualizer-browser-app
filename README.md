# Midi Music Microscope

[Open Midi Music Microscope](https://carlwitt.github.io/midi-dynamics-visualizer-browser-app/) in desktop Chrome.

- **Bluetooth MIDI** opens Chrome’s device picker. Enable Bluetooth LE MIDI on the keyboard, select it, and allow pairing if prompted. If the keyboard is connected to another host, disconnect it there first. Bluetooth audio alone does not carry MIDI notes.
- **Connect MIDI** uses a USB keyboard or a MIDI input already connected to the operating system. If several appear, select the keyboard from the dropdown.

On a Mac, you can also [connect via Audio MIDI Setup](https://support.apple.com/guide/audio-midi-setup/ams33f013765/mac). Choose Window → Show MIDI Studio → Configure Bluetooth, connect the keyboard, then use **Connect MIDI** in the app. This also works for keyboards missing from the direct picker.

## Practice modes

In Note velocity mode, the color scale runs from honey at velocity 10 through terracotta at 55 to burgundy at 100. Softer and louder strikes use the end colors. The numbers, bar heights and spread still use the full MIDI range.

**Note velocity** shows how hard you struck each sounding key. Spread is the difference between the strongest and weakest sounding notes. Stripes mark released keys still sounding under sustain. MIDI data stays in the browser.

**[Chord timing](https://carlwitt.github.io/midi-dynamics-visualizer-browser-app/#timing)** centers the latest chord on its median onset at 0 ms. The notes run from left to right in keyboard order. Late strikes appear above the center line and early strikes below it. The terracotta bands show late strikes, green shows on time and blue shows early strikes. The darker outer bands start at 16 ms on either side. The chart expands symmetrically for wider chords. The spread above it measures the gap from the first to the last strike.

Notes within 160 ms of the first strike form a chord. Repeating a key on the same channel or playing after this window starts a new attempt. The result stays visible through note releases and pedal changes. Switch modes without losing the last timing result.

**Early / late** shows how often each position in a chord lands in each timing band, with late bands at the top. Read down a numbered column to see a pattern. For example, 75% in the Early row of column 2 means the second note arrived early in three out of four takes. Darker gray cells mean more frequent results. Hover for the exact count.

- Each chord's core is its median onset. For an even number of notes, the core is halfway between the two middle onsets. A difference under 8 ms counts as on time, 8 ms up to 16 ms as early or late, and 16 ms or more as very early or very late. The calculation uses unrounded timestamps.
- Each take ranks the notes from lowest to highest, starting at 1. Changing keys or transposing a chord keeps those ranks comparable. Chords of different sizes have separate totals. Once you have played more than one size, use the size menu to review another group.
- Only chords of two or more notes played in Chord timing count. Switching modes preserves totals. **Reset matrix** clears all chord sizes and keeps the latest chord visible. The main **Reset** button, changing MIDI inputs or reloading the page also clears the matrix.

Timing uses Web MIDI event timestamps or the keyboard’s embedded Bluetooth LE MIDI timestamps. Keyboard scanning, transport and timestamp resolution can affect the measurements.

**Piano roll** shows the last six seconds of playing. Every dot marks a key press. Higher pitches appear higher up. A trill draws a zigzag. A heavier orange segment joins consecutive strikes of the same pitch. When pitches split into two registers, each gets its own line. Within each register the line breaks at simultaneous chords, channel changes and gaps over half a second. Turn off **Show holds** to hide key durations and dashed pedal extensions.

**Pause roll** freezes the displayed passage while MIDI input continues. On narrow screens, scroll horizontally while paused to review the full six seconds. **Resume live** returns to the latest notes. Switching modes retains recent notes. Reset clears the three live views.

## [Ornament microscope](https://carlwitt.github.io/midi-dynamics-visualizer-browser-app/#ornament)

Play the passage with one or both hands. Every MIDI note-on with positive velocity counts, including accompaniment. Key releases affect playback only. The microscope ignores pedal events. A pause of 1.5 seconds between attacks holds the result for review. The next strike starts a new take. A continuous run splits after 256 attacks.

- **Auto 80%** focuses on the narrowest pitch range containing at least 80% of note starts in the active take. It counts every strike, including repetitions. During recording, one extra note can fall outside the range to keep the view steady. The final range is recalculated at capture. For fewer than five notes or a span under five semitones, the full passage stays visible.
- **All** shows the entire passage. **Lower** and **Upper** appear when the played pitches leave a gap of at least five semitones. The largest such gap separates the parts, so notes in one register do not interrupt the other. Hands that overlap can share a register.
- Choose the low and high pitches to isolate any range, including one key. The selection is remembered for that take. A new take starts in Auto. The same pitch limits apply to a pinned take. All recorded notes and timestamps stay intact.
- **Space** plays, pauses or resumes the current selection or visible passage. **Play** sends the visible notes in the selected take to the chosen **Output**. The app prefers a MIDI output matching the input name, then a sole available output. You can also choose **Browser audio**. Direct Bluetooth MIDI appears as an output when the keyboard supports writes.
- **Drag across the notes** to highlight a section in either direction. Playback starts immediately on the first selected strike and includes the last. Click a single note to hear that onset, including any simultaneous notes. Shift-click extends from the selection start. With the chart focused, Shift and the arrow keys extend the range. **Clear selection** or Escape restores the full visible passage. On touch screens, swipe just below the notes to scroll through longer takes.
- **Zoom to selection** fills the chart with the time between two or more selected onsets. **Show full take** restores the surrounding notes and keeps the selection. **Clear selection** also exits zoom. Each take remembers its own zoom and selection. Choose **All** to hear both hands, or isolate a register to hear just the trill or melody. A pinned take stays silent until selected.
- **Speed** starts at 50%. Move the slider from 10% to 100% during playback or while paused. Slowing down stretches the time between strikes and key holds while preserving pitch. **Stop** resets playback. Playing a new note, changing the visible notes or leaving the microscope stops the sound.
- The playhead follows the zoomed chart. Audio always follows the recorded timestamps at the chosen speed. MIDI playback sends the recorded channel, pitch and velocity to the instrument. Pause sends note-offs and resume restarts any held notes. Browser audio synthesizes a tone for each pitch with volume based on MIDI velocity. A missing key release gets a short 150 ms hold before speed adjustment.
- Horizontal spacing always follows elapsed time. Both parts and any pinned take share the same time scale, including when zoomed. Simultaneous notes stay aligned.
- **Dot color** follows MIDI velocity on a fixed logarithmic scale. Soft strikes are honey, stronger ones darken to burgundy. Colors saturate at 10 and 100. The same scale applies to the outlines of pinned notes. The curve emphasizes differences between softer strikes and stays fixed across takes.
- Each dot marks the start of a note. Pitches have their own labeled rows, highest first. Time runs left to right. Narrower spacing shows acceleration.
- Each stem points halfway toward the next pitch in the same register. In a clean two-note trill, the tips meet at the same height. Read the gaps between them to see changes in speed. When a key repeats, the first dot's stem points right, halfway to the next strike. Simultaneous strikes have no stem between them. A ring marks a possible missed note. Hover over it for the missing pitch.
- Use the left and right arrows to browse older and newer takes after capture. The keyboard’s left and right arrows do the same.
- **Pin take** overlays dashed stems and hollow dots. Both takes begin at 0 ms and share the same pitch rows and time scale. The pinned stems keep their register separation even when the new take contains only one part.
- The latest take, ten previous takes and any older pin stay in memory until you clear them or reload the page. Other practice modes do not add takes.

## Development

Run `python3 -m http.server 8765 --bind 127.0.0.1` from the repository root and visit http://127.0.0.1:8765/. Use HTTP locally so the browser can load JavaScript modules.

- `index.html` and `style.css` define the interface and layout.
- `app.js` manages MIDI ports and connection events.
- `ble-midi.mjs` connects to the Bluetooth LE MIDI service and decodes MIDI notifications.
- `notes.mjs` tracks notes and pedal state per channel.
- `chord-matrix.mjs` calculates timing bands and tracks totals by chord size.
- `palette.mjs` defines the shared velocity colors.
- `registers.mjs` groups note starts by register for the microscope and piano roll.
- `roll.js` handles scrolling, labels and pause. `roll-mark.mjs` calculates visible starts, durations, sustain and connections.
- `ornament.mjs` groups and analyzes attacks. `microscope.js` handles recording, take selection and chart interaction.
- `selection.mjs` selects note starts. `midi-playback.mjs` sends timed note messages to Web MIDI and Bluetooth outputs.
- `playback.mjs` schedules the selected notes and playhead against the Web Audio clock.
- `view.js` renders the chart, keyboard, and browser diagnostics.

After changing scripts or styles, run `node assets.mjs --write` and commit the updated import URLs together with the changes. This keeps browsers from using cached scripts with a newer page. Run `node --test` to check cache keys and MIDI behavior. No dependencies or build step are needed.

GitHub Pages publishes the root of `main`. Keep the files together and use relative asset paths.
