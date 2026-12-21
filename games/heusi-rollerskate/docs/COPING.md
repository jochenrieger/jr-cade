# Coping contact and tricks

Authoritative implementation: `src/game.js`. These mechanics are maintained independently from Georgeo's game.

## Entry and banking

A fresh input has a 0.30 s coping request window. Existing lane holds never generate automatic grind catches. D tap requests survive release until the window expires. A hand tap needs 1.5–7 m/s at the lip; a held Invert needs 2.5–6.2 m/s. Toe-Stop Stall requires 0.6–3.5 m/s and F held at entry. Grind permits up to 13.5 m/s and at least 0.45 m/s lateral speed. Missed catches do not silently award tricks.

Every successful contact creates pending credit, banked only after descending 0.45 m below coping height. A bail cancels pending credit. Combo, repeat penalties and the air-to-coping variety bonus apply at banking. Hand Tap and Toe-Stop Stall never satisfy Invert or Invert-to-Air tasks. See [SCORING](SCORING.md).

## Hand Tap: easy contact

Tap D shortly before the lip. One hand supports a brief 0.28 s touch, then the rider automatically returns into the ramp. Releasing D within the first 0.18 s of a captured normal Invert converts it to this easier variant. Hand Tap earns 450 base points and 15 Special after safe re-entry. It preserves approach stance.

## Invert: held one-hand plant

Hold D through the catch. The rider follows a damped inverted pendulum with bounded shoulder torque toward 0.08 radians. One palm stays on the coping while the free hand grabs the skate. Release succeeds at age 0.28–2.15 s and angle −0.04 to 0.25 radians. After the early Hand Tap conversion window, premature or unstable release bails. Fatigue begins after 1.4 s; exceeding 2.4 s or 0.65 radians loses support. Entry/exit pose blends keep contact continuous.

Invert credit is 950 + 300 per held second, capped at 2.15 s. Safe re-entry retains 60% of entry speed, with the existing small push-off floor, and preserves approach stance. Special gain is 40.

## Death Drop: advanced handplant

Press F during a stable Invert. A 0.25 s rise places both hands and extends the feet overhead. Once ready, a fresh left/right press starts a 0.60 s 180° turn. Release D only after the completed turn in the green window. The turn uses supported shoulder/wrist movement or hand weight transfer; never rigidly rotate the whole body around two immovable palms. Successful completion returns the rider forward into the ramp.

Explicit rise, ready, turn and release phases determine the pose and eligibility. Missed release, unfinished turn, fatigue or exceeding 2.8 s of Death Drop support bails. Credit is 1,800 + `min(200, 300 × stableHoldSeconds)`, with 40 Special, banked after safe descent. It remains an advanced Invert variant for the existing Invert tasks.

## Toe-Stop Stall

Press and hold F just before a slow lip arrival. Release at age 0.28–1.1 s to return; exceeding 1.4 s bails. Both toe stops visibly support the stall. Re-entry reverses travel without turning the body, so a forward approach returns fakie. Credit is 600 with 20 Special. It is a distinct contact variant, not an Invert task shortcut.

## Grind

A fresh up/down input near the coping requests a 50–50 with lateral momentum. The carved catch uses `v_coping = sign(v_lane) × sqrt((0.88 × v_lane)^2 + 0.32 × v_approach^2)`, dissipating total kinetic energy. Both skate plates sit on the coping between the wheel pairs. F toggles the one-foot 5-0, with the lifted back foot and only the rear axle of the front skate supported.

Friction is 0.065 for 50–50 and 0.10 for 5-0. Left/right balances the unstable support; angle limits are 0.55 and 0.38 radians. Space or releasing the held lane arrow exits. Contacts shorter than 0.22 s or 0.16 m bail. Ramp ends, speed below 0.16 m/s and the 4 s limit constrain the grind.

Credit is 350 + 180 per metre + 260 per 5-0 second. Re-entry keeps 50% of entry speed with the existing push-off floor. Special gain is 40. Crossing within 0.9 m of the crew lane awards its separate 1,000-point bonus immediately, once per grind.
