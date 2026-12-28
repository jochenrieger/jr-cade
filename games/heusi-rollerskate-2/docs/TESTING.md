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

`tests/check-browser.js` runs in the built page at 1728 × 995 and 390 × 844. It checks the live title shot, button sizes, all three modes, both skaters, name entry, keyboard isolation, the crowd sign, Start Run and help from pause. The second page load checks the saved name from the first. It starts a `ruhm` run with Enter in the name field, pilots about 5 s through the real frame loop, checks HUD and score, then lets the clock run out: LAST TRICK, bests in storage at the lock, a held key that does not skip, no results before the pose, the frozen result, the cover on the page and one issue number everywhere, a cover from the apex when zero falls into the descent, the HUD back after a restart in a held spin. Further runs restart during the outro, skip it with a fresh key (0.2 s after the lock is too early, 0.8 s is not) and leave Free Skate without one. Then it returns from the results to the splash. The ready prompt, results and personal bests must all show the name. It also checks the touch buttons for size and overlap, the 180 labels, the three landing help levels and their storage, a drop-in from a key tap shorter than a frame, an air without further input, the timing strip, a ← hold that starts in the air, shows the landing needle, is never a clean landing and never turns the rider on the ramp, the label of a sketchy landing, normal speed and the height tag in a straight air of 2.5 m, a held spin with nothing but the needle and one composed line after it, the slow beat after five clean landings, at most one hint on the coping, bails from an arrow held through every touchdown, a ← tap on the ramp that toggles `state.fakie` within 0.5 s, the FAKIE badge, the trick book, the legs, grab, plant and grind keys, a grind released in green with its ring and line, and the instant restart. The Python runner also fails on browser errors and failed requests, and checks that the test hook is absent on a normal load.

## Test hook

`?test=1` exposes `window.__rs2` and mutes the audio:

- `start(mode)` starts `ruhm`, `hoehe` or `frei`.
- `input` holds the ten input flags; set them to `true` or `false`.
- `state()` returns the live simulation state.
- `slow` reports the slow beat: `left` in seconds and the current time `rate`.
- `dispatch(event)` feeds one event to the HUD, renderer and audio.
- `sim`, `render`, `audio` and `ui` give access to the modules and the current screen. `render.debugTitle()` reports the title camera mix (1 on the menu, 0 in play), crowd sign and selected skater. `render.debugStage({ yaw, rise, dist, fov, y, x, at, upright })` puts a free camera on the skater, `null` returns to the game shot; the cover scene uses it.

## What the suites cannot tell

Passing suites do not verify appearance, sound or feel. The browser suite pilots with input flags and dispatches key events only for the drop-in, the spin, the 180, the key map and the grind. It clicks menu and panel buttons but does not simulate fingers on the touch pads.

For UI and rendering changes, look at 1728 × 995 and 390 × 844, plus 844 × 390 for landscape phones. Check:

- Splash: the title, both skaters, the sign and all controls fit with clear space around them. Try an empty name and a long name. Start should pull back from the deck without a flash.
- Run: rider and coping stay in view on high airs; HUD, coach bubble and touch buttons stay clear of each other.
- Rider: both characters while crouched, tucked, grabbing, upside down, grinding and bailing.
- Outro: cover, score, stamps and skater stay clear of each other for a gold run, a run without a medal and a final bail.
- Panels: help, settings, pause and results scroll and close.
- Reduced motion: still title pose, instant cut to the ramp, no camera shake or inverted flash.

Then play a run with sound, using real keys and real touch. Put screenshots and logs in the ignored `artifacts/` folder at the repository root.
