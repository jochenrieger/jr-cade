# Georgeo physics contract

The implementation is `games/heusi-half-pipe/src/game.js`. This document describes the migrated implementation, not a promise of full rigid-body realism.

## Coordinates and integration

Simulation runs at 120 Hz (`DT = 1/120`), gravity 9.81 m/s². Signed arc length `s` follows the ramp: the flat spans −3 to +3 m, each transition has radius 4 m, and each end adds 0.5 m of vertical wall, for a 4.5 m coping height. `u` is tangent speed. `z` is the lateral lane across the 14 m ramp; `vz` is lateral velocity.

On the ramp, gravity projects onto the local tangent. Curvature contributes to normal load. Pumping adds controlled energy; braking and friction dissipate it. Lane movement has velocity rather than teleporting. Preserve position and momentum when entering or leaving contact states.

Air motion uses ballistic vertical velocity and gravity above the lip, with trick orientation tracked separately. It is a constrained halfpipe simulation, not unrestricted six-degree-of-freedom flight. Do not describe its simplified board/rider contact as a general rigid-body solver.

## State boundaries

Ground, air, coping contact, bail, and recovery must have explicit transitions. See [COPING.md](COPING.md) and [BAILS.md](BAILS.md) for their rules. Trick points pending during coping contact are not banked until safe re-entry. Session completion waits for a contact/bail sequence to finish, then runs the outro below. Pause must freeze the simulation, including recovery and the outro, while camera selection may still update the view.

Rendering interpolates/poses the rider and board from simulation state. Never advance time, velocities, score, or recovery inside rendering. Keep pad clearance and board continuity across transitions.

## Session outro

When the 90 s clock reaches zero the run is not cut off. A trick already in the air, on the coping or a pending bank still lands and scores as before (`p.ending`). Once the rider is settled on the ramp, `beginOutro()` freezes score, stats and hall of fame data and hands the rider to an autopilot (`p.outro`, phases `approach → air → rollout → pose → done`):

- `approach`: steer to the centre lane and pump for one last air, with a lip pop at the wall. The autopilot pumps `OUTRO.pump` times harder than a player so a rider at rest still gets airborne, and stops pumping once the predicted lip speed exceeds `OUTRO.launchSpeed`; if no launch happens within `OUTRO.approachMax` seconds the outro skips to the rollout.
- `air`: spins, Indy, Kickflip and (with a full Special) McTwist are chosen from the available airtime. The landing never bails and never scores; it only names the finale trick.
- `rollout`: brake from 1.2 m above the flat, shown as a powerslide, until the rider stops on the flat (`OUTRO.rolloutMax` fallback).
- `pose`: the rider stands with raised arms for `OUTRO.pose` seconds while the `#outro` card counts the score up and flashes; then `finish()` opens the results and the hall of fame entry.

The outro uses the ordinary ramp physics with the same fixed step; the pump assist and the stop are the only autopilot-specific inputs. Free ride and "Session beenden" still finish immediately. The powerslide yaw and the raised arms are rendering only.

## Crew line

Lime rings on both walls mark the target lane. The credited landing window `CREW.land` (1.4 m from the lane, previously 1.05 m) is deliberately wider than the drawn 0.66 m ring; keep the original ring look. Landing a trick within the window adds `CREW.landReward` (750). Grinding through the ring, i.e. any grind step within `CREW.grind` (0.9 m) of the lane, adds `CREW.grindReward` (1000) immediately, once per grind. Each hit moves the lane through `CREW.lanes`.

## When changing physics

Document units and the intended effect of tuning. Test both walls, low/high entry speeds, lateral motion, pause, and timer expiry. Use the opt-in `?test=1` harness and [TESTING.md](TESTING.md). Coefficients are gameplay tuning rather than measured skatepark material properties.

The shirt print is a torso child mesh (also on the knee-slide rig), so crouching/leaning carries the graphic with the fabric. Portrait side-view framing uses a slightly tighter camera distance on narrow screens; this is rendering-only and does not change physics.
