# Heusi Königssturz

An inked-comic vert boss fight and the fourth Heusenstamm Session. König Granat, a pomegranate skull with a crown, hangs from a chain above the 4.5 m vert of the Heusenstamm skatepark. Knock him down with skateboard tricks before the 90 seconds run out; every fallen king buys time and a tougher one takes his place. The interface is German. Made for [Heusenstamm Enthusiasten](https://www.heusenstamm-enthusiasten.de/).

Every finished trick loads one hit and turns the trail red. Two tricks or an Arschbombe hit twice as hard. Points earned in the air only count once landed, each landed trick flight raises the factor up to ×10, and a fall resets it. From the second king on he spits seeds that a running trick sends back, and every third one wears an iron mask. A knockout starts eight seconds of double points. The results screen lays the run out as a comic page that can be saved.

| Key | Touch | Action |
| --- | --- | --- |
| Space on the ramp | Halten | Hold to crouch, release at the coping to pop |
| Space in the air | Halten | Arschbombe (dive) |
| Left / Right | ← → | Steer in the air; held inwards at the coping: jump across the ramp |
| Up / Down | ↑ ↓ | Backflip / Frontflip |
| A | Kick | Kickflip |
| S | Grab | Hold for a grab |
| D | 360 | 360; held at the coping: handplant, release in the green |
| E | Sturz | Königssturz when the meter is full |
| Escape or P, Backspace, K, M or B | Pause button | Pause, restart, camera, mute |

Gamepad: A hold, X kickflip, B grab, Y 360, RB or RT Königssturz, stick or D-pad for steering and flips, Start for pause. Three riders are open from the start; Der Kern joins after three kings in one run. The top ten runs are kept on this device only.

## Maintenance and verification

Build with `python3 tools/build.py heusi-koenigssturz` from the repository root, then open `dist/games/heusi-koenigssturz/index.html` or run `python3 tools/serve.py`.

- [PHYSICS](docs/PHYSICS.md): ramp, launch, tricks, king, scoring, clock. Read before any gameplay change.
- [PRESENTATION](docs/PRESENTATION.md): ink renderer, characters, impact effects, sound, comic page, stored data. Read before changing how it looks or sounds.

`src/sim.js` holds every rule and runs in Node; `game.js` is the only file that listens to its events. Update the help sheet, the touch buttons and the table above together with any control.

`python3 tools/test_heusi_koenigssturz.py` runs the simulation suite and then menus, controls and a piloted run at 1728 × 995, 390 × 844 and 844 × 390 (`--sim-only` skips the browser). It does not judge appearance: look at the menu, a hit, a knockout and the results page as well. `?test=1` exposes `window.__sturz`, whose `run(seconds, { skill })` lets the pilot play; `&touch` forces the thumb layout.

The splash portrait is pixel art of Georgeo, a real local; keep his likeness, quote and sign as they are. Embedded library and font licenses are in the HTML template.

The lobby cover (`assets/share/cover.jpg`) is staged by `assets/share/cover-scene.js`: evaluate it in the built game opened with `?test=1`, save the frame at 1488 × 837, then render the share card with `python3 tools/render_share_card.py heusi-koenigssturz`.
