# Heusi Flow

The fifth Heusenstamm Session is a comic skate contest on the 4.5 m vert. Pump for height, combine moves above and on one lip, land on the same wall and ride through the flat. The crowd responds to the line. A timed run lasts 90 seconds and free skating has no clock. German interface, made for [Heusenstamm Enthusiasten](https://www.heusenstamm-enthusiasten.de/).

| Keyboard | Touch | Gamepad | Action |
| --- | --- | --- | --- |
| Space | Halten | A | Hold for automatic pumps. Press in the flat and release in the curve for faster ones. Hops off a grind |
| ↑ / ↓ while riding | ↑ / ↓ | Stick or D-pad | Carve away from or towards the viewer. Without a key the rider drifts slowly along the ramp |
| F | Grind | RB, LB or RT | Hold at the coping to grind, release in green. Tap for a rock to fakie, or a disaster out of an air |
| Arrows in a grind | Arrows | Stick or D-pad | ↑ 5-0, → nosegrind, ↓ smith, ← boardslide |
| A | Kick | X | Kickflip |
| D | 360 | Y | Spin in the air, or hold just before the coping for a handplant and release in green |
| S | Indy | B | Hold an Indy. With ← an airwalk, with → a rocket air |
| Left / Right | ← / → | Stick or D-pad | Hold a Method / Tailgrab |
| Up / Down | ↑ / ↓ | Stick or D-pad | Backflip / frontflip. ↑ and D together: McTwist |
| Esc or P | Pause | Start | Pause or resume |
| Backspace, K, M or B | Pause menu | | Restart, switch camera, mute |

Hold Space and try a 360 on the first wall, then hold F at the coping on the second. For a first combination do both on one wall: spin, land on the coping with F held, let go in green. From there add a kickflip, change the grind with an arrow, or hop off with Space and flip out. For height, find the rhythm: down in the flat, up in the curve, and once you have it, a second time in the curve after landing. Steer to the green ZUGABE board for 50 % more. Every clean landing with something new builds the multiplier up to ×10. Reach Pro to unlock Der Kern.

## Maintenance

- [Physics and scoring](docs/PHYSICS.md) covers the fixed step, pumps, airs, the coping, ranks and clock.
- [Presentation](docs/PRESENTATION.md) covers the stadium, rider, comic page, audio and storage.

Build with `python3 tools/build.py heusi-flow` and open `dist/games/heusi-flow/index.html`. Run `python3 tools/test_heusi_flow.py` for the Node and browser suites, or add `--sim-only`. The browser checks run at 1728 × 995, 390 × 844 and 844 × 390. Inspect the menu, riding, tricks and results visually as well.

The built game exposes `window.__flow` with `?test=1`. Its `run(seconds, { skill })` drives the same inputs as a player. Add `&touch` to show the touch controls. To stage the lobby cover, evaluate `assets/share/cover-scene.js` in that page at 1488 × 837, save the frame as `assets/share/cover.jpg` and run `python3 tools/render_share_card.py heusi-flow`.

Keep Georgeo's portrait, quote and sign intact. The template includes the font and library licenses.
