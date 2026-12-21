# Rollerskate physics contract

The implementation is `games/heusi-rollerskate/src/game.js`, the independently maintained Rollerskate simulation. This document describes the migrated implementation, not a promise of full rigid-body realism.

## Coordinates and integration

Simulation runs at 120 Hz (`DT = 1/120`), gravity 9.81 m/s². Signed arc length `s` follows the ramp: the flat spans −3 to +3 m, each transition has radius 4 m, and each end adds 0.5 m of vertical wall, for a 4.5 m coping height. `u` is tangent speed. `z` is the lateral lane across the 14 m ramp; `vz` is lateral velocity.

On the ramp, gravity projects onto the local tangent. Curvature contributes to normal load. Pumping adds controlled energy; braking and friction dissipate it. Lane movement has velocity rather than teleporting. Preserve position and momentum when entering or leaving contact states.

Air motion uses ballistic vertical velocity and gravity above the lip, with trick orientation tracked separately. It is a constrained halfpipe simulation, not unrestricted six-degree-of-freedom flight. Do not describe its simplified skate/rider contact as a general rigid-body solver.

## State boundaries

Ground, air, coping contact, bail, and recovery must have explicit transitions. See [COPING.md](COPING.md) and [BAILS.md](BAILS.md) for their rules. Trick points pending during coping contact are not banked until safe re-entry. Session completion waits for a contact/bail sequence to finish, then runs the outro below. Pause must freeze the simulation, including recovery and the outro, while camera selection may still update the view.

Rendering interpolates/poses the rider and skates from simulation state. Never advance gameplay time, velocities, score, recovery or stance inside rendering. Simulation owns body facing and `isFakie` relative to travel. Completed air spins and hops update body facing; direction reversal without a body turn, including a rollback before reaching the lip, changes forward/fakie stance. A completed Death Drop exits forward. Ordinary plants preserve approach stance; a Toe-Stop Stall reverses travel without turning the body. Render yaw eases toward the simulated orientation.

## Hop and fakie launch

A fresh left/right input on the flat or lower transition starts one 180-Hop. Both current ramp height and anticipated height at hop completion must be at most 1.2 m. The guided hop lasts 0.35 s and lifts the skates 0.15 m relative to the ramp, preserving tangent and lane momentum. It changes facing on completion, not velocity direction. Held keys and keyboard repeat do not trigger repeated hops. Hop state is separate from above-coping air, cannot overlap coping/bail states, and earns no points, combo or Special. Pause freezes it; session expiry waits for completion.

Fakie takeoff applies a single 0.85 multiplier to launch velocity, with ordinary gravity thereafter. At matched pre-launch speed this means approximately 72% of forward above-coping height. Turning in flight never changes velocity or reapplies this multiplier. Ground gravity and momentum remain continuous.

Render-driven blends remain presentation-only. Normal riding uses relaxed arms with state-specific pumping, landing, spin and balance poses. Both selectable characters use identical simulation and contact dimensions; the normal and knee-slide rigs share the choice. Keep skate and pad clearance throughout transitions.

## Timed pumping and landing

Holding Space or PUMP adds the ordinary continuous force. On each descent the timing meter follows the ramp arc from 3.1 m to 0.15 m of ramp height. A fresh press between 1.74 m and 0.42 m adds 0.68–1.18 m/s in the direction of travel, with the strongest push at the midpoint of the marked arc. Each descent takes one timing attempt. An early or late attempt leaves ordinary pumping available. A successful push raises the 14.2 m/s speed cap by 1.35 m/s through the cross-ramp carry and next ascent. A reversal, takeoff, or coping catch clears that allowance. Space release on the ascent still primes the lip pop above 2.7 m. The stronger pop above 3.45 m applies once per ascent.

A clean air landing normally retains 97.5% of incoming vertical speed as tangent speed. During the final descent the landing meter follows the predicted time to contact. A fresh Space or PUMP press between 255 ms and 55 ms before touchdown raises retention to 98.6–99.9%, depending on timing. Set both skates for a clean landing first. A successful absorption adds 0.38 m/s to the timed push on the same wall's descent, carrying the extra speed towards the opposite wall. Entering the flat expires the landing bonus if the rider still has it. Pumping and absorption award momentum. The air's ordinary landing still determines trick credit, combo, and Special. Bails and the session outro clear the timing state, and pausing freezes the simulation clock that drives it.

## Session outro

When the 90 s clock reaches zero the run is not cut off. A trick already in the air, on the coping or a pending bank still lands and scores as before (`p.ending`). Once the rider is settled on the ramp, `beginOutro()` freezes score, stats and hall of fame data and hands the rider to an autopilot (`p.outro`, phases `approach → air → rollout → pose → done`):

- `approach`: steer to the centre lane and pump for one last air, with a lip pop at the wall. The autopilot pumps `OUTRO.pump` times harder than a player so a rider at rest still gets airborne, and stops pumping once the predicted lip speed exceeds `OUTRO.launchSpeed`; if no launch happens within `OUTRO.approachMax` seconds the outro skips to the rollout.
- `air`: spins, Safety Grab, Liu Kang and (with a full Special) Backflip are chosen from the available airtime. The landing never bails and never scores; it only names the finale trick.
- `rollout`: brake from 1.2 m above the flat, shown as a powerslide, until the rider stops on the flat (`OUTRO.rolloutMax` fallback).
- `pose`: the rider stands with raised arms for `OUTRO.pose` seconds while the `#outro` card counts the score up and flashes; then `finish()` opens the results and the hall of fame entry.

The outro uses the ordinary ramp physics with the same fixed step; the pump assist and the stop are the only autopilot-specific inputs. Free ride and "Session beenden" still finish immediately. The powerslide yaw and the raised arms are rendering only.

## Crew line

Lime rings on both walls mark the target lane. The credited landing window `CREW.land` (1.4 m from the lane, previously 1.05 m) is deliberately wider than the drawn 0.66 m ring; keep the original ring look. Landing a trick within the window adds `CREW.landReward` (750). Grinding through the ring, i.e. any grind step within `CREW.grind` (0.9 m) of the lane, adds `CREW.grindReward` (1000) immediately, once per grind. Each hit moves the lane through `CREW.lanes`.

## When changing physics

Document units and the intended effect of tuning. Test both walls, low/high entry speeds, lateral motion, pause, and timer expiry. Use the opt-in `?test=1` harness and [TESTING.md](TESTING.md). Coefficients are gameplay tuning rather than measured skatepark material properties. Liu Kang timing remains 0.62 s, Safety Grab registration 0.18 s, and Backflip 1.0 s with a 1.1 s remaining-airtime gate. F air poses register after 0.22 s each, once per variant per flight. Releasing F starts 0.15 s of landing recovery; a held or unrecovered pose bails on landing. F modifiers suppress ordinary kick/grab activation. See [CONTROLS](CONTROLS.md) and [SCORING](SCORING.md).

The shirt print is a torso child mesh (also on the knee-slide rig), so crouching/leaning carries the graphic with the fabric. Portrait side-view framing uses a slightly tighter camera distance on narrow screens; this is rendering-only and does not change physics.

The renderer samples rider position, ramp angle, airborne rotation and hop progress between the last two 120 Hz physics ticks. Follow tracks that same sample. This adds up to one tick of presentation delay (8.3 ms). Pause holds the displayed position, and a new run starts with fresh samples.
