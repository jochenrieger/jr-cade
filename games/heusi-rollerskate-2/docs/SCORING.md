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
| Safety Grab | 150 per second held, from 0.2 s |
| Coping Grind | 200 per metre |

Within one air only the largest spin counts, and only the largest flip. Flow assist may complete a rotation that is a few degrees short, and the trick then counts.

On landing the sum is multiplied by 1.25 if clean or 0.6 if sketchy, then by the current multiplier. With Flow assist an absorbed landing (`land.absorb`) adds another 10%. The multiplier rises after the points are awarded. A bail forfeits the pending points.

Grind points use the multiplier but no landing factor. A `gut` pump adds a flat 50, a `perfekt` pump 75, an `auto` pump nothing. Ground 180s (hop and kickturn) and timed pops score nothing by themselves.

### Repeats

Some airs and grinds are worth half (grab points in the third case a quarter):

- An air with the same spin and flip as the last rotation. Front and back flips count as the same, single and double do not. Grabs do not make it different, and airs without rotation in between do not clear it.
- An air without any trick.
- An air with only a grab, from the second one since the last rotation or grind. Its height counts half and its grab points a quarter.
- A grind when no rotation was landed since the previous grind.

A bail clears this memory.

With Flow assist on, an air that combines a spin and a flip is worth 60% if the rider never tucked in it. This stacks with the repeat rule.

A single spin or flip that Flow assist trimmed by more than 20° (`SNAP`) at the throw banks 60% of its own points if the rider never tucked in that air. The height points stay whole.

## Multiplier, line and Flow

| Event | Multiplier | Line | Flow |
| --- | --- | --- | --- |
| Clean landing from at least 0.25 m | +0.5, up to ×5 | +1 | rises with height and multiplier |
| Grind of at least 1 m | +0.5, up to ×5 | +1 | +10% |
| Pump: `auto`, `gut`, `perfekt` | unchanged | unchanged | +1%, +1.5%, +3% |
| Sketchy landing | rounded down, then halved; at least ×1 | 0 | −8% |
| Bail | ×1 | 0 | keeps 35% |

Flow (`hype`, 0 to 1) also fades slowly. It drives music and visuals only, never points.

## Modes and medals

| Mode | Id | Ends | A bail also costs |
| --- | --- | --- | --- |
| 75 Seconds of Fame | `ruhm` | after 75 s (`RUN_TIME`) | 2 s |
| Height Hunt | `hoehe` | after 3 bails (`LIVES`) | one try |
| Free Skate | `frei` | when the player ends it from the pause panel | nothing |

When time is up, the rider rides on until the next landing or for 3 s, and that landing still scores. An air or grind in progress is never cut off.

Medals exist in `ruhm` only: bronze from 8,000, silver (`silber`) from 30,000, gold from 100,000 points. As a guide with Flow assist: no input earns none, a crouch key that is always held earns bronze, one timed pump per crossing silver. Gold also needs at least one landed spin or flip in the run. Without one the medal stops at silver and `result.goldBlocked` is `true`. The results panel names the distance to the next medal, or the missing rotation for gold.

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

`src/main.js` stores one object in `localStorage` under `heusi-rollerskate-2:v1`: the best score per mode, the highest air and longest line across all modes, medal counts, the run count, the cleared line card tiers, volumes, mute, assist, character and last mode. Blocked or damaged storage falls back to defaults.

Bests other than the line card are written when the results panel opens. Restarting a run, or leaving `ruhm` or `hoehe` early, discards that run. Ending a `frei` run opens the results and saves it. Nothing is sent over the network.
