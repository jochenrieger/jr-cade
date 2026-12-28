# Heusi Rollerskate 2 controls

Input is a set of eight held flags: `crouch`, `left`, `right`, `up`, `down`, `grab`, `grind` and `brake`. `src/main.js` merges keyboard and touch into them, and `src/sim.js` interprets them. The simulation detects fresh crouch presses itself, so key repeat has no effect.

| Input | Keyboard | Touch |
| --- | --- | --- |
| Crouch / tuck | Space | PUMP (reads TUCK in the air) |
| Left, right, up, down | Arrow keys | ← → ↑ ↓ |
| Safety Grab | G or S | GRAB |
| Coping Grind | X or D | GRIND |
| Brake (toe stop) | Shift | none |
| Pause, or close a panel | Escape | pause button |
| Restart | R | restart buttons in the pause and results panels |
| Mute | B | sound button |
| Start from the menu or results | Enter | start button |

## What each input does

| Input | Ramp | Last 0.22 s before the lip | Air | Coping |
| --- | --- | --- | --- | --- |
| Crouch | Held: go low. Released: extend | An extension still under way adds pop | Tuck, rotate faster | none |
| Left / Right | none | Throw a spin | Slight spin correction | Balance |
| Up / Down | Carve to the back / front lane | Throw a Backflip / Frontflip, and still carve. With assist, low airs need Crouch held as well | none | none |
| Grab | none | none | Safety Grab, release before landing | none |
| Grind | none | Locks at the lip when slow and moving sideways | none | Hold to slide, release to drop in |
| Brake | Slow down | Slow down | none | none |

In the ready state the first crouch press drops in. A rider at rest on the flat drops in again on a fresh crouch press. The exact conditions are in [PHYSICS](PHYSICS.md).

## Touch layout

PUMP adds no speed by itself. Like Space, it only holds the crouch; the release does the work.

The buttons appear while a run is active on coarse pointers and on screens up to 700 px wide. Directions sit under the left thumb, actions under the right. The left thumb can slide from one direction to another without lifting. Several buttons work at once.

Losing window focus or changing the screen releases all inputs. Hiding the tab during a run pauses it.

## HUD hints

- The legs panel shows leg length and load. Its band says "EXTEND NOW" while an extension pays off (`pumpWindow` above 0.3), "STAY TALL" or "GET READY" on the way up without such a window, and "GET LOW" otherwise. It never contradicts the coach.
- The coach bubble says "Get low", "Extend now!" or "Tuck to spin. Open to land.", and drops each hint after three successes. After three climbs in a row that miss the coping it says "Release earlier, just as the curve starts" or "Hold the crouch into the curve, then extend" until the next takeoff.
- The ready prompt and the coach name the PUMP button for touch players and the space bar for keyboard players.

- At the apex a tag shows the height. A second tag compares it with the previous landed air, from 0.05 m difference; a bail clears the comparison.
- The line card sits under the score. On small screens it is three pips beside the multiplier, and a finished goal is named for 1.5 s. The goals are in [SCORING](SCORING.md).

## Apex slow motion

`src/main.js` slows the time it feeds to the simulation to 0.55 for 0.35 s of real time, starting about 95 ms before the apex and eased over 60 ms at both ends. It happens on the first air of a run that reaches 2 m, then only on airs of at least 2 m that beat the best landed air of the run by 0.2 m, at most three times per run. `prefers-reduced-motion` turns it off. The physics is unchanged.

## Changing a control

Change these together: the key map in `src/main.js`, the buttons in `src/partials/touch.html`, the HUD labels, the help modal in `src/partials/help.html`, the tests and this file.
