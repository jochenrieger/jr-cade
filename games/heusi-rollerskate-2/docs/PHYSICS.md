# Heusi Rollerskate 2 physics contract

The implementation is `src/sim.js`. Constants in capitals are fields of its tuning table `T` (exported as `RS2.Sim.TUNING`) or of `RS2.Sim.RAMP`. It is a constrained halfpipe model with a tuned rider, not a general rigid-body solver.

## Coordinates and integration

The simulation runs in fixed physics ticks of 1/120 s with gravity 9.81 m/s². `step(dt, input)` accumulates frame time, at most 0.1 s per call, times `PACE`, and runs whole ticks. It uses no clock, no DOM and no random numbers, so equal inputs give equal runs.

### Pace

`PACE` (1.3) is the number of physics seconds per real second; `state.pace` publishes it. Motion, rotation and air time run at that pace. `state.time`, the run clock, the 2 s bail penalty, the slide after a bail, cooldowns, the ending and all input windows count real seconds. In this document a time is a physics time unless it says real. A crossing from takeoff to takeoff takes 2.4 s real at 1 m of air and 2.5 s at 2.5 m.

Signed arc length `s` follows the ramp profile; the sign is the wall.

| Section | Constant | Value |
| --- | --- | --- |
| Flat, each side of the centre | `FLAT` | 3 m |
| Transition radius | `R` | 4 m |
| Vertical wall | `VERT` | 0.5 m |
| Coping height | `H` | 4.5 m |
| Arc length at the start of vert / at the lip | `S_VERT` / `S_LIP` | 9.28 m / 9.78 m |
| Half width of the ramp / rideable | `HALF_W` / `RIDE_W` | 7 m / 6.4 m |

`z` is the lane across the ramp and `vz` its velocity. The integrated speed is the tangential speed of the centre of mass, `vc`; the published `u` is the speed of the skates on the surface. In a transition `u = vc · R / r`, elsewhere they are equal.

A tick that crosses a section boundary is split there, and the transition uses its midpoint angle. Both keep the energy error small, so preserve them when editing the ground step.

## Legs and pumping

The centre of mass is `h = H_MIN + H_RANGE · leg` above the skates: 0.45 m crouched, 0.95 m extended. In a transition it therefore circles at `r = R − h`.

Crouch input sets the target leg length, 0 while held and 1 when released. The leg follows as a critically damped spring with bandwidth `LEG_W` (34 rad/s), at no more than `LEG_V` (5 m/s). On the flat 90% of a stroke takes under 0.18 s real, down or up; under load the extension is slower.

Moving the mass towards the centre of the curve conserves `vc · r`. The polar equation of motion is

```
dvc/dt = −g · sin θ − vc · (dr/dt) / r − losses
```

with θ the angle up the transition and gravity pulling back towards the flat. Extending makes `dr/dt` negative, so the rider speeds up in either direction of travel. Crouching in the transition slows the rider by the same rule. On the flat and on vert the curvature is zero, so leg movement does nothing to speed; that is where to reset. Without Flow assist no other term adds speed on the ramp.

### Leg force limit

Standing still in the curve already costs a load of `g · cos θ + vc² / r`. The legs can carry at most `LEG_G` (4.05) body weights in total. As speed rises, less force is left for the extension; beyond the limit the ramp squashes the rider. This limit, not a speed clamp, is the natural cap on height. `load` publishes the smoothed load in g, which the HUD shows in its legs panel.

`pumpWindow` (0 to 1) says how much an extension would pay now. It is the product of speed, remaining leg travel, force reserve and centripetal load, and zero outside a transition, with straight legs or without real load. It is a hint for the HUD and coach and never feeds back into motion.

### Rating a pass

Each pass through a transition sums its speed gain from leg work. When the pass ends with at least 0.1 m of leg travel, a `pump` event reports the gain in m/s and a rating. The rating divides the gain by the best gain possible on that pass: `perfekt` from `PERFEKT` (0.9), `gut` from `GUT` (0.45), `mau` from −0.2, otherwise `falsch`. The automatic stroke of Flow assist is rated `auto`. At medium speed the release window for `perfekt` on a rising curve is 150 to 250 ms real, part of it just before the curve; with Flow assist it is 120 to 250 ms.

### Cue

`plan` rides ahead from the entry of a transition with the equations of the ground step, fully crouched, and tries a release on every tick. It gives the best gain for the rating and fills `state.cue`:

- `release`: position of the best release on the curve, 0 at the entry and 1 at the exit in the direction of travel
- `zone`: `[from, to]`, the strip that rates `perfekt`

A best release on the flat just before the curve shows as 0. The cue is planned at each curve entry; on the flat it already describes the curve ahead, and in the air the falling curve after the landing. It is `null` on the coping, while bailing and when less than 0.15 m/s can be gained.

### Coping hints

The coach also teaches the coping, each hint three times at most: `grind` from the second time at the lip until the first grind, `arrows` in a grind until the first variant, then `plant` until the first plant.

### Timing help

Three climbs in a row that turn around below the coping bring up a coach hint that ignores the usual limit of three successes and stays until the next takeoff:

- `early` ("Release earlier, just as the curve starts") when the last climb was released in the curve and rated below `perfekt`.
- `late` ("Hold the crouch into the curve, then extend") when all three entered the curve with the legs more than half extended and gained under 0.15 m/s.

Reaching the lip restarts the count.

## Flow assist

`opts.assist` is the settings switch, on by default, and applies from the next run. Flow assist is help on top of the physics: it adds speed and forgives timing. Switched off, the game is the pure simulation described in the other sections, with no help at the lip, in the air or on landing. Pace, ground 180s, the flip gate, the coping tricks and the arrow rules are the same in both; only the windows on the coping are wider with assist.

| Help | Constant | Effect |
| --- | --- | --- |
| Push | `FLOOR_AIR` 0.7 m, `PUSH` 3 m/s² | Below the energy for 0.7 m of air the rider is pushed along the direction of travel. Not while braking, sliding or slower than 1.5 m/s in a curve |
| Free bending | none | Bending the legs in a curve costs no speed. Each curve pays for one full stroke only |
| Straight legs | none | Extended legs lock and hold any load |
| Falling curve | `LEG_G_FALL` 5 | Stronger legs there, so that the second pump of a crossing has a usable window; `FALL_SHARE` (50%) of the gain is paid |
| Automatic stroke | `AUTO` 0.88 | With crouch held through a rising curve the rider extends where 88% of the best gain is left. The held key then counts again after a release or on the flat |
| Perfekt pump | `PUMP_BOOST` | 0.35 m/s extra |
| Weaker strokes | `GUT_SHARE`, `MAU_SHARE` | A stroke below `perfekt` earns 40% of its gain at most, falling to 10% at the lower end of `gut` and below. Judged when the legs start to push |
| Release floor | `GOOD_AIR` 1.9 m, `AUTO_RELEASE_AIR` 1.75 m | A released stroke on a rising curve leads to at least 1.9 m of air when `gut` or better, otherwise 1.75 m, so trying never pays less than holding the key. The missing energy comes in over the upper half of the curve. After two or more crouch presses in the curve it is `HAMMER_AIR` (0.8 m). None while braking |
| Early release | `EARLY` 0.02 s real | A release on the flat earlier than this before the curve is `gut` at best |
| Pop | `POP_GUT`, `POP_PERFEKT` | Lip speed of at least 0.4 or 0.6 m/s, see [Lip and pop](#lip-and-pop) |
| Absorbed landing | `HARD_GUT`, `HARD_PERFEKT` | Less landing loss and 10% more points, see [Landing](#landing) |
| Launch limit | `LAUNCH_MAX` 9.9 m/s | No air above 5 m |

Crouching again in a rising curve, for the pop, does not cost the pump: a release that lasted `STROKE_MIN` (0.18 s real) is paid and rated as if the stroke had been completed.

Rotation is steered by a goal instead of momentum, see [Turning with Flow assist](#turning-with-flow-assist). At landing `ASSIST` (12°) is forgiven: clean up to 30°, survived up to 52°.

| Riding style | Settles near |
| --- | --- |
| No input | 0.7 m |
| Crouch key always held | 1.7 m |
| Crouch on the flat, release anywhere | 2.3 m |
| One timed pump per crossing | 2.8 m |
| Timed on both curves | 3.8 m |
| Both, with pop and absorb | 4.2 m |

## Losses and carving

| Loss | Constant | Value |
| --- | --- | --- |
| Rolling resistance, times load | `ROLL` | 0.0053 |
| Bearing friction, fading out at 3 m/s | `BEARING` | 0.08 m/s² |
| Air drag, times speed² | `DRAG` | 0.0039 per m |
| Toe-stop brake, scaled by load up to 1 g | `BRAKE` | 5.5 m/s² |
| Carving, at full lean | in `stepGround` | 0.35 m/s² |

Losses act on the ground only and never reverse the direction of travel.

Up / Down lean the rider and accelerate `vz` by at most `CARVE` (8 m/s²), limited by load and fading out below 3 m/s. `VZ_MAX` is 5 m/s. The last 0.8 m before `RIDE_W` push the rider back towards the middle.

## Ground 180

`state.pivot` holds `active`, `t` (0 to 1), `dir` (−1 for Left, 1 for Right) and `kind`. The simulation turns `fwd` over `HOP_T` (0.3 s real) and swaps the facing at the end, with a `pivot` event. Speed, direction of travel, pumping and points do not change.

A fresh Left / Right press on the ramp turns the rider right then or not at all. Holding the key adds no second turn, and nothing is kept from the air or from high on the wall.

- Anywhere on the ramp the press starts a `hop`.
- Close to the turning point below the lip (less than half of `HOP_T` away) it is a `kickturn`, and the rider rolls down forwards. A rider rising backwards rolls down forwards there anyway, so that press is dropped.
- On the way up, within `LIP_WINDOW` (0.3 s real) of the lip and with the speed to leave it, the press belongs to the air.
- While a 180 is running, a press is dropped. Nothing is buffered.

There is no 180 on the coping or in a bail. At a takeoff a running 180 completes at once and the pose follows.

## Arrow keys

`arrow` is the one place that decides what a fresh arrow press means. Every press is used once.

| Situation | Left / Right | Up / Down |
| --- | --- | --- |
| Grinding | slide variants | Axle Grind, 5-0 / Soul |
| Rock to Fakie | Rock n' Roll | none |
| Invert | none | Up: Death Drop |
| Grind or Plant held, not on the coping | none | carving only |
| Grab held | as without | Liu Kang / Method in the air, never a flip |
| In the air, also after a hop off a grind | a half turn | a flip |
| On the ramp | 180, or a spin within 0.3 s real of the lip | carving, or a flip within 0.3 s real of the lip |

Held Left / Right keep adding half turns in the air and start a spin at the lip, however long they were held. Held Up / Down only carve once they are older than `LIP_WINDOW` at the lip. An arrow that was pressed on the coping, or held through a grind or plant key, has to be pressed again.

## Lip and pop

At the lip the simulation decides in this order:

1. A sliding bail turns around with half its speed.
2. A waiting grind or plant press: a [coping trick](#coping-tricks) starts, at any speed.
3. Upward speed plus pop below `MIN_AIR_V` (1.1 m/s): the rider stalls and rolls back in.
4. Otherwise the rider takes off.

Pop is `POP` (0.3) times the leg extension rate at that instant. A leg still extending at the lip adds height; one that is already straight adds nothing.

With Flow assist a crouch released in the last `TIMED` (0.12 s real) before the lip is a timed pop: `perfekt` within `TIMED_PERFEKT` (0.07 s real), otherwise `gut`. `takeoff.pop` carries the grade and `takeoff.bonus` the speed it added. The legs must still be bent, and only one crouch press since the flat may have come in the curve. Hammering the key earns nothing.

## Air and angular momentum

Height is ballistic: `H + v0 · t − g · t² / 2`. The rider lands on the wall they left, and `vz` carries through the air.

Up and Down together, or both pressed within `LIP_WINDOW` before the lip, throw nothing. A flip needs a predicted apex of at least `FLIP_MIN_APEX` (1.5 m) and enough time. A press that has neither raises `flipBlocked { need, late }` once; `late` tells that only the time was missing.

A full tuck or opening takes `TUCK_TIME` (0.15 s).

### Turning with Flow assist

The rider commits to whole half turns or whole flips and always finishes them:

- Tap Left or Right: one 180. Every further tap adds one.
- Hold: another half turn follows as long as it fits. Let go and the current one is the last.
- Tap Up or Down: one flip. Held and tucked: a second one.
- The other direction adds nothing while the rider spins. Once the spin has settled it turns back.

| Rate | Open | Tucked |
| --- | --- | --- |
| Spin, `SPIN_OPEN` 6.5 rad/s, `SPIN_TUCK` 0.41 | 6.5 rad/s (8.5 per real second) | 11 rad/s (14.3 per real second) |
| Flip, `FLIP_OPEN` 0.7 turns/s, `TUCK_FLIP` 0.65 | 0.7 turns/s | 2 turns/s |

`SPIN_UP` (80 rad/s²) brings a spin up to speed in 0.06 s real and slows it down at the goal. A key pressed within `LIP_WINDOW` before the lip, or held over it, starts at the full open rate.

A turn starts only if it fits the air time that is left at 15% above the current rate (`CATCH_UP`), with `SETTLE` (0.14 s) to spare. The first 180 may run 50% faster (`CATCH_UP_180`), the first flip at up to `FLIP_CATCH_UP` (8 rad/s), and the first turn may still miss `SPIN_SHORT` (0.35 rad). A press that does not fit raises `spinLate`. A turn once begun arrives in time: when the rider opens too early it runs faster than the open rate.

Reachable with the key held from 0.05 s real after the takeoff, tucked until 0.2 s real before the touchdown:

| Spin | Open from | Tucked from |
| --- | --- | --- |
| 180 | 0.2 m | 0.2 m |
| 360 | 1.7 m | 1 m |
| 540 | 3.5 m | 1.7 m |
| 720 | not reached | 2.5 m |
| 900 | not reached | 3.5 m |
| 1080 | not reached | 4.8 m |

`state.spin` holds `dir`, `target` and `done` in degrees since the current direction began, `aligned` (a landing now would be clean) and `late` (a press was refused in the last 0.5 s real). `state.flipTarget` counts the flips the rider is committed to. `spinGoal { target }` marks each added half turn.

### Turning without Flow assist

An arrow adds angular momentum while it is held: `THROW_FULL` (0.18 s) for a full throw of `YAW_OPEN` (0.75 turns/s) or `FLIP_OPEN` (0.7 turns/s), which is also the limit. The last 0.25 s before the lip (`THROW_BUF`) count for a spin. Released, the rider keeps turning; the opposite arrow takes momentum away. Tucking divides the rate by the remaining inertia (`TUCK_YAW` 0.55, `TUCK_FLIP` 0.65 removed). Nothing settles by itself. `spin.target` is the half turn in progress.

## Landing

The spin is measured against the nearest half turn, the flip against the nearest full turn. The larger error decides, after the Flow assist allowance.

| Condition at touchdown | Result |
| --- | --- |
| Error up to `CLEAN` (18°) | clean |
| Error up to `SKETCHY` (40°) | sketchy |
| Larger error | bail, `rotation` |
| Grab held for at least 0.1 s | bail, `grab`, above 1 m or while tucked over 0.6; otherwise sketchy |
| Tuck over 0.6 | bail, `tuck`, above 3.2 m; otherwise sketchy |

The rider keeps `RET_BASE` (97%) to `RET_BEST` (99.5%) of the takeoff speed, more with longer legs, or `RET_TUCK` (94%) when still tucked. A sketchy landing loses another 5 points. An odd number of half turns swaps the facing. `fakie` is the facing relative to travel; it changes the look, not speed or points.

`land.fakie` tells whether the rider rolls away backwards.

### Landing with Flow assist

- A crouch press in the last `PREP` (0.25 s real) prepares the legs and does not tuck.
- Pressed in the last 0.12 s real, held at touchdown and with a clean rotation, it is an absorbed landing: `land.absorb` is `perfekt` within 0.07 s real, otherwise `gut`. It keeps the full speed and earns 10% more points.
- Without rotation a tucked landing is not punished.
- Airs above 1.5 m lose extra speed: `RET_HARD` (0.04) times the square of the metres above it, as a share of the takeoff speed. An absorbed landing takes 80% (`gut`) or 60% (`perfekt`) of that loss.

### Grabs

`state.grabTrick` names the grab while the key is held: `safety` by default, `cannonball` when tucked, `liukang` or `method` after a fresh Up or Down. Up or Down may come in the same tick as Grab. Each grab counts for itself from 0.2 s. The key must be released before the touchdown; the time it was held runs on through a change of pose.

## Coping tricks

`mode` is `grind` for grinds and slides and `lip` for stalls and plants. `state.lip` describes the trick:

- `kind`: `grind`, `stall`, `plant`, or `null` away from the coping
- `trick`, `name`, `variants`: current id, its name with the prefix "Fakie" where it applies, and all ids of this visit
- `t`, `progress`, `green`, `inGreen`: real seconds, release timeline from 0 to 1, the green strip on it (`null` when the exit is automatic)
- `dir`, `fakie`, `fromAir`: travel along `z`, approach with the chest away from the wall, start out of an air
- `hand`: planted hand on the coping, plants only

`pos` stays on the coping. `n` and `fwd` carry the body axis: upright in a grind or stall, upside down in a plant.

### Getting on

A grind or plant press counts at the contact when it came at most `LIP_BUFFER` (0.28 s real, without Flow assist `LIP_BUFFER_PURE` 0.12 s) before. With Flow assist a key that is still held counts however early it was pressed. Each press starts one trick at most; of two waiting keys the later one wins. Grind works from below and out of an air, whose landing is judged and paid first. Plant works from below only, with less than 1.5 m/s sideways (`PLANT_VZ`) and a climb of 1.8 to 9 m/s (`PLANT_V`), without assist 2.5 to 8 m/s, measured without the pop.

A key released within `TAP` (0.18 s real) of the contact was a tap. The visit starts as the held trick and turns into the tapped one:

| Key | Held | Tapped |
| --- | --- | --- |
| Grind, from below | 50-50 | Rock to Fakie |
| Grind, out of an air | 50-50 | Toe Stop Stall |
| Plant | Invert | Handplant 180 |

### Grinds and slides

The rider travels with the sideways drift, else with the carve, else towards the middle, and away from an end closer than 1.5 m. The speed is at least `GRIND_PUSH` (2.2 m/s), without assist 1 m/s. Friction is `GRIND_MU` (0.07) times the factor `mu` of the variant in `TRICKS`. The grind is over at `GRIND_STOP` (0.4 m/s) or at `RIDE_W`. `progress` is the share of that predicted travel and stays steady when a variant changes the friction. There is no balance; `state.grind.balance` is always 0.

Every grind starts as a 50-50. Up gives Axle Grind, then 5-0. Down gives Soul. Left gives Frontside Slide, Right Backside Slide, and the arrow of the current slide again Backslide.

Two variants are at least `SWITCH_GAP` (0.15 s real) apart. Up to two faster presses wait for their turn.

A crouch press hops off with `HOP_V`: 3.4 m/s (0.59 m of air) the first time, 2.6 m/s (0.34 m) the second. The landing returns the banked speed. A grind can catch the coping again. `lip.hop` tells whether another hop is left.

A visit lasts until the skates are back on the transition, however often the rider hops and locks again. It allows two hops and pays each trick once.

### Stalls and plants

Stalls last `STALL_T` (0.45 s real), a Handplant 180 and a Death Drop 0.55 s, then they exit alone. A Rock n' Roll gets at least 0.25 s for its turn. An Invert is let go in green, 0.5 to 1.4 s after the plant (`INVERT_GREEN`), without assist 0.6 to 1.2 s; at `INVERT_MAX` (1.6 s) it is a bail with reason `lip`. Up in green starts the Death Drop. An Up press before the green uses up that chance.

A Rock to Fakie rolls away backwards, every other exit forwards.

### Exit speed

The lip speed, including the pop, is banked at the contact. The exit returns a share of it, at least 1.2 m/s:

| `lipEnd.exit` | When | Share |
| --- | --- | --- |
| `perfekt` | Released in green: 45 to 90% of the travel (`GRIND_GREEN`), without assist 55 to 85% | 94% |
| `early` | Released before green | 80% |
| `auto` | With assist: a grind released after green or ridden to the end | 80% |
| `auto` | Stalls, Handplant 180, Death Drop | 94% |
| `hop` | Hopped off a grind | 94% in green, otherwise 80% |
| `sketchy` | Without assist: a grind released after green or ridden to the end. Always: an Invert let go after green | 70% |

With Flow assist the share never exceeds what a clean landing at that speed returns, so a line of coping tricks neither climbs nor collapses against the same line of airs.

## Bail and recovery

A bailed air puts the rider at the lip with `BAIL_KEEP` (60%) of the takeoff speed; a bailed coping trick the same share of the banked speed. They slide down the ramp for `BAIL_T` (1.1 s real) with sliding friction `BAIL_MU` (0.06) and no steering, then roll on with the remaining speed, enough to ride back into the air. Penalties are in [SCORING](SCORING.md).

A rider who has almost stopped on the flat has nothing to pump against. After 0.8 s real below 0.4 m/s, a fresh crouch press drops them in from the lip again. With Flow assist the push gets them rolling by itself.

## State boundaries

`phase` runs `ready → run → ending → done`. In `ready` the rider waits on the deck, and the first crouch press drops in at `DROP_V` (2 m/s). In `ending` the clock or the lives are used up:

- Out of lives: the run finishes when the last slide ends.
- Out of time: the rider rides on until the next landing, or for `END_T` (3 s real). An air or coping trick in progress is never cut off. No coping trick starts any more.

`mode` is `ground`, `air`, `grind`, `lip` or `bail`. The short pose blend across a mode change affects the published pose only, not the motion state.

The simulation owns every position, velocity, score and timer. Rendering, audio and HUD read `state` and the events from `drainEvents()`. Pausing and hit-stop work by not calling `step`. Squash, camera, field of view, shake, speed lines, trails, particles and flashes exist only in `src/render.js`. That file keeps its own copy of the ramp profile, so a geometry change must be made in both files.

## What the tests pin down

`tests/sim.test.cjs` plays the simulation with bots and prints their settled height, best air, score and medal.

Pure simulation, Flow assist off:

| Bot or case | Target |
| --- | --- |
| Passive, legs straight | never gets air, peaks shrink, comes to rest |
| Naive, crouched on the flat only | 0.3 m of air within 4 walls, settles at 1 to 2.4 m |
| Expert, best timing found by search | at least 3 m and never over 5 m |
| Expert with 9 g legs | over 1 m higher, so the leg limit is the cap |
| Anti-pump, crouched in the transitions | lower than passive on each of the first four walls |
| No losses, locked legs | energy within 1% over 20 s |

Flow assist on:

| Bot or case | Target |
| --- | --- |
| No input | settles at 0.5 to 0.9 m, no medal |
| Crouch always held | 1.5 to 1.75 m, strokes rated `auto`, medal |
| Released 120 ms early (`mau`), 60 ms early (`gut`), 150 ms late | more points than the held key, no more than timed pumping |
| Careless release | 1.9 to 2.45 m, at least 12,000 points |
| One timed pump | 2.6 to 3.2 m, silver |
| Timed on both curves | 3.5 to 4.2 m |
| No input, hammering, held, 120 ms early, 60 ms early, one timed pump, both curves, pop and absorb | each settles higher and scores more than the one before |
| Mashing arrows, holding one, or alternating spin and flip with the crouch key held | below 100,000 points |
| Holding one arrow, with or without a grab, one timed pump per crossing | below 100,000 points |
| Random Left / Right, one timed pump per crossing | no gold |
| Taps and holds in turn, one timed pump per crossing | gold |
| Two pumps, pop, absorb | 3.8 to 4.5 m, silver and `goldBlocked`; gold with spins |
| 160 mixes of pump, pop and absorb timing | nobody above 5 m |
| Hammering the crouch key | stays below the held key |
| Timed pop and absorb | pay; a mistimed pop costs at most 10 cm, a mistimed absorb nothing |
| Pop after a perfekt pump | the pump stays `perfekt` |
| Release inside `cue.zone` / past it | `perfekt` / not `perfekt` |
| Any press from 0.3 s real before the lip to the touchdown, 0.2 to 4.8 m, open or tucked | lands clean, no turn on the ramp afterwards |
| Spin heights | as in [Turning with Flow assist](#turning-with-flow-assist) |
| Random presses in the air, three runs of 40 s | no 180 on the ramp without a press on the ramp |

Both:

| Bot or case | Target |
| --- | --- |
| Pace | a ride shrinks by `PACE`, the clock does not |
| 180 hop | one per press, toggles `fakie`, speed within 1% |
| A press after a fakie landing, from the lip down | turns at once, forwards after `HOP_T` |
| Kickturn, key held or tapped for 100 ms | rolls down forwards |
| Flip throw below / above the gate | one `flipBlocked` / flips |
| Up / Down held for carving through the lip | no flip, no `flipBlocked` |
| 2 m air | a tucked 540 and a tucked Backflip land clean; an open spin gives at most 360°, a tap with assist 180 |
| 1.7 m air | an open Backflip bails without assist only |
| Coping tricks from below, 0.6 to 9.5 m/s (plants 3 and 7.5) | all reachable |
| Grind and Toe Stop Stall out of an air | reachable, a plant is not |
| Early, green, overheld grind | returns 80%, 94%, 80% with assist and 70% without |
| Each arrow in each situation | exactly the meaning in [Arrow keys](#arrow-keys) |
| A coping trick on every wall | lip speed within 25 cm of air of the same rider without them |
| Hop, 180 with a Method, back onto the coping | two hops per visit, under a third of a mixed line's score |
| One coping trick only | no gold, no bail |
| Alternating 360 and tucked 540 | above airs without rotation and above untucked spin and flip combos |
| Release time sweep at 7 to 9 m/s | `perfekt` window 120 to 250 ms real |
| Bail from 1.5 to 3 m, then naive riding | back in the air after 1.5 to 5.5 s real |

## When changing physics

- State the unit and the intended effect of the constant.
- Run the Node suite first. If a bot target must move, change the target and this table on purpose, in the same change.
- Try both walls, low and high speed, lateral motion, assist on and off, pause, and the clock running out in the air, on the coping and in a bail.
- Keep the ramp copy in `src/render.js`, the HUD load limit in `src/main.js`, the help modal, [CONTROLS](CONTROLS.md) and [SCORING](SCORING.md) in step.
- Follow [TESTING](TESTING.md) for the browser suite and the visual checks.
