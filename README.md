# Keyweight

[Open Keyweight](https://carlwitt.github.io/midi-dynamics-visualizer-browser-app/) in desktop Chrome. **Try demo** works without a device.

- **Bluetooth MIDI** opens Chrome’s device picker. Enable Bluetooth LE MIDI on the keyboard, select it, and allow pairing if prompted. If the keyboard is connected to another host, disconnect it there first. Bluetooth audio alone does not carry MIDI notes.
- **Connect MIDI** uses a USB keyboard or a MIDI input already connected to the operating system. If several appear, select the keyboard from the dropdown.

On a Mac, you can also [connect via Audio MIDI Setup](https://support.apple.com/guide/audio-midi-setup/ams33f013765/mac). Choose Window → Show MIDI Studio → Configure Bluetooth, connect the keyboard, then use **Connect MIDI** in the app. This also works for keyboards missing from the direct picker.

Bars show note-on velocity. Spread is the difference between the strongest and weakest sounding notes. Purple marks released keys still sounding under sustain. MIDI data stays in the browser.

## Development

Run `python3 -m http.server 8765 --bind 127.0.0.1` from the repository root and visit http://127.0.0.1:8765/. Use HTTP locally so the browser can load JavaScript modules.

- `index.html` and `style.css` define the interface and layout.
- `app.js` manages MIDI ports, connection events, and demo input.
- `ble-midi.mjs` connects to the Bluetooth LE MIDI service and decodes MIDI notifications.
- `notes.mjs` tracks notes and pedal state per channel.
- `view.js` renders the chart, keyboard, and browser diagnostics.

Run `node --test` to test MIDI behavior. No dependencies or build step are needed.

GitHub Pages publishes the root of `main`. Keep the files together and use relative asset paths.
