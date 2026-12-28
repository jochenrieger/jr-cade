# Heusi Rollerskate 2 controls

Input is a set of eight held flags: `crouch`, `left`, `right`, `up`, `down`, `grab`, `grind` and `brake`. `src/main.js` merges keyboard and touch into them, and `src/sim.js` interprets them. The simulation detects fresh crouch presses itself, so key repeat has no effect.

| Input | Keyboard | Touch |
| --- | --- | --- |
| Crouch / tuck | Space | PUMP (reads TUCK in the air) |
| Left / Right | ← → | ← → (labelled 180 / SPIN) |
| Up / Down | ↑ ↓ | ↑ ↓ |
| Safety Grab | G or S | GRAB |
| Coping Grind | X or D | GRIND |
| Brake (toe stop) | Shift | none |
| Pause, or close a panel | Escape | pause button |
| Restart | R | restart buttons in the pause and results panels |
| Mute | B | sound button |
| Start from the menu or results | Enter | start button |

## What each input does

| Input | Ramp | At the lip | Air | Coping |
| --- | --- | --- | --- | --- |
| Crouch | Held: go low. Released: extend. With Flow assist, a key held through the curve strokes automatically | Released just before the lip: pop | Tuck, rotate faster. Pressed just before touchdown: soft landing | none |
| Left / Right | Fresh press on the flat or lower curve: 180 hop. On the wall, when the lip is out of reach: kickturn | Held: throw a spin | Slight spin correction | Balance |
| Up / Down | Carve to the back / front lane | Throw a Backflip / Frontflip, and still carve. Refused when the predicted apex is too low | none | none |
| Grab | none | none | Safety Grab, release before landing | none |
| Grind | none | Locks at the lip when slow and moving sideways | none | Hold to slide, release to drop in |
| Brake | Slow down | Slow down | none | none |

In the ready state the first crouch press drops in. A rider at rest on the flat drops in again on a fresh crouch press. The exact conditions are in [PHYSICS](PHYSICS.md).

## Touch layout

PUMP adds no speed by itself. Like Space, it only holds the crouch; the release does the work.

The buttons appear while a run is active on coarse pointers and on screens up to 700 px wide. Directions sit under the left thumb, actions under the right. The left thumb can slide from one direction to another without lifting. Several buttons work at once.

Losing window focus or changing the screen releases all inputs. Hiding the tab during a run pauses it.

## Input timing

The page reads the inputs in the same frame in which it steps the simulation. A tap stays down until the simulation has been fed 1/120 s, so it also counts at high refresh rates and in slow motion. Frames of up to 0.25 s are simulated in full. Hit-stop lasts 35 to 70 ms and only follows a landing or bail with an impact above 0.5.

## HUD hints

- The legs panel shows leg length and load. In a curve its band becomes a timing strip from `state.cue`: a marker for the rider, a lime zone that grades as perfect and a tick on the best release. Elsewhere, or without a cue, the band shows text.
- Pump chips read AUTO, GOOD, PERFECT, WEAK or WRONG with the speed change. AUTO explains the lime zone during the first three runs.
- Tags beside the rider name a 180, a pop, a soft landing and a refused flip (at most once per 6 s). A perfect pump since the last landing, then a perfect pop and a perfect landing show FULL SEND.
- FAKIE appears beside the multiplier while the rider rolls backwards.
- The coach teaches pump, lime zone, 180, spin, tuck, pop and soft landing in this order, one bubble at a time. A lesson ends after two successes or ten showings, stored in the browser. One showing lasts at most 4 s, a lesson shows at most three times per run, and the bubble hides while the player already does what it asks or rides fakie, where the FAKIE badge gives the hint. Tuck and soft landing appear only in the air, all others only on the ground. Pop and soft landing need Flow assist. During the pump lessons, and after the last one, climbs that keep missing the coping bring up "Release earlier, just as the curve starts" or "Hold the crouch into the curve, then extend".
- The ready prompt and the coach name the PUMP button for touch players and the space bar for keyboard players.
- At the apex a tag shows the height. A second tag compares it with the previous landed air, from 0.05 m difference; a bail clears the comparison.
- The line card sits under the score. On small screens it is three pips beside the multiplier, and a finished goal is named for 1.5 s. The goals are in [SCORING](SCORING.md).

## Apex slow motion

`src/main.js` slows the time it feeds to the simulation to 0.55 for 0.35 s of real time, starting about 95 ms of real time before the apex and eased over 60 ms at both ends. It happens on the first air of a run that reaches 2 m, then only on airs of at least 2 m that beat the best landed air of the run by 0.2 m, at most three times per run. `prefers-reduced-motion` turns it off. The physics is unchanged.

## Changing a control

Change these together: the key map in `src/main.js`, the buttons in `src/partials/touch.html`, the HUD labels, the help modal in `src/partials/help.html`, the tests and this file.
