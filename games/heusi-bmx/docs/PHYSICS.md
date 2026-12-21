# BMX physics contract

The game uses six dynamic Rapier bodies, finite wheel contacts and ballistic centre-of-mass flight. Explicit, bounded assists make the reduced rider model rideable on the fitted central lip angles of about 61° and 64°. The controller in `src/physics.js` applies assists as forces and torques through the solver, with its main limits in `TUNING`. The automated checks cover sustained pumping, the roll-in start, lip airs with the automatic half turn, the three hop tricks, steering signs, fakie travel, isolated-air angular momentum and deterministic replays. Professional rider validation remains outstanding.

## Coordinates, equipment and dimensions

Simulation units are metres, seconds, kilograms and radians. Gravity is `(0, -9.81, 0)`. World X crosses the ramp; Z follows the coping; Y is up. The bicycle's local X points forward and local Z follows its axles. Heading is measured from the axle direction, `atan2(axle.x, axle.z)`, so it stays defined when the bike pitches past vertical at a lip. Riding-flat elevation is 0.20 m above site ground. `BMX.Ramp` owns the supplied dimensions and estimated profiles, and supplies the same meshes used by the renderer.

The reference bike is the [Sunday Forecaster Jared Duncan complete](https://shop.sundaybikes.com/collections/embed/products/sunday-forecaster-jared-duncan-signature-gloss-burnt-orange-with-20-75-tt-in-rhd): 20.75-inch top tube, 75.5-degree head angle, 20 × 2.4-inch tires and 26.78 lb with brakes, approximately 12.15 kg. The reference has a freecoaster. A rear-brake/gyro setup is the game's equipment choice, not a claim about Mark's personal bicycle.

The 1.04 m wheelbase and 0.254 m effective tire radius are explicit modelling estimates. The fictional rider is 75 kg. The mass split is frame 7.80 kg, fork/bars 1.25 kg, each wheel 1.55 kg, pelvis/lower-body lump 42 kg and torso/upper-body lump 33 kg. Total dynamic mass is 87.15 kg. Geometrical constants are exported as `BMX.BikeGeometry`.

## Dynamic rig and contact

Rapier integrates frame, fork, front wheel, rear wheel, pelvis and torso. Both finite tires are rounded cylinders with 0.238 m core radius, 0.016 m border radius and 0.019 m core half-width, rotated to local Z axles. The wheel and steering-head joints are revolute. A generic pelvis joint allows a 0.27–0.74 m leg-extension stroke, ±0.35 m fore/aft travel and sagittal rotation limited to ±0.8 rad so a landing jolt cannot fold the rider past 46°. A separate physical hip hinge allows lateral torso lean; its range is ±0.25 rad and opens to ±1.3 rad only for a tabletop. Two passive 0.60 m shoulder-to-grip rope constraints represent arm reach. Normal hand control restricts steering to ±0.65 rad; barspin and tailwhip release that range and catches restore it. Self-collisions within the rig are disabled.

Gameplay and controller updates run at 120 Hz with two 240 Hz Rapier substeps, 24 solver iterations, three internal PGS iterations and up to four CCD substeps. Ramp trimeshes use internal-edge handling. Contacts use isotropic Coulomb friction with coefficient 1.15 and zero restitution; this is a game value, not a measured tire. Front and rear support come from actual contact manifolds with an 8 mm separation threshold.

The wall B deck is 1.60 m deep so the green box at its back stays clear of a wheel that rises above the coping during a climb, and both decks carry a back fence collider. The coping colliders sit almost flush with the decks (12 mm proud) so a wheel can roll back over a lip; the rendered coping keeps its full protrusion.

## Rider posture and internal forces

Crouch and extension are bounded internal forces applied at the same support point on pelvis and frame. The leg spring is 15 kN/m with 1.5 kN·s/m damping (about 0.7 of critical for the rider mass), capped at 3.8 kN while supported and 3.2–3.5 kN during a pop; earlier softer settings let the transition load pump the damper and bounce the rig off the wall at the apex. The stance stays extended while climbing because crouching under transition load absorbs hundreds of joules; a small crouch appears only near a turnaround. A pelvis/frame pitch motor with 200–600 N·m holds posture; on a descent the rider leans toward the downhill wheel by half the frame's world pitch, capped at 0.38 rad, which prevents endos when rolling forward and keeps the front tire loaded when rolling backward. Backward climbs also shift the hips up to 0.22 m toward the bars as the climb slows.

Pedaling applies equal and opposite rear-wheel/frame torques up to 36 N·m and 550 W below 7.2 m/s on the flat. Braking and rolling resistance are rear-axle torques.

## Speed: the pumping servo

Pumping is a declared assist rather than an emergent property of the joints. While supported and pumping, a tangential force of up to `mass × 4.0 m/s²`, capped at 2.6 kW, is distributed over the bodies in proportion to mass (`pushRig`), so it moves the centre of mass without turning any body. It fades to zero over the last 0.5 m of *reach*, where reach is the wheel height the rig would attain if all speed became height, measured toward the wall the rider is heading for. The reach ceiling is:

| Situation | Ceiling relative to the local coping |
| --- | --- |
| Pumping with timing help, before the automatic approach is ready | −0.15 m |
| Pumping while an automatic or explicit jump waits for the lip | +2.3 m |
| Pumping without timing help | +1.2 m (the rider's own lip timing decides) |

The reduced rider model loses energy through joint compliance and the rider motors, so these ceilings are energy targets, not guaranteed air heights. Timing help automatically queues a lip stroke while pumping on the central 2 m of the flat, with forward speed above 3 m/s and readiness above 0.8. The higher ceiling is therefore available by holding pump alone. The HUD `schwung` value always measures reach against the same approach threshold (local coping minus 0.15 m); queuing a jump no longer changes the scale and makes the bar drop. Backward climbs are absorbed (negative work only, up to 900 N) so they turn around low on the transition. A hop half-cab lets the player face the direction of travel and resume forward pumping without waiting for that turnaround.

## Steering, heading and balance

Left/Right is a strong rider-relative carve: right is clockwise seen from above. A held ground turn requests up to 0.45 rad of heading offset, shared by tire steering and the attitude controller, plus a 0.05 rad wheel preload (0.26 during a hop stroke). This prevents the balance controller from opposing the player's turn. The stronger carve fades over the last 1.2 m before a point 0.3 m into the transition, so the rig straightens for the wall, and waits during the existing 0.4 s landing compression. An explicit hop uses its own turn rather than the ground heading offset.

Up/Down remains a finer world-fixed line adjustment with a 0.20 rad heading offset: Up moves toward −Z on either heading. Both inputs fade near the deck ends and wall A extension risers. A steering cap bounds the stronger carve's lateral acceleration to 0.42 g. Steering and attitude control follow the requested heading, and slope-dependent authority keeps turns gentler on the wall. Releasing Left/Right recentres across the ramp. No steering action translates a body outside the physics solver.

Rolling backward the head is held almost rigid (up to 320 N·m, stiffness 3000): a trailing front wheel that can castor flips the bike within a second at speed.

A single **attitude assist** replaces the earlier roll-only balance motor. Each tick a bounded PD torque on the frame drives its orientation toward a target basis. On the ground, the basis uses the target heading and the surface normal, with `leanGain` currently zero. In the air, it uses the spin goal during rotation and blends from world up toward the predicted landing normal in the last 0.6 s of flight. Gains are 1300 N·m/rad for roll (above the rig's gravity stiffness of about 850 N·m/rad, otherwise a stationary bike settles into a lean), 520 N·m/rad for pitch, 1400 N·m/rad for heading, damping 55 N·m·s/rad. Yaw and roll are capped at 320 N·m while supported, with 650 N·m of yaw available for fakie below −0.3 m/s or speeds under 1.5 m/s in either direction. In the air, the caps are 420 N·m roll, 150 N·m pitch and 900 N·m yaw. On the ground the frame follows the surface through the tires in pitch. During a barspin or tailwhip the assist is off because the trick owns the frame. During a tabletop the roll hold drops to 300 N·m so the hip hinge can lay the bike over and the bike still comes back up for the landing. Airborne it only runs after a real takeoff, so isolated airborne fixtures remain purely internal and their angular-momentum checks still hold.

A **lateral grip supplement** opposes the rig's sideways (along-axle) velocity while supported with `mass × 7 /s`, capped at 1.3 kN. Rapier's isotropic contact has no tire self-alignment, and without this a rig that lands a few degrees crabbed slides along the coping instead of tracking.

## Jumps and lip airs

With timing help, holding pump schedules the supported crouch/pop stroke automatically once the flat approach is ready. The request waits up to 1.6 s for the lip. Automatic airs start their crouch 0.18 s before the predicted crossing; the large-extension line keeps the earlier 0.22 s stroke on both walls for stable returns. These use the leading-wheel arc estimate and predicted lip speed. The extension pushes against the transition while the tires still touch it. Releasing pump or braking cancels an automatic request before the stroke begins; release does not request a jump or undo a stroke already in progress.

F or Springen remains an explicit jump request. With timing help, a moving flat approach or reachable climb waits for the lip using the 0.22 s lead. An explicit press also takes ownership of an already queued automatic air, so releasing pump does not cancel it. A climb that cannot reach the coping (predicted lip speed under 1.0 m/s) pops immediately as a transition hop. Without timing help requests pop immediately and pumping never schedules a stroke. A slow flat hop uses a 0.28 s crouch. No request adds a mid-air impulse.

F plus Left/Right requests an immediate supported hop and a single 180, including below coping height. It captures the direction on the press; the arrow can then be released. The turn request survives a brief crouch bounce until the extension's actual takeoff, and retains the tucked 0.42 m leg stance during flight so releasing the arrow does not drop the tires early. The same bounded yaw torque turns the rig after takeoff when sufficient airtime remains. A forward hop 180 lands fakie; a backward hop 180 is a half-cab and lands facing forward. Neither reverses horizontal travel velocity or awards a speed impulse. These hops do not automatically extend to 360.

A **return assist** acts while airborne after a wall takeoff once the rig has been clear for 0.05 s and its wheels are within 0.5 m of coping height: a horizontal force distributed by mass pulls the centre of mass toward the ramp until it travels 1.2 m/s inward, capped at 1.5 kN, and a second horizontal component of up to 800 N holds the position along the coping. It has no vertical component and cannot add height. It exists because an honest takeoff from a 61–64° lip drifts over the deck; ordinary pumped airs are checked for landings inside the coping. Arbitrary steering and trick combinations can still miss a landing.

A wall air from a forward approach turns 180° so the rider lands rolling forward; a fakie approach needs no turn and lands forward by itself. The heading goal advances at 13 rad/s and the attitude assist follows it; the turn is considered done within 0.12 rad and 1.5 rad/s. A held Left/Right chooses the sense (right is clockwise) and, held on, adds another half turn when more than 0.75 s of airtime remains. No half turn starts when the estimated airtime is under 0.32 s or a hop trick is queued or running; after a catch it may still start with 0.28 s left, otherwise the trick air lands fakie. Bail judgement on landing skips the orientation test for airs under 0.2 s so lip scrambles are not counted as missed landings. Standing on a deck for more than 70 ticks is a bail (`Auf dem Deck gelandet`).

The game and every recovery start with a roll-in on wall A's transition 0.95 m above the flat (lower on the extensions if their coping is not high enough) at 0.8 m/s, so the first crossing already reaches the far wall. Test fixtures keep the flat default unless they pass `start:true`.

## Tricks

The implemented tricks use distinct physical degrees of freedom:

- Tabletop drives the torso hip hinge relative to the bicycle/pelvis, so bicycle and rider counter-rotate under internal reaction. Returning within 0.16 rad at a manageable relative rate counts as a catch after visible articulation.
- Barspin rotates the physical fork/front-wheel assembly relative to the frame with both grips released. The head actuator is capped at 45 N·m, 600 W and a 24 rad/s target rate.
- Tailwhip removes the foot and ordinary grip constraints and joins the rider assembly to the fork at its existing pose; the frame/rear-wheel assembly rotates around the head under reaction torque capped at 180 N·m and 1600 W. Feet reconnect only within 0.16 rad of the catch pose, under 1.3 rad/s relative speed, with foot reach within 0.87 m and hand reach within 0.605 m.

With timing help the tabletop return starts 0.34 s before the predicted landing. Ordinary trick input buffers for 21 ticks; a trick requested together with a jump waits for that jump's takeoff, including a lip-timed one. With timing help a request is rejected (`Mehr Höhe für …`) when the ballistic clearance estimate leaves less than its duration plus 35 ms: 300 ms tabletop, 370 ms barspin, 500 ms tailwhip, plus 0.32 s while an unfinished half turn is pending. A catch only queues a possible trick; the following supported landing emits `land.tricks`, and only that landing banks points. Uncaught hands or feet, more than 8.5 m/s normal impact, more than 5.5 m/s sideways contact or a missed catch bail. Recovery rebuilds the rig with the roll-in after 1.45 s.

## Measured behaviour

Headless traces with the vendored bundle, default timing help, pump held throughout and the roll-in start. These are deterministic regression samples, not a guarantee for every input sequence.

| Trace | Result |
| --- | --- |
| Pump only, central line, 60 s | 25 coping airs, 0.25–0.71 m above coping; 24 completed 180s; no bail |
| Pump only, starting at z = −5.5 m, 60 s | 25 coping airs, 0.09–0.77 m; all 25 completed 180s; no bail |
| Pump only, starting at z = +5 m, 60 s | 23 coping airs, 0.06–0.24 m; all 23 completed 180s; no bail |
| F + tapped direction, flat, stationary or ±2.2 m/s | Both directions complete a real hop 180; backward starts land half-cabs; no bail through one second after landing |
| Ground Left/Right, 0.5 s at 2.5 m/s | 0.375–0.378 m lateral travel on either heading, previously 0.046–0.049 m; Up/Down remains about 0.199 m |
| Steer from centre toward z = ±5.3 m, then release | Reaches within 0.35 m in 9.3–10.5 s; 9–11 coping airs and no bail in each 30 s run |
| Isolated air under simultaneous controls | Existing ballistic COM, gravity and internal angular-momentum checks pass |

Known limits: the rider can drift along the coping, including away from the initial extension. The large-extension line uses smaller airs to keep its return stable. One central-line landing did not satisfy the completed-spin threshold, although the run continued without a bail. A trick air with no airtime left for the half turn can land backward and tip on the descent; advanced trick combinations and direct-mode airs still require timing. The new basic loop does not establish expert riding validation, novice usability acceptance, riser-transfer stability or real-phone performance.

## Public simulation API

Initialize the locally bundled `window.RAPIER`, then construct `new BMX.Physics()`.

- `step(input, dt=1/120)` advances exactly one tick. Input fields are `pump`, `brake`, `lane`, `spin`, `tabletop`, `barspin`, `tailwhip`, `pop` and `assisted`. The diagnostic-only `passive` disables actuators, and `noRecovery` holds a bail for tests.
- `reset({start,x,z,speed,heading,y,velocity,quaternion})` rebuilds the rig. `start:true` is the game's roll-in; omitted X fits the flat; explicit Y is useful for isolated airborne fixtures.
- `snapshot()` is read-only. It includes each body's `position`/`quaternion`, contacts and contact details, signed `speed`, `mode`, `bailReason`, `support:{hands,feet}`, trick data, COM/velocity/mass, angular momentum, mechanical energy, actuator diagnostics, `steering`, `popPhase`, `popPending`, `schwung`, `airPeakHeight`, `airHeight` (lower tire clearance above the local coping) and `spin` (`{target, direction, turns, done, progress}` or null).
- `drainEvents()` returns and clears events: `takeoff` (`position`, `velocity`, `forward`, `hopTurn`), `trick-start`, `catch`, `land` (`tricks`, `airTime`, `impact`, `position`, `clean`, `height`, `region`, `spin`, `halfCab`, `forward`), `trick`, `bail`, `recover` and `feedback`.
- `dispose()` frees the WASM world.

There is no DOM, timer, renderer, storage or network ownership in this module. Root integration owns pause, fixed-step accumulation, input edges, sessions and score storage.

## Verification

Run `node games/heusi-bmx/tests/check-physics-node.cjs`; it reports every failing check rather than stopping at the first. The riding checks encode the traces above: sustained pump-only coping airs without a bail for 60 s on each of three lines, cancellation of automatic approaches, tapped low-hop 180s and half-cabs with preserved travel momentum, lip airs with a completed half turn on both walls from a flat-approach jump request, standing-start and short-run hop tricks, signed spin sense from a held direction, fakie travel, steering signs on both headings, bail recovery, deterministic replays and the isolated-air conservation checks. Remaining acceptance includes riser transfers, phone performance and novice/experienced-rider playtesting.
