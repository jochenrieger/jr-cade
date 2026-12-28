# Heusi Rollerskate 2 scoring

`src/sim.js` owns score, multiplier, line and medals. The HUD only animates towards them.

## Points

An air is worth `100 × height²` (height in metres above the coping) plus its tricks.

| Trick | Points |
| --- | --- |
| 180 / 360 / 540 | 100 / 300 / 600 |
| 720 / 900 / 1080 | 1000 / 1500 / 2200 |
| Backflip or Frontflip | 800 |
| Double Backflip or Double Frontflip | 2000 |
| Safety Grab / Cannonball / Liu Kang / Method | 150 / 220 / 250 / 280 per second held, from 0.2 s |
| Straddle Air / Straight Leg Air / Zen Air | 200 / 240 / 260 per second held, from 0.2 s |

Held seconds are physics seconds, which in the air equal real ones except for the faster first and last 0.15 s ([Pace](PHYSICS.md#pace)).

Within one air only one spin and one flip count: the half turns and full flips the rider lands with, rounded to the nearest.

On landing the sum is multiplied by 1.25 if clean (at most 16° off) or 0.6 if sketchy (at most 36° off, or still turning), then by the current multiplier. With Flow assist an absorbed landing (`land.absorb`) adds another 10%. The multiplier rises after the points are awarded. A bail forfeits the pending points.

### Coping tricks

| Trick | Points |
| --- | --- |
| 50-50 / Axle Grind / 5-0 / Soul | 200 / 300 / 380 / 340 per metre |
| Frontside Slide / Backside Slide / Fastslide / Backslide | 260 / 280 / 380 / 400 per metre |
| Each new variant in a grind or slide, also by switching between Grind and Legs | 150, once per variant |
| Rock to Fakie / Frontside Stall / Rock n' Roll / Toe Stop Stall | 250 / 300 / 350 / 350 |
| Handplant 180 | 450 |
| Invert | 850, plus 300 per second; let go before green, only the elapsed share of it |
| Death Drop | 1800, on top of its Invert |

A visit to the coping banks on the exit: the sum, times 1 plus 0.25 for a Fakie approach and 0.25 for a perfect lock (`lipStart.perfect`), times 0.6 for a sketchy exit, times the multiplier. The lock is perfect when the key was pressed within 0.12 s real before the contact, for a stall 0.07 s. A bail on the coping forfeits what is not banked yet.

A visit lasts until the skates are back on the transition. After a hop and a new lock, tricks it has already paid earn neither metres nor a switch bonus, and the multiplier and line do not rise again.

### Pumps

A `gut` pump adds a flat 50, a `perfekt` pump 75, an `auto` pump nothing. Ground 180s (hop and kickturn) and timed pops score nothing by themselves.

### Repeats

Some airs and coping tricks are worth half (grab and leg trick points in the third case a quarter):

- An air with the same spin and flip as the last rotation. Front and back flips count as the same, single and double do not. Grabs and leg tricks do not make it different, and airs without rotation in between do not clear it.
- An air without any trick.
- An air with only grabs or leg tricks, from the second one since the last rotation or coping trick. Its height counts half and the points of the held tricks a quarter.
- Every coping trick that was already part of the previous visit, unless a rotation was landed in between. New tricks in the same visit count in full.

A coping visit clears the memory of the last rotation. A bail clears everything.

## Multiplier, line and Flow

| Event | Multiplier | Line | Flow |
| --- | --- | --- | --- |
| Clean landing from at least 0.25 m | +0.5, up to ×5 | +1 | rises with height and multiplier |
| Grind of at least 1 m, stall or plant, not let go early or sketchy | +0.5, up to ×5 | +1 | +10% |
| Pump: `auto`, `gut`, `perfekt` | unchanged | unchanged | +1%, +1.5%, +3% |
| Sketchy landing or coping exit | −0.5, at least ×1 | 0 | −8% |
| Bail | ×1 | 0 | keeps 35% |

Flow (`hype`, 0 to 1) also fades slowly. It drives music and visuals only, never points.

## Modes and medals

| Mode | Id | Ends | A bail also costs |
| --- | --- | --- | --- |
| 90 Seconds of Fame | `ruhm` | after 90 s (`RUN_TIME`) and the last trick | 1 s |
| Height Hunt | `hoehe` | after 3 bails (`LIVES`) | one try |
| Free Skate | `frei` | when the player ends it from the pause panel | nothing |

When time is up, one last trick still scores in full: the one in progress or the next air or coping trick, for which the rider has 3 s to leave the ground. Its landing, exit or bail locks the run ([Last trick and lock](PHYSICS.md#last-trick-and-lock)). In Height Hunt the third bail does. Score, medal and records are final from there; the outro changes nothing.

Medals exist in `ruhm` only: bronze from 10,000, silver (`silber`) from 50,000, gold from 160,000 points. The thresholds follow whole runs of players with normally distributed timing errors, help `real`:

- A beginner (80 ms) who never lets go of the crouch key and taps 180s earns bronze, not silver
- The same beginner letting go of it in every air earns silver in a good half of the runs
- An intermediate (80 ms) with one timed pump per crossing, 360s and some grinds mostly earns silver, never gold in the test
- An expert (40 ms) who pumps both curves and mixes tucked spins, flips, grabs, leg tricks and coping tricks mostly earns gold
- Keys pressed at random never earn gold

Gold also needs at least one landed spin or flip in the run. Without one the medal stops at silver and `result.goldBlocked` is `true`. The results panel names the distance to the next medal, or the missing rotation for gold.

## Line card

The card gives no points. All three goals of the current tier must be reached within one run, in any mode. Only landed airs count. The next tier opens with the next run.

| Tier | Goals |
| --- | --- |
| Rookie | Air 1 m, land a 180, 4 clean landings in a row |
| Pro | Air 2 m, land a 540, 8 clean landings in a row |
| Legend | Air 3 m, a clean landing with a flip and at least a 360 in one air, grind 2 m |

A larger spin also meets a spin goal. Clean landings need at least 0.25 m of air; a sketchy landing or a bail restarts the count. `src/main.js` tracks the goals from sim events and saves a cleared tier at once, even if the run is abandoned.

## Records during a run

A height record needs at least 5 cm (`RECORD_STEP`) over the saved best, and again over each new one. A score record is announced once per run. Without a saved best there is nothing to beat, so a first run announces none.

## Saved bests

`src/main.js` stores one object in `localStorage` under `heusi-rollerskate-2:v1`: the best score per mode, the highest air and longest line across all modes, medal counts, the run count, the cleared line card tiers, volumes, mute, landing help, character, last mode, the ids of all tricks ever landed (trick book) and the progress of the coach lessons. Blocked or damaged storage falls back to defaults.

Bests other than the line card are written once, when the run locks (`finish`), before the outro. Skipping or leaving the outro loses nothing. Landed tricks and lesson progress are saved at once. Restarting a run, or leaving `ruhm` or `hoehe` early, discards that run. Ending a `frei` run opens the results and saves it. Nothing is sent over the network.
