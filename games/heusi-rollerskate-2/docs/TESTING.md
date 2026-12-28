# Heusi Rollerskate 2 testing

Run from the repository root:

```sh
python3 tools/build.py --clean --itch && python3 tools/check.py
node games/heusi-rollerskate-2/tests/sim.test.cjs
python3 tools/test_heusi_rollerskate_2.py
```

The last command runs the Node suite and then the browser suite; `--sim-only` stops after the Node suite. The browser part needs `agent-browser` with Chromium. It runs muted, serves `dist/` on an ephemeral port and closes its own browser.

## Coverage

`tests/sim.test.cjs` covers the bot targets listed in [PHYSICS](PHYSICS.md), mirrored spins and flips, identical results for identical input, agreement between 30, 60 and 120 Hz, complete `ruhm` and `hoehe` runs, bail recovery, a grind, dropping in again from rest, repeat and record rules, coach timing, the end of the clock, pose continuity, the state fields and the absence of NaN.

`tests/check-browser.js` runs in the built page at 1728 × 995 and 390 × 844. It checks the splash, starts a `ruhm` run, pilots about 10 s through the real frame loop, checks HUD and score, then finishes the run and returns from the results to the splash. It also checks the 180 and Flow assist labels, a drop-in from a key tap shorter than a frame, an air without further input, the timing strip, a ← hold that starts in the air, spins with its readout and never turns the rider on the ramp, a ← tap on the ramp that toggles `state.fakie` within 0.5 s, the FAKIE badge, the trick book, the grind, plant and grab keys, a grind released in green with its ring and line, and the instant restart. The Python runner also fails on browser errors and failed requests, and checks that the test hook is absent on a normal load.

## Test hook

`?test=1` exposes `window.__rs2` and mutes the audio:

- `start(mode)` starts `ruhm`, `hoehe` or `frei`.
- `input` holds the nine input flags; set them to `true` or `false`.
- `state()` returns the live simulation state.
- `sim`, `render`, `audio` and `ui` give access to the modules and the current screen.

## What the suites cannot tell

Passing suites do not verify appearance, sound or feel. The browser suite pilots with input flags and dispatches key events only for the drop-in, the spin, the 180, the key map and the grind. It does not touch the buttons.

For UI and rendering changes, look at 1728 × 995 and 390 × 844, plus a phone in landscape for touch changes. Check:

- Splash: portrait, speech bubble, sign and controls do not overlap, also with saved bests present.
- Run: rider and coping stay in view on high airs; HUD, coach bubble and touch buttons stay clear of each other.
- Rider: both characters while crouched, tucked, grabbing, upside down, grinding and bailing.
- Panels: help, settings, pause and results scroll and close.
- Reduced motion: no camera shake or inverted flash.

Then play a run with sound, using real keys and real touch. Put screenshots and logs in the ignored `artifacts/` folder at the repository root.
