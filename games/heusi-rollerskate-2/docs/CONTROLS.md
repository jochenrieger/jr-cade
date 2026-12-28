# Heusi Rollerskate 2 controls

Input is a set of nine held flags: `crouch`, `left`, `right`, `up`, `down`, `grab`, `grind`, `plant` and `brake`. `src/main.js` merges keyboard and touch into them, and `src/sim.js` interprets them. The simulation detects fresh crouch presses itself, so key repeat has no effect.

| Input | Keyboard | Touch |
| --- | --- | --- |
| Crouch / tuck / hop | Space | PUMP (reads TUCK in the air, HOP in a grind while a hop is left) |
| Left / Right | ← → | ← → (read 180 on the ramp, SPIN in the air) |
| Up / Down | ↑ ↓ | ↑ ↓ (read CARVE on the ramp, FLIP in an air high enough) |
| Grab | S or G | GRAB |
| Grind / stall | F or X | GRIND |
| Plant | D | PLANT |
| Brake (toe stop) | Shift | none |
| Pause, or close a panel | Escape | pause button |
| Restart | R | restart buttons in the pause and results panels |
| Mute | B | sound button |
| Start from the menu or results | Enter | start button |

## What each input does

| Input | Ramp | At the lip | Air | Coping |
| --- | --- | --- | --- | --- |
| Crouch | Held: go low. Released: extend. With Flow assist, a key held through the curve strokes automatically | Released just before the lip: pop | Tuck, spin faster. Pressed just before touchdown: soft landing | Fresh press in a grind: hop off, at most twice per visit |
| Left / Right | Fresh press: 180 at once, or nothing when too high on the wall | Held: the spin starts at full speed | Tap: 180. Hold: keep spinning. Let go: the current half turn finishes | Change the trick |
| Up / Down | Carve to the back / front lane | Fresh press: Backflip / Frontflip. A held carve never flips | Fresh press: one flip, hold and tuck for a double, from 1.5 m predicted apex. With Grab held: change the grab | Change the trick |
| Grab | none | none | Hold for a grab, release before landing | none |
| Grind | none | Held: grind. Tapped: stall | Held to the coping: grind. Tapped at the coping: Toe Stop Stall | Release in the green zone |
| Plant | none | Tapped: Handplant 180. Held: Invert | none | Invert: release in the green zone |
| Brake | Slow down | Slow down | none | none |

In the ready state the first crouch press drops in. A rider at rest on the flat drops in again on a fresh crouch press. The exact conditions are in [PHYSICS](PHYSICS.md).

No arrow press is stored: one made in the air never turns the rider on the ramp. With Flow assist a half turn that no longer fits the air is refused. With Flow assist off, letting go does not settle the spin.

While Grind or Plant is held, and on the coping, arrows only change tricks: no spin, flip or 180.

## Coping and grab tricks

| Trick | Input |
| --- | --- |
| 50-50 | Hold Grind at the coping |
| Axle Grind, then 5-0 | ↑, then ↑ again in a grind |
| Soul | ↓ in a grind |
| Frontside Slide / Backside Slide | ← / → in a grind |
| Backslide | ← or → again in a slide |
| Rock to Fakie | Tap Grind at the coping from below |
| Rock n' Roll | ← or → during the rock |
| Toe Stop Stall | Tap Grind when landing on the coping out of an air |
| Handplant 180 | Tap Plant at the coping |
| Invert | Hold Plant at the coping, release in green |
| Death Drop | ↑ during an Invert, in green |
| Safety Grab | Hold Grab in the air |
| Liu Kang / Method | Grab, then ↑ / ↓ |
| Cannonball | Grab while tucked |

Points, limits and time windows are in [PHYSICS](PHYSICS.md) and [SCORING](SCORING.md).

## Touch layout

PUMP adds no speed by itself. Like Space, it only holds the crouch; the release does the work.

The buttons appear while a run is active on coarse pointers and on screens up to 700 px wide. Directions sit under the left thumb, actions under the right. The left thumb can slide from one direction to another without lifting. Several buttons work at once. On the coping, and in the air with GRAB held, the direction buttons name the trick they start.

Losing window focus or changing the screen releases all inputs. Hiding the tab during a run pauses it.

## Input timing

The page reads the inputs in the same frame in which it steps the simulation. A tap stays down until the simulation has been fed 1/120 s, so it also counts at high refresh rates and in slow motion. Frames of up to 0.25 s are simulated in full. Hit-stop lasts 35 to 70 ms and only follows a landing or bail with an impact above 0.5.

## HUD hints

- On the coping a ring beside the rider fills up to the end of the trick. Its green arc is the release window; the ring pulses while a release counts as perfect. The trick name sits above it. A short release hint shows until three perfect exits.
- When a coping trick ends, a line names every trick of the visit with length, points and exit: PERFECT EXIT, EARLY, SKETCHY, HOP, or AUTO when Flow assist ends an overheld grind. On screens up to 700 px wide in portrait the ring also shows the points, and the height meter hides on the coping.
- The trick book lists every trick of `RS2.Sim.TRICKS` with its input and ticks the landed ones. It opens from the splash and the results. Trick ids are stored in the browser.
- The legs panel shows leg length and load. In a curve its band becomes a timing strip from `state.cue`: a marker for the rider, a lime zone that grades as perfect and a tick on the best release. Elsewhere, or without a cue, the band shows text.
- Pump chips read AUTO, GOOD, PERFECT, WEAK or WRONG with the speed change. AUTO explains the lime zone during the first three runs.
- In a spin or flip a readout below the rider shows the turn so far and the committed goal, such as "↺ 360° → 540°" or "FLIP 1 → 2". It is amber while turning and lime once the whole turn is done and a landing would be clean. A spin or flip refused for lack of time shows TOO LATE, once per air, also past the touchdown.
- Tags beside the rider name a 180, a pop, a soft landing and a flip refused for lack of height (at most once per 6 s). A perfect pump since the last landing, then a perfect pop and a perfect landing show FULL SEND.
- FAKIE appears beside the multiplier while the rider rolls backwards.
- The coach teaches pump, lime zone, grind, grind variants, plant, 180 and pop on the ramp, and spin, tucked spin, flip and soft landing in the air, each group in this order, one bubble at a time. A lesson ends after two successes or ten showings, stored in the browser. One showing lasts at most 4 s, a lesson shows at most three times per run, and the bubble hides while the player already does what it asks or rides fakie, where the FAKIE badge gives the hint. The grind lesson waits for the second time at the lip, the plant lesson for the first grind. The tuck and flip lessons wait for two landed spins, the tuck lesson also for a running spin, the flip lesson for an air that allows one. The soft landing lesson hides during spins and flips. Grind variants appear only in a grind. Pop and soft landing need Flow assist. During the pump lessons, and after the last one, climbs that keep missing the coping bring up "Release earlier, just as the curve starts" or "Hold the crouch into the curve, then extend".
- The ready prompt and the coach name the PUMP button for touch players and the space bar for keyboard players.
- At the apex a tag shows the height. A second tag compares it with the previous landed air, from 0.05 m difference; a bail clears the comparison.
- The line card sits under the score. On small screens it is three pips beside the multiplier, and a finished goal is named for 1.5 s. The goals are in [SCORING](SCORING.md).

## Apex slow motion

`src/main.js` slows the time it feeds to the simulation to 0.55 for 0.35 s of real time, starting about 95 ms of real time before the apex and eased over 60 ms at both ends. It happens on the first air of a run that reaches 2 m, then only on airs of at least 2 m that beat the best landed air of the run by 0.2 m, at most three times per run. `prefers-reduced-motion` turns it off. The physics is unchanged.

## Changing a control

Change these together: the key map in `src/main.js`, the buttons in `src/partials/touch.html`, the HUD labels, the help modal in `src/partials/help.html`, the tests and this file.
