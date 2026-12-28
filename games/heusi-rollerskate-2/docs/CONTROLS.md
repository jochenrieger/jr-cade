# Heusi Rollerskate 2 controls

Input is a set of ten held flags: `crouch`, `left`, `right`, `up`, `down`, `legs`, `grab`, `plant`, `grind` and `brake`. `src/main.js` merges keyboard and touch into them, and `src/sim.js` interprets them. The simulation detects fresh crouch presses itself, so key repeat has no effect.

| Input | Keyboard | Touch |
| --- | --- | --- |
| Crouch / tuck / hop | Space | PUMP (reads TUCK in the air, HOP in a grind while a hop is left) |
| Left / Right | ← → | ← → (read 180 on the ramp, SPIN in the air) |
| Up / Down | ↑ ↓ | ↑ ↓ (read CARVE on the ramp, FLIP in an air high enough) |
| Legs | A | LEGS |
| Grab | S | GRAB |
| Plant | D | PLANT |
| Grind / stall | F or X | GRIND |
| Brake (toe stop) | Shift | none |
| Pause, or close a panel | Escape | pause button |
| Restart | Backspace | restart buttons in the pause and results panels |
| Mute | B | sound button |
| Start from the menu or results | Enter | start button |

## Main menu

Choose a skater and a mode, then press **Enter** or tap **Start Run**. The first crouch still drops you in. **Main Menu** on the results page returns to the deck. **Again** starts a fresh run without the camera move.

**Your name** accepts up to 14 characters. It is optional and saved locally as `playerName` in `heusi-rollerskate-2:v1`. While editing, **Enter** starts the selected run and all game shortcuts stay inactive. Clearing the field restores the crowd’s "GO!" sign. Changing the name keeps the same personal bests.

The speaker button toggles sound. During play on phones, open **Pause** and **Sound & settings** to mute. The camera button saves the ramp as a PNG.

## Letters choose the body part, arrows choose the version

| Key | Body part | On the coping | In the air |
| --- | --- | --- | --- |
| Space | Spring of the legs | Hop off | Tuck |
| ← → | | Truck or plate versions | Spin |
| ↑ ↓ | | Versions | Flip; with A or S held, the version |
| A | Legs, plates | Tap: Frontside Stall. Hold: Frontside Slide, → Backside Slide, ↑ Backslide, ↓ Fastslide | Hold: Straddle Air, ↑ Straight Leg Air, ↓ Zen Air |
| S | Hand to skate | | Hold: Safety Grab, ↑ Liu Kang, ↓ Method, with Space Cannonball |
| D | Hand to coping | Tap: Handplant 180. Hold: Invert, ↑ in green Death Drop | |
| F or X | Trucks | Tap: Rock to Fakie, ← → Rock n' Roll; out of an air Toe Stop Stall. Hold: 50-50, ↑ Axle Grind, ↑ again 5-0, ↓ Soul | |

Release A and S before landing. Timing, in real time:

- A spin tap is a press shorter than 250 ms from a straight stand. It finishes its 180
- A flip released before 90° swings back
- A coping tap lasts up to 180 ms
- A pressed within 280 ms of the coping is a slide, an older hold is a leg trick
- ← and → do nothing during a truck grind. Slides are on A
- Holding the other of A and F switches between trucks and plates, releasing it returns to the held one
- A and S turn fresh ↑ and ↓ presses into versions. A flip already running continues

## What each input does

| Input | Ramp | At the lip | Air | Coping |
| --- | --- | --- | --- | --- |
| Crouch | Held: go low. Released: extend. With pump help, a key held through the curve strokes automatically | Released just before the lip: pop | Tuck, turn faster. Pressed just before touchdown: soft landing | Fresh press in a grind or slide: hop off, at most twice per visit |
| Left / Right | Fresh press: 180 at once, or nothing when too high on the wall | Held: the spin starts at half its rate | Spin while held, stop on release. A tap under 250 ms finishes a 180 | Change the trick |
| Up / Down | Carve to the back / front lane | Fresh press: Backflip / Frontflip. A held carve never flips | Fresh press: flip while held, stop on release, from 1.5 m predicted apex. Released before 90° it swings back. With Legs or Grab held: change that trick | Change the trick |
| Legs | none | Held: slide. Tapped: Frontside Stall | Held: leg trick, release before landing. Pressed right before the coping: slide | Release in the green zone |
| Grab | none | none | Hold for a grab, release before landing | none |
| Grind | none | Held: grind. Tapped: stall | Held to the coping: grind. Tapped at the coping: Toe Stop Stall | Release in the green zone |
| Plant | none | Tapped: Handplant 180. Held: Invert | none | Invert: release in the green zone |
| Brake | Slow down | Slow down | none | none |

In the ready state the first crouch press drops in. A rider at rest on the flat drops in again on a fresh crouch press. The exact conditions are in [PHYSICS](PHYSICS.md).

No arrow press is stored: one made in the air never turns the rider on the ramp. Only a tapped 180 is finished for the player; no other turn is refused or completed. At touchdown the larger error of spin (to the nearest 180) and flip (to the nearest full turn) decides: clean up to 16°, sketchy up to 36°, else a bail. A turn still running at touchdown is sketchy at best.

**Landing help** in the settings is saved as `help` and applies from the next run. `easy` and `real` (default) include pump help; `pure` has no help at all. The magnet that straightens the last degrees is in [PHYSICS](PHYSICS.md). A save with the former `assist` switch loads as `real` or `pure`.

While Grind or Plant is held, during a late press of Legs, and on the coping, arrows only change tricks: no spin, flip or 180.

Points, limits and time windows are in [PHYSICS](PHYSICS.md) and [SCORING](SCORING.md).

## Touch layout

PUMP adds no speed by itself. Like Space, it only holds the crouch; the release does the work.

The buttons appear while a run is active on coarse pointers and on screens up to 700 px wide. Directions sit under the left thumb, actions under the right. The left thumb can slide from one direction to another without lifting. Several buttons work at once. The four letter buttons sit above PUMP in keyboard order: LEGS, GRAB, PLANT, GRIND. On the coping, and in the air with LEGS or GRAB held, the direction buttons name the trick they start. They also do so before the contact while `state.lip.pending` names an armed coping key.

Losing window focus or changing the screen releases all inputs. Hiding the tab during a run pauses it.

## Input timing

The page reads the inputs in the same frame in which it steps the simulation. A tap stays down until the simulation has been fed 1/50 s, so it also counts at high refresh rates and in slow motion. Frames of up to 0.25 s are simulated in full. Hit-stop lasts 30 to 60 ms and only follows a landing or bail with an impact above 0.5, never a rotation in the air.

## HUD hints

- On the coping a ring beside the rider fills up to the end of the trick. Its green arc is the release window; the ring pulses while a release counts as perfect. The trick name sits above it. A perfect lock or a paid change flashes the name. Beyond that at most one hint shows: the coach on the arrows, or a short release hint until three perfect exits. Points, records, goals and the countdown digits wait; the timer keeps running in its badge.
- When a coping trick ends, a line names every trick of the visit with length, points and exit: PERFECT EXIT, EARLY, SKETCHY, HOP, or AUTO when pump help ends an overheld grind. An air that led into the visit and the hops within it join the same line when they held a trick or a turn. On screens up to 700 px wide in portrait the height meter hides on the coping.
- The trick book lists every trick of `RS2.Sim.TRICKS` with its input and ticks the landed ones. It opens from the splash and the results. Trick ids are stored in the browser.
- The legs panel shows leg length and load. In a curve its band becomes a timing strip from `state.cue`: a marker for the rider, a lime zone that grades as perfect and a tick on the best release. Elsewhere, or without a cue, the band shows text.
- Pump chips read AUTO, GOOD, PERFECT, WEAK or WRONG with the speed change. AUTO explains the lime zone during the first three runs.
- In a spin a ring beside the rider shows where the turn would stop if the key were let go now: the needle is `state.spin.stop`, the small dot the current angle. Green and amber arcs mark clean and sketchy around every landing position. The centre is lime, amber or pink after `state.spin.grade` and shows the landing the needle points at, such as 360. A flip has its own smaller ring from `state.flip`, with one landing position per full turn.
- From the first turn of an air (`state.spin.dir`, `state.flip.dir` or a held spin key) to the landing only the needle rings speak. Height tag, trick strip, pop and pump chips, WHOOSH!, line card toasts, coach, countdown digits and pending points are held. An air without a turn shows them as they come.
- The landing of a turned air is one line: tricks, height, points and a grade: CLEAN!, PERFECT +10%, FULL SEND!, RECORD!, or the fault such as SKETCHY 27° OFF or SKETCHY STILL TURNING. A bail names its reason beside the rider, and so does a sketchy straight air.
- Tags beside the rider name a 180, a pop, a soft landing and a flip refused for lack of height (at most once per 6 s). A perfect pump since the last landing, then a perfect pop and a perfect landing show FULL SEND.
- FAKIE appears beside the multiplier while the rider rolls backwards.
- The coach teaches pump, lime zone, grind, grind variants, plant, 180 and pop on the ramp, and spin, needle, tucked spin, flip, leg tricks and grabs, and soft landing in the air, each group in this order, one bubble at a time. A lesson ends after two successes or ten showings, stored in the browser. One showing lasts at most 4 s, a lesson shows at most three times per run, and the bubble hides while the player already does what it asks or rides fakie, where the FAKIE badge gives the hint. The grind lesson waits for the second time at the lip, the plant lesson for the first grind. The needle, tuck, flip and trick lessons wait for two landed spins, the flip lesson for an air that allows one. All air lessons show before the turn starts. The soft landing lesson hides during spins and flips. Grind variants appear only in a grind or slide. Pop and soft landing need pump help. During the pump lessons, and after the last one, climbs that keep missing the coping bring up "Release earlier, just as the curve starts" or "Hold the crouch into the curve, then extend".
- The ready prompt and the coach name the PUMP button for touch players and the space bar for keyboard players.
- At the apex of a straight air a tag shows the height. A second tag compares it with the previous landed air, from 0.05 m difference; a bail clears the comparison.
- The line card sits under the score. On small screens it is three pips beside the multiplier, and a finished goal is named for 1.5 s. The goals are in [SCORING](SCORING.md).

## Slow beat

After every fifth clean landing in a row `src/main.js` slows the time it feeds to the simulation to 0.6 for 0.22 s of real time, eased over 50 ms at both ends. It runs only on the ramp, after the landing is judged, and ends with the ground contact. Airs and coping tricks always run at normal speed. `prefers-reduced-motion` turns it off. A bail, a sketchy landing or a new run restarts the count; airs below 0.25 m do not count.

## Last trick and outro

- At zero the timer reads LAST TRICK until the score locks. The trick in progress, or the next one, has full control and full scoring
- At the lock (`finish`, phase `outro`) bests are saved and play input ends. The touch buttons, coach, legs panel, line card and score fade
- A fresh Enter, Space, click or tap opens the results from 0.6 s after the lock. Earlier presses are ignored, because players pump right after a landing. A key or finger still down from the landing never does
- Backspace restarts at any point, Escape pauses the outro
- The cover shows the skater at the apex of the last air. The page keeps one candidate picture: the apex of each air in the final 4 s or after zero overwrites it, zero on the ramp or the coping drops it, a crash replaces it. Without one the pose is taken, 0.45 s in, when the fists are up. It is lettered once at the lock, shown in the corner and moved to the results page, where SAVE COVER downloads it as a PNG. Its issue number is the number of the run, the same on the results page and the crowd's placard
- 0.4 s after the pose the score counts up once in 1.2 s. Medals stamp over each other at their thresholds, records follow. Height Hunt counts metres. Zero reads ONE MORE?
- `prefers-reduced-motion`: static cover, score and stamps from the lock, results after 2 s
- Free Skate has no outro

The page calls `render.outro({ stage, medal, best, bailed, mode, issue })` with stage `lock` and `pose`, and `render.outro(null)` when the results close or a run restarts.

## Changing a control

Change these together: the key map in `src/main.js`, the buttons in `src/partials/touch.html`, the HUD labels, the help modal in `src/partials/help.html`, the tests and this file.
