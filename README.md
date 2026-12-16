# Keyweight

[Open Keyweight](https://carlwitt.github.io/midi-dynamics-visualizer-browser-app/) in desktop Chrome, connect a USB MIDI keyboard, then choose **Connect MIDI**. **Try demo** works without a device.

Bars show note-on velocity. Spread is the difference between the strongest and weakest sounding notes. Purple marks released keys still sounding under sustain. MIDI data stays in the browser.

## Development

Run `python3 -m http.server 8765 --bind 127.0.0.1` from the repository root and visit http://127.0.0.1:8765/. Use HTTP locally so the browser can load JavaScript modules.

- `index.html` and `style.css` define the interface and layout.
- `app.js` manages MIDI ports, connection events, and demo input.
- `notes.mjs` tracks notes and pedal state per channel.
- `view.js` renders the chart, keyboard, and browser diagnostics.

Run `node --test` to test MIDI behavior. No dependencies or build step are needed.

GitHub Pages publishes the root of `main`. Keep the files together and use relative asset paths.
