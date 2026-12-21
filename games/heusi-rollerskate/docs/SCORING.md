# Scoring and Aufgaben

Implementation in `src/game.js` (`land`, `bankContact`, `checkChallenge`, `challengeAt`, `TAPE_CUTS`, `recordTapeBank`). The help covers Tape Run separately from "Aufgaben & Punkte". All modes award normal trick points, combo, Special and crew line credit. The 90-second session and free ride award the original Aufgaben bonuses.

## Trick points

| Trick | Points before combo | Notes |
| --- | --- | --- |
| Air | 100 + 300 per Liu Kang + 180 per 180° + 250 Safety Grab + 80/s held + 1500 Backflip + floor(85 × apex m) | clean touchdown converts 97.5% of incoming vertical speed to tangent speed, or 98.6–99.9% with timed absorption |
| 180-Hop | 0 | utility move; no combo or Special increase |
| Tuck / Stag / One-Foot Air | +120 / +220 / +350 | hold 0.22 s; each variant once per flight, added to air base |
| Hand Tap | 450 | safe re-entry, +15 Special |
| Toe-Stop Stall | 600 | safe re-entry, +20 Special |
| Death Drop | 1800 + min(200, 300 × stable hold seconds) | complete turn and safe re-entry, +40 Special |
| Invert | `COPING.plantBase` 950 + `COPING.plantPerSecond` 300 × hold seconds (capped at `plantHold` 2.15 s) | drops back in with `exitRetention.plant` 60 % of entry speed |
| 50–50 / 5-0 grind | 350 + 180 × distance m + 260 × 5-0 seconds | drops back in with `exitRetention.grind` 50 % of entry speed |

Every banked trick multiplies by the combo (×1 to ×8; airs without a trick lower it, bails reset it) and by the repeat penalty `0.73^n` per identical trick name, floor 0.35. Trick names in `p.tricks`: `Liu Kang` (`2× Liu Kang` for a second kick in the same air), `Safety Grab`, `Backflip`, `Tuck Air`, `Stag Air`, `One-Foot Air`, spins as degrees; coping names `Hand Tap`, `Toe-Stop Stall`, `Handstand 180 · Death Drop`, `Invert`, `50–50 Grind`, `50–50 + 5-0`. A coping trick banked directly after a landed air (no bail in between) gets the variety bonus `COPING.variety` ×1.25. Invert, Death Drop and grinds charge 40 Special. Hand Tap charges 15 and Toe-Stop Stall 20. Airs add 19 with a trick or 7 for a plain air, plus 2 × apex in either case. A Backflip needs 100. No hop score is banked. F air poses require release and 0.15 s recovery before landing. A failed landing cancels their pending air credit.

Crew line: +750 for a trick landed within `CREW.land` of the lane, +1000 for grinding through it (see [PHYSICS.md](PHYSICS.md)).

## Aufgaben

Eight tasks in fixed order, checked whenever an air lands or a coping trick is banked. `p.lastBank` remembers the previous bank and contact variant, and is cleared by a bail. Hand Tap and Toe-Stop Stall must never satisfy the Invert task, Invert hold bonus, or Invert-to-Air Line prerequisite. A completed Death Drop is an advanced Invert. Keep all eight tasks and all four bonus tasks unchanged.

| # | Task | Reward |
| --- | --- | --- |
| 1 | Lande einen Liu Kang | 500 |
| 2 | Verbinde Spin + Grab | 750 |
| 3 | Steh einen Invert | 1000 |
| 4 | Lande einen 3-m-Air | 1000 |
| 5 | Grinde 3 m am Coping | 1000 |
| 6 | 5-0 für eine Sekunde | 1250 |
| 7 | Lande einen Backflip | 1500 |
| 8 | Line: Invert, dann Air mit Trick | 2000 |

After the eighth, bonus tasks cycle (Bonus: 4-m-Air, Bonus: Invert 1,5 s stehen, Bonus: 540° landen, Bonus: 5-m-Grind) with reward 1500 + 250 × bonus index. `p.challengeIndex` counts everything; results show "n / 8 Aufgaben + m Bonus".

## Tape Run

Four clips take the rider from aerial basics to an ordered air and coping line. Each clip has its own clock and starts as soon as the previous clip is in the can. Pause freezes the clock.

| Clip | Time | Ordered objectives |
| --- | --- | --- |
| Auftakt | 60 s | Safety Grab, then Liu Kang |
| An der Kante | 75 s | Hand Tap, then grind at least 1.5 m |
| Seitenwechsel | 90 s | Invert, then Stag Air on the opposite wall |
| Abspann | 105 s | At least 180° with Safety Grab in one air, then at least 0.6 s of 5-0, then Backflip |

Only a successful air landing or banked coping re-entry can advance the current objective. Each bank can complete one step. Other clean banks can build Special for the Backflip and leave the current objective active. The Invert objective requires the one-hand variant. Its banked wall determines which wall counts for the Stag Air.

Running out of time closes the take and lets the rider land or finish an active contact. A bail closes the take and plays the knee slide and recovery before results. Retrying from results or restarting the take from pause keeps completed clips and restarts the current clip's clock, objectives and rider state. Landing the last Backflip completes the tape and shows all four clips and the total takes. Starting a new tape clears this run's progress. Tape Run plays offline and never submits an online score.

## Online hall of fame

The list is server-owned (see [HALL_OF_FAME.md](HALL_OF_FAME.md)). A leaderboard backend should accept `challenges` from 0 to 80 and reject a submission whose `challenges` exceeds `landed`, because every Aufgabe completes on a landing or a coping bank and both count as landed. Keep that invariant when adding tasks. Suggested loose abuse guards are 2,000,000 points and `3000 + 20000 × min(elapsed seconds, 95)`. These are policy margins, not proven gameplay maxima: mixed tricks at ×8, Special, crew lines and increasing bonus tasks stack, and a real run has reached 261,165 points. Revisit the guards when changing scoring.
