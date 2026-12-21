# Scoring and Aufgaben

Implementation: `src/game.js` (`land`, `bankContact`, `checkChallenge`, `challengeAt`). Player-facing summary: help modal card "05 / Aufgaben & Punkte".

## Trick points

| Trick | Points before combo | Notes |
| --- | --- | --- |
| Air | 100 + 300 per Kickflip + 180 per 180° + 250 Indy + 80/s held + 1500 McTwist + floor(85 × apex m) | landing converts 97.5% of incoming vertical speed to tangent speed |
| Handplant | `COPING.plantBase` 950 + `COPING.plantPerSecond` 300 × hold seconds (capped at `plantHold` 2.15 s) | drops back in with `exitRetention.plant` 60 % of entry speed |
| 50–50 / 5-0 grind | 350 + 180 × distance m + 260 × 5-0 seconds | drops back in with `exitRetention.grind` 50 % of entry speed |

Every banked trick multiplies by the combo (×1 to ×8; airs without a trick lower it, bails reset it) and by the repeat penalty `0.73^n` per identical trick name, floor 0.35. A coping trick banked directly after a landed air (no bail in between) gets the variety bonus `COPING.variety` ×1.25. Coping tricks add 40 Special. Airs add 19 with a trick or 7 for a plain air, plus 2 × apex in either case. A McTwist needs 100.

Crew line: +750 for a trick landed within `CREW.land` of the lane, +1000 for grinding through it (see [PHYSICS.md](PHYSICS.md)).

## Aufgaben

Eight tasks in fixed order, checked whenever an air lands or a coping trick is banked. `p.lastBank` remembers the previous bank (`air`, `plant`, `grind`) and is cleared by a bail.

| # | Task | Reward |
| --- | --- | --- |
| 1 | Lande einen Kickflip | 500 |
| 2 | Verbinde Spin + Grab | 750 |
| 3 | Steh einen Handplant | 1000 |
| 4 | Lande einen 3-m-Air | 1000 |
| 5 | Grinde 3 m am Coping | 1000 |
| 6 | 5-0 für eine Sekunde | 1250 |
| 7 | Lande einen McTwist | 1500 |
| 8 | Line: Handplant, dann Air mit Trick | 2000 |

After the eighth, bonus tasks cycle (4-m-Air, Handplant 1,5 s, 540°, 5-m-Grind) with reward 1500 + 250 × bonus index. `p.challengeIndex` counts everything; results show "n / 8 Aufgaben + m Bonus".

## Online hall of fame

A leaderboard backend should accept `challenges` from 0 to 80 and reject a submission whose `challenges` exceeds `landed`, because every Aufgabe completes on a landing or a coping bank and both count as landed. Keep that invariant when adding tasks. Suggested loose abuse guards are 2,000,000 points and `3000 + 20000 × min(elapsed seconds, 95)`. These are policy margins, not proven gameplay maxima: mixed tricks at ×8, Special, crew lines and increasing bonus tasks stack, and a real run has reached 261,165 points. Revisit the guards when changing scoring.
