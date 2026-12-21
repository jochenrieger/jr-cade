# Coping contact and tricks

Authoritative implementation: `src/game.js` in this game. `coping-reference.js.txt` preserves an earlier extracted implementation for context only.

## Entry

A fresh input has a 0.22 s request buffer. Holding a lane arrow throughout the approach must not automatically catch the coping. A handplant requires arrival at the lip at 2.5–6.2 m/s; a grind permits up to 13.5 m/s and requires at least 0.45 m/s lateral speed. Preserve these physical checks when adjusting input convenience.

## Handplant

D plants/holds the hand. The supported rider behaves as a damped inverted pendulum, not a fixed-duration teleport. Release succeeds at age 0.28–2.15 s with angle between −0.04 and 0.25 radians. Exceeding 2.4 s or 0.65 radians loses support. Bounded shoulder torque steers the supported inverted pendulum toward 0.08 radians. Support fades with fatigue after 1.4 s, so it cannot be held indefinitely. Catch timing and entry speed limits are unchanged. Entry and exit pose blends are 0.18 and 0.24 s; the supporting palm stays planted after entry. Failed contact transitions into the knee-slide system.

## Grind

A fresh up/down press near the coping requests a 50–50 with lateral momentum. The catch redirects a tuned 32% of squared approach speed into lateral motion, retaining 88% of the original lateral speed: `v_coping = sign(v_lane) * sqrt((0.88*v_lane)^2 + 0.32*v_approach^2)`. This dissipates total kinetic energy instead of creating it; lateral direction still comes from the approach. It models a carved catch, not a full truck-contact solver. Friction coefficients are 0.065 for 50–50 and 0.10 for the F-toggled one-truck 5–0. Left/right balances an unstable angular system; failure limits are 0.55 and 0.38 radians respectively. Space or releasing the lane arrow exits; ramp ends, very low speed, and the 4 s limit constrain the grind.

A grind that passes within `CREW.grind` of the crew line lane scores the grind crew line bonus immediately (see [PHYSICS.md](PHYSICS.md)); the pending grind points stay separate. Successful contact creates pending trick credit; it is banked only after descending below coping height by 0.45 m. Handplant credit grows with hold time (950 + 300/s, capped at the 2.15 s release window); grind credit is 350 + 180/m + 260 per 5-0 second. Re-entry keeps 60 % (plant) or 50 % (grind) of the entry speed so the line continues, with the original small push-off as the floor. Coping banks count for the Aufgaben and earn the variety bonus after an air (see [SCORING.md](SCORING.md)). Preserve repeat penalties, combo limits, controlled re-entry, and failed-contact bails. Test entry rejection as well as successful tricks; easier key placement must not remove timing skill.
