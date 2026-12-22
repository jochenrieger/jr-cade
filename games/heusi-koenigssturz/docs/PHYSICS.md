# Physics and rules

`src/sim.js` is a pure state machine at 120 Hz (`DT = 1/120`). `create({ mode, seed, king })` returns the state, `step(S, input)` advances one tick. Randomness comes from the seed only, so seed plus input reproduces a run. Units are metres, seconds and radians. Nothing outside `step` writes to the state; presentation reads it and consumes `S.events`.

## Ramp

| | |
| --- | --- |
| Cross-section | 6 m flat, two quarter circles of radius 4, 0.5 m vert: coping at 4.5 m, walls at x = ±7 |
| Position on the ramp | signed arc length `s`, tangent speed `u`; half length `L` ≈ 9.783 |
| Gravity | 14, ×0.6 while \|vy\| < 3 (hang time) |

The legs always deliver at least 6.2 m/s at the coping, so the rider never stands still and never needs to pump just to keep going.

## Launch

Holding pump crouches. Letting go on the way up grades the pop by the time left to the coping; each launch moves the speed a share towards the target of its grade.

| Grade | Window | Target speed | Share |
| --- | --- | --- | --- |
| perfekt | ≤ 0.115 s before, or ≤ 0.09 s after the coping | 15.5 | 0.46 |
| gut | ≤ 0.26 s before | 12 | 0.36 |
| keiner | earlier (`early`), or not at all | 7 | 0.25 |

Holding the steering key towards the middle at the coping adds 4.4 m/s sideways. Air steering accelerates with 27 m/s² up to 9 m/s.

**Handplant.** The 360 key pressed within 0.3 s before the coping and held. Release after 0.3 s to leave, after 0.95 s (green) for a full-speed perfect pop and 900 points instead of 300. Longer than 1.5 s is a fall.

**Arschbombe.** Pump pressed in the air dives with at least 10 m/s. In the transition it returns speed (`turbo`), on the flat it slams for 250 points and collects everything within 5.2 m.

## Tricks

Flip 0.56 s, 360 0.46 s, kickflip 0.34 s; a grab counts from 0.12 s and pays for as long as it is held. Tricks of different kinds overlap. A held flip or 360 key starts another rotation only if there is air left for it; a fresh press always starts one.

A landing with more than 20 % of a flip, 27 % of a 360 or 0.12 s of a kickflip unfinished is a fall: the pot and the factor are gone, 1.25 s on the ground, never the end of the run.

| Landing | When | Pot |
| --- | --- | --- |
| sauber | all tricks finished | ×1 |
| knapp | last trick finished < 0.24 s before touchdown | ×1.5 |
| wacklig | a rotation just short of complete, or still grabbing | ×0.6 |
| hart | faster than 13 m/s straight onto the flat without a dive | half |

## Score

Backflip 400, frontflip 450, 360 300, kickflip 200, grab 150 plus 320 per second, 45 per metre of height, hit 500 × damage × hits in this flight, fruit 50, gold 250, full wave 500, spray can 250, returned seed 200, knockout 2000 + 500 × level.

Points from the air go into the pot. Landing pays pot × factor (×2 during the frenzy). The factor rises by one with every landed flight that had a trick or a hit, up to ×10. Repeating a trick within a flight pays +50 % each time (at most +200 %); a trick from the previous flight pays 60 %.

The meter fills by 3 per perfect pop, 5 per hit, 0.8 per fruit, 20 per gold fruit, 4 per wave and returned seed, 3 per can, and 3 per different trick landed (at most 12).

## König Granat

Hit points 3, 5, 7, 9, 12, then +2 per level. He hangs about 2.9 m above the coping, higher up to level 4, and sways widely on levels 2, 5, 8 … and from level 4 on.

- **Loaded hit.** Every finished trick adds to `load`. A touch with `load > 0` or a running trick (`armed`) does damage and spends the load. Damage is 2 for a dive or two tricks, otherwise 1. Contacts are at least 0.28 s apart.
- **No trick.** The rider is thrown clear and cannot steer for 0.55 s. Each further such touch in the same flight lifts less and blocks longer, so nobody bounces on his head for long.
- **Seeds.** From level 2 he spits every `max(3.2, 6 − 0.4 × level)` s, 0.75 s after a warning, `min(3, 1 + level / 3)` seeds aimed at the rider. A running trick (or one ended < 0.14 s ago) returns them for 1 damage; a loaded rider shrugs them off; crouching on the ramp avoids them. Otherwise half the pot and two factor steps are lost.
- **Iron mask.** Every third king has two layers. Single hits and returned seeds bounce off; each double hit, can or dive removes a layer, the Königssturz both.
- **Spray can.** From level 2. Lifts the rider and deals 2 to a king within 3.4 m plus his radius.
- **Königssturz.** Full meter and the super key: homes in on the king for up to 1.1 s and deals 4. Pressed on the ramp it fires on the next flight.

A knockout adds `max(6, 16 − level)` seconds, starts 8 s of frenzy (×2, seeds rain, fruit is magnetic) and then the next king enters.

## Clock

A run starts with 90 s; a complete wave adds 2 s. At zero the current flight is still played out and the run ends low on the ramp, 7 s later at the latest. A knockout during that flight buys time and the run continues. `free` mode has no clock.

## Events

`launch pop early land bail up plant catapult start trick dive turbo slam superReady super full sturz blast ram boing klonk helm ko calm enter charge spit reflect hurt fizz spawn collect wave gone dose hurry last end`

`pilot(S, input, memory, skill)` plays by the same input as a person; tests and the test hook use it.
