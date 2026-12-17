# omarchy-audio-outputs

An [Omarchy](https://omarchy.org) shell plugin: pick which audio outputs play
together.

## What it does

- Lists every audio output (speakers, HDMI/DisplayPort monitors, USB headsets,
  Bluetooth devices) in a fullscreen overlay, filterable by name or kind.
- Tick two or more and press `Enter` to combine them into one output, which
  becomes the default; anything already playing moves onto it. Tick one to play
  on that output alone.
- Opens with the outputs already playing together ticked, or else the one
  playing now, so adding a second output is `Space` on it and `Enter`.
- Single-key actions:

  | Key | Action |
  | --- | --- |
  | `Space` / click | tick or untick the output |
  | `Enter` / double click | play on the ticked outputs (or the one under the cursor, if none are) |
  | `Alt+a` | tick all, or untick all |
  | `Alt+x` | stop combining |
  | `Alt+r` | reload the list |
  | `Esc` | clear the filter, then close |

A muted output stays silent inside a combined one, so the outputs you choose are
unmuted. The ones the plugin unmuted are remembered (in
`$XDG_RUNTIME_DIR/omarchy-audio-outputs-unmuted`) and muted again once you drop
them; an output you unmuted yourself is left alone.

The combined output is a PipeWire/PulseAudio `module-combine-sink` loaded at
runtime, so it is gone after a logout or a restart of PipeWire. Outputs on
different hardware can drift slightly out of sync; give the faster one a
latency offset in `pavucontrol` if that matters.

## Requirements

- Omarchy shell (plugin schema v1)
- PipeWire with `pipewire-pulse` (Omarchy's default), `pactl` and `jq`

## Install

```bash
omarchy plugin add https://github.com/andresatierf/omarchy-audio-outputs.git --enable
```

Summon it with:

```bash
omarchy-shell shell summon io.github.andresatierf.audio-outputs '{}'
```

or bind it in `~/.config/hypr/bindings.lua`:

```lua
o.bind("SUPER + SHIFT + CTRL + B", "Audio outputs", "omarchy-shell shell toggle io.github.andresatierf.audio-outputs")
```

## Layout

The plugin follows the Omarchy [plugin development
guide](https://plugins.omarchy.org/develop.html): one `overlay` kind, whose entry
point is named for its kind.

```
io.github.andresatierf.audio-outputs/
├── manifest.json
├── Overlay.qml                the view: lifecycle, keys, geometry, the card
├── Model.js                   the display model: parsing, ticks, filtering
├── test/
│   ├── model.test.js          node --test
│   └── helper.test.sh         every verb, against a fake pactl
└── bin/
    └── omarchy-audio-outputs  listing outputs and every change to them
```

- **`Model.js`** is pure — no `Process`, no `Quickshell`, no filesystem — so it
  can be `require`d from node and its rules tested.
- **`Overlay.qml`** owns everything stateful: the surface, the keys, the
  `Process` calls.
- **`bin/omarchy-audio-outputs`** talks to the audio server. It is also a CLI in
  its own right (`omarchy-audio-outputs --help`); with no arguments it summons
  the overlay. It only accepts sink names the audio server reports, so nothing
  else reaches `load-module`.

`Overlay.qml` finds the helper through the `__sourceDir` the shell stamps onto
every manifest it loads, so `bin/` does not need to be on `PATH`. To use it from
a terminal or a menu extension, link it somewhere that is:

```bash
ln -s ~/.config/omarchy/plugins/io.github.andresatierf.audio-outputs/bin/omarchy-audio-outputs \
      ~/.config/omarchy/bin/omarchy-audio-outputs
```

Keep that link outside the plugin folder — `omarchy plugin validate` refuses
symlinks inside one.

## Development

Validate, lint and test:

```bash
omarchy plugin validate .
qmllint -I "$OMARCHY_PATH/shell" Overlay.qml
node --test                    # no dependencies
./test/helper.test.sh          # fake audio server; never touches real outputs
```

## License

MIT. See [LICENSE](LICENSE).
