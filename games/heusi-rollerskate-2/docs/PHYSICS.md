# Heusi Rollerskate 2 physics contract

The implementation is `src/sim.js`. Constants in capitals are fields of its tuning table `T` (exported as `RS2.Sim.TUNING`) or of `RS2.Sim.RAMP`. It is a constrained halfpipe model with a tuned rider, not a general rigid-body solver.

## Coordinates and integration

The simulation runs at a fixed 120 Hz (`DT = 1/120` s) with gravity 9.81 m/s². `step(dt, input)` accumulates frame time, at most 0.1 s per call, and runs whole ticks. It uses no clock, no DOM and only a seeded random generator, so equal inputs give equal runs.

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

Crouch input sets the target leg length, 0 while held and 1 when released. The leg follows as a critically damped spring with bandwidth `LEG_W` (15 rad/s), at no more than 3.2 m/s.

Moving the mass towards the centre of the curve conserves `vc · r`. The polar equation of motion is

```
dvc/dt = −g · sin θ − vc · (dr/dt) / r − losses
```

with θ the angle up the transition and gravity pulling back towards the flat. Extending makes `dr/dt` negative, so the rider speeds up in either direction of travel. Crouching in the transition slows the rider by the same rule. On the flat and on vert the curvature is zero, so leg movement does nothing to speed; that is where to reset. No other term adds speed on the ramp.

### Leg force limit

Standing still in the curve already costs a load of `g · cos θ + vc² / r`. The legs can carry at most `LEG_G` (4.05) body weights in total. As speed rises, less force is left for the extension; beyond the limit the ramp squashes the rider. This limit, not a speed clamp, is the natural cap on height. `load` publishes the smoothed load in g, which the HUD shows in its legs panel.

`pumpWindow` (0 to 1) says how much an extension would pay now. It is the product of speed, remaining leg travel, force reserve and centripetal load, and zero outside a transition, with straight legs or without real load. It is a hint for the HUD and coach and never feeds back into motion.

### Rating a pass

Each pass through a transition sums its speed gain from leg work. When the pass ends with at least 0.1 m of leg travel, a `pump` event reports the gain in m/s and a rating. The rating divides the gain by the best gain possible on that pass, found by replaying it from its entry speed, fully crouched, over a range of release times: `perfekt` from 0.9, `gut` from 0.45, `mau` from −0.2, otherwise `falsch`. At medium speed the release window for `perfekt` is 150 to 250 ms wide.

### Timing help

Three climbs in a row that turn around below the coping bring up a coach hint that ignores the usual limit of three successes and stays until the next takeoff:

- `early` ("Release earlier, just as the curve starts") when the last climb was released in the curve and rated below `perfekt`.
- `late` ("Hold the crouch into the curve, then extend") when all three entered the curve with the legs more than half extended and gained under 0.15 m/s.

Reaching the lip restarts the count.

## Losses and carving

| Loss | Constant | Value |
| --- | --- | --- |
| Rolling resistance, times load | `ROLL` | 0.0053 |
| Bearing friction, fading out at 3 m/s | `BEARING` | 0.08 m/s² |
| Air drag, times speed² | `DRAG` | 0.0037 per m |
| Toe-stop brake, scaled by load up to 1 g | `BRAKE` | 5.5 m/s² |
| Carving, at full lean | in `stepGround` | 0.35 m/s² |

Losses act on the ground only and never reverse the direction of travel.

Up / Down lean the rider and accelerate `vz` by at most `CARVE` (5.5 m/s²), limited by load and fading out below 3 m/s. `VZ_MAX` is 4.5 m/s. The last 0.8 m before `RIDE_W` push the rider back towards the middle.

## Lip and pop

At the lip the simulation decides in this order:

1. A sliding bail turns around with half its speed.
2. Grind held, upward speed below 2.2 m/s and at least 1 m/s sideways: the rider locks a grind.
3. Upward speed plus pop below `MIN_AIR_V` (1.1 m/s): the rider stalls and rolls back in.
4. Otherwise the rider takes off.

Pop is `POP` (0.3) times the leg extension rate at that instant. A leg still extending at the lip adds height; one that is already straight adds nothing.

## Air and angular momentum

Height is ballistic: `H + v0 · t − g · t² / 2`. The rider lands on the wall they left, and `vz` carries through the air.

Rotation is thrown on the ramp. The last 0.22 s of direction input before the lip (`THROW_BUF`, 26 ticks) are summed, and 0.18 s (`THROW_FULL`) gives a full throw. That sets the angular momentum, which stays constant apart from a small air torque.

| Axis | Open rate at full throw | Inertia removed by a full tuck | Fastest rate |
| --- | --- | --- | --- |
| Spin | `YAW_OPEN` 0.75 turns/s | `TUCK_YAW` 0.55 | 1.67 turns/s |
| Flip | `FLIP_OPEN` 0.7 turns/s | `TUCK_FLIP` 0.65 | 2 turns/s |

Tucking divides the rate by the remaining inertia. A full tuck or opening takes `TUCK_TIME` (0.15 s). Left / Right in the air add `AIR_TORQUE` (1.2 rad/s²) on the spin axis only, enough for a correction and not for a trick.

## Landing

The spin is measured against the nearest half turn, the flip against the nearest full turn. The larger error decides, after the assist allowance.

| Condition at touchdown | Result |
| --- | --- |
| Error up to `CLEAN` (18°) | clean |
| Error up to `SKETCHY` (40°) | sketchy |
| Larger error | bail, `rotation` |
| Grab held for at least 0.1 s | bail, `grab`, above 1 m or while tucked over 0.6; otherwise sketchy |
| Tuck over 0.6 | bail, `tuck`, above 3.2 m; otherwise sketchy |

The rider keeps `RET_BASE` (97%) to `RET_BEST` (99.5%) of the takeoff speed, more with longer legs, or `RET_TUCK` (94%) when still tucked. A sketchy landing loses another 5 points. An odd number of half turns swaps the facing. `fakie` is the facing relative to travel; it changes the look, not speed or points.

### Assist

The setting is on by default and applies from the next run. It does three things:

- At takeoff it scales the spin by 0.8 to 1.15 so that an open rider meets the nearest half turn. Throws too weak for a half turn are held to a small angle.
- At takeoff it checks a flip thrown without crouch held at the lip. If the open rotation over the predicted air time is under `FLIP_MIN` (308°), the flip does not start; above `FLIP_MAX` (385°) it is slowed to that angle. Carving into the lip therefore never causes a slam. Crouch held at the lip commits to the flip and keeps the full throw, except below 0.45 m of air, where it stays a small angle.
- At landing it forgives `ASSIST` (12°). With it, a landing is clean up to 30° and survives up to 52°.

It never adds speed or height.

## Coping Grind

A grind stops the ramp motion and slides along the coping with the lateral speed. Friction is `GRIND_MU` (0.05). Balance is an unstable pendulum with seeded noise; Left / Right push it back, and reaching ±1 is a bail.

It ends when the player releases Grind, when lateral speed drops below 0.4 m/s, or at `RIDE_W`. The rider then drops in at 1.2 m/s, facing down the ramp, and cannot lock again for 0.4 s.

## Bail and recovery

A bailed air puts the rider at the lip with `BAIL_KEEP` (60%) of the takeoff speed; a bailed grind leaves 1.2 m/s. They slide down the ramp for `BAIL_T` (1.5 s) with sliding friction `BAIL_MU` (0.06) and no steering, then roll on with the remaining speed, enough to ride back into the air. Penalties are in [SCORING](SCORING.md).

A rider who has almost stopped on the flat has nothing to pump against. After 0.8 s below 0.4 m/s, a fresh crouch press drops them in from the lip again.

## State boundaries

`phase` runs `ready → run → ending → done`. In `ready` the rider waits on the deck, and the first crouch press drops in at 1 m/s. In `ending` the clock or the lives are used up:

- Out of lives: the run finishes when the last slide ends.
- Out of time: the rider rides on until the next landing, or for `END_T` (3 s). An air or grind in progress is never cut off.

`mode` is `ground`, `air`, `grind` or `bail`. The short pose blend across a mode change affects the published pose only, not the motion state.

The simulation owns every position, velocity, score and timer. Rendering, audio and HUD read `state` and the events from `drainEvents()`. Pausing and hit-stop work by not calling `step`. Squash, camera, field of view, shake, speed lines, trails, particles and flashes exist only in `src/render.js`. That file keeps its own copy of the ramp profile, so a geometry change must be made in both files.

## What the tests pin down

`tests/sim.test.cjs` plays the simulation with bots:

| Bot or case | Target |
| --- | --- |
| Passive, legs straight | never gets air, peaks shrink, comes to rest |
| Naive, crouched on the flat only | 0.3 m of air within 4 walls, settles at 1 to 2.3 m |
| Expert, best timing found by search | at least 3 m and never over 5 m |
| Expert with 9 g legs | over 1 m higher, so the leg limit is the cap |
| Anti-pump, crouched in the transitions | lower than passive on each of the first four walls |
| No losses, locked legs | energy within 1% over 20 s |
| 2 m air | a tucked 540 and a tucked Backflip land clean; open spin gives at most 360° |
| 0.8 m air | an open Backflip bails without assist, or with crouch held at the lip |
| Open flip throw with assist, 0.3 to 3.8 m | never bails; does not flip up to 1.5 m |
| Expert who grabs every air and never rotates | stays below gold |
| Stronger pumping without rotation, over 80,000 points | silver, `goldBlocked` |
| Spin plus alternating flips, never tucked | below the bot that alternates 360 and tucked 540 |
| Release time sweep at 7 to 9 m/s | `perfekt` window 150 to 250 ms |
| Bail from 1.2 to 3 m, then naive riding | back in the air after 2.5 to 5.5 s |

## When changing physics

- State the unit and the intended effect of the constant.
- Run the Node suite first. If a bot target must move, change the target and this table on purpose, in the same change.
- Try both walls, low and high speed, lateral motion, assist on and off, pause, and the clock running out in the air, on the coping and in a bail.
- Keep the ramp copy in `src/render.js`, the HUD load limit in `src/main.js`, the help modal, [CONTROLS](CONTROLS.md) and [SCORING](SCORING.md) in step.
- Follow [TESTING](TESTING.md) for the browser suite and the visual checks.
