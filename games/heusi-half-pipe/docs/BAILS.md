# Knee-pad bail simulation

The authoritative implementation is `games/heusi-half-pipe/src/game.js`. Rebuild from the repository root with `python3 tools/build.py heusi-half-pipe`.

Bails run in the existing 120 Hz fixed-step simulation, independently of rendering. The rider follows the ramp’s arc-length coordinate. Gravity is projected onto the tangent. Contact load includes gravity along the surface normal and centripetal acceleration through the curved transition. A bounded Coulomb friction impulse opposes combined longitudinal/lateral slip, without reversing velocity in one step. Landing dissipates momentum; bracing increases towards the flat, where the rider modulates drag towards a stop near the center. These coefficients are tuned for gameplay, not measured pad/ramp properties.

Both pads stay above the ramp surface. An articulated kneeling model follows the local tangent and outward normal, then rises through a short recovery. The released skateboard has its own surface motion; the final board retrieval is an animated assist. There is no coping respawn or renderer-driven displacement. This is a constrained contact model, not a biomechanical ragdoll solver.

Validation: `check-bails.js` runs via the browser’s opt-in `?test=1` harness. It covers both walls at 0, 3, 8, 14 and 16 m/s, lateral slip, pad mesh clearance, pause invariance, and waiting for recovery when the session timer expires. The pre-existing skating/trick regression suite also passes.
