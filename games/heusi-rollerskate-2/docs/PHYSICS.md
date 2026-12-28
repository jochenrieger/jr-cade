# Heusi Rollerskate 2 physics contract

The implementation is `src/sim.js`. Constants in capitals are fields of its tuning table `T` (exported as `RS2.Sim.TUNING`) or of `RS2.Sim.RAMP`. It is a constrained halfpipe model with a tuned rider, not a general rigid-body solver.

## Coordinates and integration

The simulation runs in fixed physics ticks of 1/120 s with gravity 9.81 m/s². `step(dt, input)` accumulates real frame time, at most 0.1 s per call, and runs whole ticks. A tick lasts 1/120 s divided by the current pace. It uses no clock, no DOM and no random numbers, so equal inputs give equal runs.

### Pace

The pace is the number of physics seconds per real second. `state.pace` publishes the one of the next tick.

| Where | Constant | Pace |
| --- | --- | --- |
| Ramp, coping, bail | `PACE` | 1.3 |
| Air | `AIR_PACE` | 1, blended from and to `PACE` over `AIR_EDGE` (0.15 s) after the takeoff and before the touchdown |

The pace changes how long something lasts, never how high or how far it goes. `state.time`, the run clock, the 1 s bail penalty, the slide after a bail, cooldowns, the ending, all input windows and the time left in the air count real seconds. In this document a time is a physics time unless it says real.

| Height | Air, real | Takeoff to takeoff, real |
| --- | --- | --- |
| 1 m | 0.87 s | 2.6 s |
| 1.8 m | 1.18 s | |
| 2.5 m | 1.40 s | 2.8 s |
| 3.3 m | 1.60 s | |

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

Flow assist is the pump help on top of the physics: it adds speed and forgives timing. `opts.help` decides about it together with the [landing help](#landing-help): on for `easy` and `real`, off for `pure`. Without it the game is the pure simulation described in the other sections. Pace, ground 180s, rotation, judging, the coping tricks and the arrow rules are the same in both; only the grind and plant windows on the coping are wider with assist.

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

## Letters and arrows

The letters choose the body part, the arrows the version. `arrow` is the one place that decides what a fresh arrow press means. A press is used once and keeps its meaning while it is held.

| Situation | Left / Right | Up / Down |
| --- | --- | --- |
| Grind on the trucks | none | Axle Grind, again 5-0 / Soul |
| Slide on the plates | Frontside Slide / Backside Slide | Backslide / Fastslide |
| Rock to Fakie | Rock n' Roll | none |
| Invert | none | Up: Death Drop |
| A lock is pending (`lip.pending`) | kept for the lock: the version it starts with | the same |
| Grind or Plant held without a pending lock | none | carving only |
| Grab held | as without | Liu Kang / Method in the air, never a flip |
| Legs held | as without | Straight Leg Air / Zen Air in the air, never a flip |
| In the air, also after a hop off a grind | spin | flip |
| On the ramp | 180, or a spin within 0.3 s real of the lip | carving, or a flip within 0.3 s real of the lip |

A turn that began before a letter was pressed goes on. Held Left / Right start a spin at the lip, however long they were held. Held Up / Down only carve once they are older than `LIP_WINDOW` at the lip. An arrow that was pressed on the coping, or held on the ramp together with Grind or Plant, has to be pressed again.

## Lip and pop

At the lip the simulation decides in this order:

1. A sliding bail turns around with half its speed.
2. A waiting grind or plant press: a [coping trick](#coping-tricks) starts, at any speed.
3. Upward speed plus pop below `MIN_AIR_V` (1.1 m/s): the rider stalls and rolls back in.
4. Otherwise the rider takes off.

Pop is `POP` (0.3) times the leg extension rate at that instant. A leg still extending at the lip adds height; one that is already straight adds nothing.

With Flow assist a crouch released in the last `TIMED` (0.12 s real) before the lip is a timed pop: `perfekt` within `TIMED_PERFEKT` (0.07 s real), otherwise `gut`. `takeoff.pop` carries the grade and `takeoff.bonus` the speed it added. The legs must still be bent, and only one crouch press since the flat may have come in the curve. Hammering the key earns nothing.

## Air and rotation

Height is ballistic: `H + v0 · t − g · t² / 2`. The rider lands on the wall they left, and `vz` carries through the air.

Hold to turn, let go to stop, land straight. The same model applies to every help level:

- Held Left / Right spin, held Up / Down flip, for as long as the key is down. No press is refused for lack of time and nothing ends by itself.
- A release lets the turn settle: one eased way to its end angle, see [Settling](#settling).
- A spin press shorter than `SPIN_TAP` (0.25 s real, counted from the takeoff at the earliest) finishes its 180, open or tucked. This needs a rider who is not turning and stands straight. More taps during that 180 change nothing.
- A flip released before 90° swings back upright.

| Rate per physics second | Open | Tucked |
| --- | --- | --- |
| Spin, `SPIN_OPEN`, `SPIN_TUCK` 0.37 | 7.5 rad/s, 430° | 11.9 rad/s, 682° |
| Flip, `FLIP_OPEN`, `FLIP_TUCK` 0.4 | 1.2 turns/s, 432° | 2 turns/s, 720° |

At `AIR_PACE` 1 these are the real rates, too; at both ends of the air they show up to 1.3 times faster. `TURN_UP` (60 rad/s²) brings an open turn up to speed in 0.13 s. An arrow held over the lip starts at half the rate (`TURN_PRE`), and a tap within `LIP_WINDOW` before the lip has its 180 coming. A full tuck or opening takes `TUCK_TIME` (0.15 s).

A flip needs a fresh press and a predicted apex of at least `FLIP_MIN_APEX` (1.5 m); below it `flipBlocked { need }` reports the press. Up and Down together, or both pressed within `LIP_WINDOW` before the lip, turn nothing.

### Settling

After a release the turn eases from its rate ω to rest on a cubic curve with a known end. Without help it covers `ω · SETTLE / 2` in `SETTLE` (0.16 s): 34° from an open spin, 55° from a tucked one. The landing help only moves the end point. For a way `d` the settle takes `2 · d / ω`, at least `SETTLE_MIN` (0.1 s) and at most `SETTLE_MAX` (0.19 s), but never less than `1.5 · d / ω`. Below that the rate would have to rise; it never does after a release.

- The help moves the end by at most `ω · (SETTLE_FAR · 2/3 − SETTLE / 2)`, 40° from an open spin, so a slow turn is not dragged along and no settle exceeds `SETTLE_FAR` (0.26 s).
- With `easy` an end point behind the rider makes the turn swing back a little.
- A tapped 180 turns on at up to the open rate until it can settle on its half turn. On a small air it settles later and shorter, just before the touchdown.
- A flip under 90° takes `SWING_BACK` (0.4 s) back upright.

In a 2 m air with the arrow pressed before the lip, an open 360 and a tucked 540 are over after 0.9 s real and stand for the last 0.3 s.

### Landing help

A magnet moves the end of the settle towards the nearest half turn or full flip, by no more than its reach (`MAGNET`):

| `opts.help` | Reach below 540° | Reach from 540° | Pump help |
| --- | --- | --- | --- |
| `easy` | 40° | 25° | on |
| `real` (default) | 18° | 0° | on |
| `pure` | 0° | 0° | off |

`opts.assist` is still read when `help` is missing: `false` means `pure`, anything else `real`. `state.help` publishes the level.

### Needle

`state.spin` and `state.flip` tell what the landing would be if every key were let go now. The simulation runs the same motion ahead to the touchdown, settle, magnet and remaining air included.

- `dir`: sign of the turn so far; the angles below count in this direction
- `done`, `rate`: degrees turned, degrees per real second
- `stop`: angle at which the turn would stop, or at the touchdown if that comes first
- `err`, `grade`: degrees off the nearest straight landing at `stop`, and `clean`, `sketchy` or `bail`

`spin.target` (`stop` rounded to 180), `spin.aligned` (`grade` is `clean`) and `state.flipTarget` (flips at `stop`) are derived from them.

## Landing

The spin is measured against the nearest half turn, the flip against the nearest full turn. The larger error decides. Only the turns counted at the touchdown are paid.

| Condition at touchdown | Result |
| --- | --- |
| Error up to `CLEAN` (16°) | clean |
| Error up to `SKETCHY` (36°), or still turning | sketchy |
| Larger error | bail, `rotation` |
| Grab or leg trick held for at least 0.1 s | bail, `grab`, above 1 m or while tucked over 0.6; otherwise sketchy |
| Tuck over 0.6 | bail, `tuck`, above 3.2 m; otherwise sketchy |

`land` carries `spinErr`, `flipErr`, the larger one as `angleErr`, and `turning`.

The rider keeps `RET_BASE` (97%) to `RET_BEST` (99.5%) of the takeoff speed, more with longer legs, or `RET_TUCK` (94%) when still tucked. A sketchy landing loses another 5 points. An odd number of half turns swaps the facing. `fakie` is the facing relative to travel; it changes the look, not speed or points. `land.fakie` tells whether the rider rolls away backwards.

### Landing with Flow assist

- A crouch press in the last `PREP` (0.25 s real) prepares the legs and does not tuck.
- Pressed in the last 0.12 s real, held at touchdown and with a clean rotation, it is an absorbed landing: `land.absorb` is `perfekt` within 0.07 s real, otherwise `gut`. It keeps the full speed and earns 10% more points.
- Without rotation a tucked landing is not punished.
- Airs above 1.5 m lose extra speed: `RET_HARD` (0.04) times the square of the metres above it, as a share of the takeoff speed. An absorbed landing takes 80% (`gut`) or 60% (`perfekt`) of that loss.

### Grabs and leg tricks

`state.grabTrick` names the grab while Grab is held: `safety` by default, `cannonball` when tucked, `liukang` or `method` after a fresh Up or Down. `state.legTrick` does the same for Legs: `straddle`, `straightleg` after Up, `zen` after Down. The arrow may come in the same tick as the letter. Only one of the two is active: of two held letters the later press counts, and letting go of it brings back the other one.

Each trick counts for itself from 0.2 s. The letter must be released before the touchdown; the time it was held runs on through a change of pose. A Legs press in the last `LIP_BUFFER` (0.28 s real) of the air is no leg trick but locks a slide. A Legs key still held from the coping does nothing until it is pressed again.

## Coping tricks

`mode` is `grind` for grinds and slides and `lip` for stalls and plants. `state.lip` describes the trick:

- `kind`: `grind`, `stall`, `plant`, or `null` away from the coping
- `pending`: the lock that is about to happen, see [Getting on](#getting-on)
- `trick`, `name`, `variants`: current id, its name with the prefix "Fakie" where it applies, and all ids of this visit
- `t`, `progress`, `green`, `inGreen`: real seconds, release timeline from 0 to 1, the green strip on it (`null` when the exit is automatic)
- `dir`, `fakie`, `fromAir`: travel along `z`, approach with the chest away from the wall, start out of an air
- `hand`: planted hand on the coping, plants only
- `exit`: `{ t, x }` during the [drop-in](#drop-in) after a trick, otherwise `null`: real seconds since the release and the share of the way down, 0 to 1

`pos` stays on the coping. `n` and `fwd` carry the body axis: upright in a grind or stall, upside down in a plant.

### Getting on

A grind or plant press counts at the contact when it came at most `LIP_BUFFER` (0.28 s real, without Flow assist `LIP_BUFFER_PURE` 0.12 s) before. With Flow assist a key that is still held counts however early it was pressed. A Legs press always counts for `LIP_BUFFER` and never longer: an older hold is a leg trick. Each press starts one trick at most; of several waiting keys the latest one wins. Grind and Legs work from below and out of an air, whose landing is judged and paid first. Plant works from below only, with less than 1.5 m/s sideways (`PLANT_VZ`) and a climb of 1.8 to 9 m/s (`PLANT_V`), without assist 2.5 to 8 m/s, measured without the pop.

`lip.pending` is `slide`, `grind` or `plant` from the moment the contact is at most `LIP_BUFFER` away and such a press will catch it, otherwise `null`. The contact time is exact in the air and an estimate on the way up. The lock is decided before the arrows are read: a fresh arrow no longer spins, flips or changes a leg trick. The first one is the version the grind or slide starts with, or the turn out of a rock; a second one follows after `SWITCH_GAP`. A pending plant drops them. A turn that is already running goes on.

A key released within `TAP` (0.18 s real) of the contact was a tap. The visit starts as the held trick and turns into the tapped one:

| Key | Held | Tapped |
| --- | --- | --- |
| Grind, from below | 50-50 | Rock to Fakie |
| Grind, out of an air | 50-50 | Toe Stop Stall |
| Legs | Frontside Slide | Frontside Stall |
| Plant | Invert | Handplant 180 |

### Grinds and slides

The rider travels with the sideways drift, else with the carve, else towards the middle, and away from an end closer than 1.5 m. The speed is at least `GRIND_PUSH` (2.2 m/s), without assist 1 m/s. The rider sits for `LOCK_HOLD` (0.04 s real) before moving. Friction is `GRIND_MU` (0.07) times the factor `mu` of the variant in `TRICKS`. The grind is over at `GRIND_STOP` (0.4 m/s) or at `RIDE_W`. `progress` is the share of that predicted travel and stays steady when a variant changes the friction. There is no balance; `state.grind.balance` is always 0.

Grind rides on the trucks: it starts as a 50-50, Up gives Axle Grind, then 5-0, Down gives Soul. Legs rides on the plates: it starts as a Frontside Slide, Right gives Backside Slide, Left goes back, Up gives Backslide, Down Fastslide.

Pressing the other letter during the ride switches between trucks and plates, to the 50-50 or the Frontside Slide. The letter pressed last rules. Letting go of it returns to the other one if that is still held, otherwise it is the exit.

Two variants, family switches included, are at least `SWITCH_GAP` (0.2 s real) apart. Up to two faster arrow presses wait for their turn.

A crouch press hops off with `HOP_V`: 3.4 m/s (0.59 m of air) the first time, 2.6 m/s (0.34 m) the second. The landing returns the banked speed. A grind can catch the coping again. `lip.hop` tells whether another hop is left.

A visit lasts until the skates are back on the transition, however often the rider hops and locks again. It allows two hops and pays each trick once.

### Stalls and plants

Stalls last `STALL_T` (0.55 s real), a Handplant 180 `HANDPLANT_T` (0.65 s) and a Death Drop `DROP_T` (0.55 s), then they exit alone. A Rock n' Roll gets at least 0.25 s for its turn. An Invert is let go in green, 0.5 to 1.4 s after the plant (`INVERT_GREEN`), without assist 0.6 to 1.2 s; at `INVERT_MAX` (1.6 s) it is a bail with reason `lip`. Up in green starts the Death Drop. An Up press before the green uses up that chance.

A Rock to Fakie rolls away backwards, every other exit forwards.

### Exit speed

The lip speed, including the pop, is banked at the contact. The exit returns a share of it, at least 1.2 m/s, after a hop with the landing, otherwise on the way down:

| `lipEnd.exit` | When | Share |
| --- | --- | --- |
| `perfekt` | Released in green: 45 to 90% of the travel (`GRIND_GREEN`), without assist 55 to 85% | 94% |
| `early` | Released before green | 80% |
| `auto` | With assist: a grind released after green or ridden to the end | 80% |
| `auto` | Stalls, Handplant 180, Death Drop | 94% |
| `hop` | Hopped off a grind | 94% in green, otherwise 80% |
| `sketchy` | Without assist: a grind released after green or ridden to the end. Always: an Invert let go after green | 70% |

With Flow assist the share never exceeds what a clean landing at that speed returns, so a line of coping tricks neither climbs nor collapses against the same line of airs.

### Drop-in

Every exit except a hop and a bail is a drop-in: the rider starts down the wall from rest, on the pace of the ramp, and gravity does the rest. A grind keeps 40% of its speed along the coping.

- `REPAY` (95%) of the energy of the returned speed `v` comes back over `REPAY_WAY` (5.29 m of body travel, from the lip to the flat). With `x` as the share of that way, the acceleration on top of gravity is `0.95 · v² / (2 · 5.29) · smooth(x / 0.75) · (1 − smooth((x − 0.9) / 0.1)) / 0.575`
- Gravity and repayment together stay below `DROP_MAX` (13 m/s², 2.25 g in real time). What does not fit under it is lost
- A Death Drop pushes off with `DROP_PUSH` (0.25 m/s), under the same limit and out of the same energy
- The push of Flow assist waits until the drop-in is over
- Braking gives the rest of the energy away
- The pump in the falling curve works as always, and its cue knows the energy still to come

From the release to the flat it takes 0.75 to 0.85 s real, however fast the rider came. When the exit locks the run, nothing is paid back.

## Bail and recovery

A bailed air puts the rider at the lip with a share of the takeoff speed; a bailed coping trick with the same share of the banked speed. They slide down the ramp with sliding friction and no steering, then roll on with the remaining speed. Penalties are in [SCORING](SCORING.md).

| | Constant | With Flow assist | `pure`, constants with `_PURE` |
| --- | --- | --- | --- |
| Speed kept | `BAIL_KEEP` | 50% | 60% |
| Sliding friction | `BAIL_MU` | 0.15 | 0.06 |
| Slide, real | `BAIL_T` | 1.3 s | 1.1 s |

A bail costs momentum. Until the next lip contact Flow assist lifts less:

- A released stroke is lifted to `BAIL_AIR` (1.1 m) at most instead of 1.9 m. A well timed pump adds its own gain on top
- The automatic stroke earns `BAIL_AUTO` (70%) of its gain and is lifted to the 0.7 m of the push
- Only a release after the slide (`recover`) is a stroke. Without one, or with a release during the slide, there is no lift, only the push

| After a bail from 1 to 4.9 m or from the coping | Next air, real | Heights of the next three airs |
| --- | --- | --- |
| No input | 2.2 to 4.2 s | up to 0.7, 0.7, 0.7 m |
| Crouch held | 2.1 to 2.2 s | 0.7, 1.4, 1.45 m |
| One timed pump | 2.0 to 2.2 s | 1.3, 2.1, 2.6 m |
| Timed on both curves | 2.0 to 2.2 s | 1.3, 3.0, 4.0 m |

A rider who has almost stopped on the flat has nothing to pump against. After 0.8 s real below 0.4 m/s, a fresh crouch press drops them in from the lip again. With Flow assist the push gets them rolling by itself.

## State boundaries

`phase` runs `ready → run → ending → outro → done`. In `ready` the rider waits on the deck, and the first crouch press drops in at `DROP_V` (2 m/s).

### Last trick and lock

When the clock reaches zero, `lastTrick` is emitted and `ending` begins, with full control and full points for one last trick:

- An air or coping trick in progress is never cut off. From the ground the next air or coping trick counts, a coping trick from below only
- The run locks at the landing, at the exit from the coping (after a hop at its landing) or at the bail
- A rider who has not left the ground after `END_T` (3 s real) is locked while rolling, but not on the way up to an air

In Height Hunt the third bail locks at once. At the lock the result is frozen and `finish { result }` is emitted, once per run. Nothing after it changes score, result or records.

`finish()` ends a run without an outro: the same event, then `done`. The shell uses it for Free Skate.

### Outro

`state.outro` is `{ t, stage }`, real seconds since the lock and the stage, and `null` before. An autopilot takes over, on the ramp pace; every input is ignored. It cannot launch or score.

| Stage | What happens |
| --- | --- |
| `roll` | The rider rolls down, forwards or fakie. A bailed one stays in `mode` `bail` and slides home |
| `stop` | The toe stop drags with the force that ends at the centre of the flat, from the place where that takes `HOME_BRAKE` (7 m/s²). On the flat the drag eases out on the cubic of a [settling](#settling) turn. A bailed rider gets up at the end, with `recover` |
| `pose` | At rest, from `POSE_T` (2 s) after the lock, or once at rest if that is later. Emits `pose { medal, best, bailed }`: `best` is a new best score, in Height Hunt a new best height; `bailed` says that the last trick was a bail |

- A rider too fast to stop in time (over `HOME_HARD`, 14 m/s²) crosses the flat, turns on the other wall below `HOME_TOP` and stops on the way back
- A rider with little energy (`HOME_LOW`), or slowly on the way out on the flat (`HOME_TURN`), glides to the centre on the same cubic
- From the lip it takes about 1.5 s, from anywhere at most 3 s

`POSE_HOLD` (2.4 s) after the pose the phase becomes `done` and `outroEnd` is emitted. `skipOutro()` does that at any time of the outro without touching the result, and nothing outside of it.

`mode` is `ground`, `air`, `grind`, `lip` or `bail`. The short pose blend across a mode change affects the published pose only, not the motion state.

`state.prev` holds `pos`, `n`, `fwd`, `com`, `yaw` and `pitch` of the tick before, `state.alpha` (0 to 1) how far the frame is into the next tick. The renderer blends from `prev` to the current pose by `alpha`. At a takeoff `prev.yaw` and `prev.pitch` restart at 0 with the new turn, and after a drop-in from rest `prev` is the new place.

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
| Mashing every key, or holding arrows into the ground, with the crouch key held | fewer points than the held key alone |
| Two pumps, pop, absorb | 3.8 to 4.5 m, silver and `goldBlocked`; gold with spins |
| 160 mixes of pump, pop and absorb timing | nobody above 5 m |
| Hammering the crouch key | stays below the held key |
| Timed pop and absorb | pay; a mistimed pop costs at most 10 cm, a mistimed absorb nothing |
| Pop after a perfekt pump | the pump stays `perfekt` |
| Release inside `cue.zone` / past it | `perfekt` / not `perfekt` |
| Players with timing errors over 90 s | bronze, silver and gold as in [SCORING](SCORING.md#modes-and-medals) |
| Random keys, also on a timed pump | no gold |

Both:

| Bot or case | Target |
| --- | --- |
| Pace | a ride shrinks by `PACE`, the clock does not; lip to lip on the ramp stays within 1% of its reference |
| Air of 1.8 m | 1.10 to 1.20 s real, on the run clock, too; the pace blends at both ends |
| Open 360, tucked 540 at 2 m | clean, over within 0.95 s real, settled for at least 0.25 s; the open rate stays below 560° per real second |
| The same keys at 30, 60 and 120 Hz | the same run |
| `state.prev`, `state.alpha` | the tick before, the way into the next |
| 180 hop | one per press, toggles `fakie`, speed within 1% |
| A press after a fakie landing, from the lip down | turns at once, forwards after `HOP_T` |
| Kickturn, key held or tapped for 100 ms | rolls down forwards |
| Flip press below / above the gate | one `flipBlocked` / a flip |
| Up / Down held for carving through the lip | no flip, no `flipBlocked` |
| Held key | turns at the rates above until the touchdown, mostly a bail and never clean |
| Release | settles over 34° and 55°, the rate never rises; a tap lands a 180; a flip under 90° swings back |
| Needle, 0.6 to 4.8 m, all help levels | grade equals the landing, `err` within 2° |
| Sketchy landing, bail | −0.5 on the multiplier, ×1 and 1 s |
| Coping tricks from below, 0.6 to 9.5 m/s (plants 3 and 7.5) | all reachable |
| Grind and Toe Stop Stall out of an air | reachable, a plant is not |
| Lock, released exit | sits 20 to 50 ms real; from rest at the pace of the ramp, a hop has no drop-in |
| Every trick released at 4, 6 and 8 m/s, both walls and stances, with and without assist | to the flat in 0.75 to 0.85 s real, at most 2.25 g along the ramp, no step in speed above 0.3 m/s in a tick |
| Early, green, overheld grind | returns 80%, 94%, 80% with assist and 70% without, less the 5% of energy |
| Last grind on either wall | home from rest on the coping within 3 s real |
| Each arrow in each situation, each pair of letter and arrow | exactly the meaning in [Letters and arrows](#letters-and-arrows) |
| Grind and Legs in one visit | family switch both ways, back on release, each bonus once |
| Legs 230 ms and an arrow 160 ms before the contact, from the air and from below | the slide of that arrow, no turn |
| A coping trick on every wall | lip speed within 25 cm of air of the same rider without them |
| Hop, 180 with a Method, back onto the coping | two hops per visit, under a third of a mixed line's score |
| One coping trick only | no gold, no bail |
| Alternating open and tucked spins | above airs without rotation |
| Release time sweep at 7 to 9 m/s | `perfekt` window 120 to 250 ms real |
| Bail from 1.5 to 3 m, then naive riding | back in the air after 1.5 to 5.5 s real |
| Bail from 1 to 4.9 m and from an Invert, Flow assist | next air after 1.9 to 2.4 s real when holding or pumping, first pumped air 1 to 1.5 m, second one of both pumps over 2.7 m; without input within 6 s and never higher than with it |
| The same with `pure` | its own values, unchanged |
| Outro from 200 states | at rest at the centre within 3 s real, no launch; `lastTrick`, `finish`, `pose`, `outroEnd` once each and in this order |
| Random keys in the outro, `skipOutro` at every tick | the same result |
| Clock at zero in an air, a grind, a hop, a bail; the third bail | locks at the landing, the exit, the landing, the bail |

Landings of players who aim for a straight stop and let go with a normally distributed error (standard deviation 80 ms, help `real`, airs of 1 to 4 m, open where the turn fits, otherwise tucked). Every release tick is flown and weighted, so the numbers carry no noise:

| Turn | Landed, clean or sketchy |
| --- | --- |
| 180 as a tap | 95 to 100% |
| 360 | 78 to 86% |
| 540 | 55 to 70% |
| 720 | 40 to 60% |
| Flip | 72 to 88% |
| Double flip | 32 to 55% |
| 720 tucked, error 40 ms | at least 70% |

The suite prints the whole table, also for errors of 40 and 130 ms and for `easy` and `pure`.

## When changing physics

- State the unit and the intended effect of the constant.
- Run the Node suite first. If a bot target must move, change the target and this table on purpose, in the same change.
- Try both walls, low and high speed, lateral motion, all help levels, pause, and the clock running out in the air, on the coping and in a bail.
- Keep the ramp copy in `src/render.js`, the HUD load limit in `src/main.js`, the help modal, [CONTROLS](CONTROLS.md) and [SCORING](SCORING.md) in step.
- Follow [TESTING](TESTING.md) for the browser suite and the visual checks.
