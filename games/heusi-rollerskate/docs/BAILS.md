# Knee-pad bail simulation

The authoritative implementation is `games/heusi-rollerskate/src/game.js`. Rebuild from the repository root with `python3 tools/build.py heusi-rollerskate`. The bail contract is maintained independently from the skateboard game.

Bails run in the existing 120 Hz fixed-step simulation, independently of rendering. The rider follows the ramp’s arc-length coordinate. Gravity is projected onto the tangent. Contact load includes gravity along the surface normal and centripetal acceleration through the curved transition. A bounded Coulomb friction impulse opposes combined longitudinal/lateral slip, without reversing velocity in one step. Landing dissipates momentum; bracing increases towards the flat, where the rider modulates drag towards a stop near the center. These coefficients are tuned for gameplay, not measured pad/ramp properties.

Both pads stay above the ramp surface. An articulated kneeling model follows the local tangent and outward normal, then rises through a short recovery (`PAD.recoverTime` 0.8 s). The skates stay on the feet throughout: there is no loose board, no runaway prop and no retrieval animation (the clone removed `looseBoard`, `escapedBoard` and the board branch of `slideContact()`). The knee-slide rig carries the same quad skates, tilted 0.35 rad on the slide; in the recover phase the front skate tips onto its toe stop while the rider pushes up. This tip is rendering only. Copy: "KNIESLIDE!" with the bail reason, then "WIEDER AUFSTEHEN · Pads abklopfen. Die nächste Line wartet." There is no coping respawn or renderer-driven displacement. This is a constrained contact model, not a biomechanical ragdoll solver.

Validation: `check-bails.js` runs via the browser’s opt-in `?test=1` harness (`python3 tools/test_heusi_rollerskate.py`). It covers both walls at 0, 3, 8, 14 and 16 m/s, lateral slip, pad mesh clearance, pause invariance, and waiting for recovery when the session timer expires. The pre-existing skating/trick regression suite also passes.

## Repertoire failures

Hand Tap returns automatically after its brief support. An Invert release within the initial 0.18 s converts to Hand Tap; after that, an early, late or unstable release bails. Death Drop requires completed rise and turn plus a valid release; lost support, incomplete turn or timeout bails through the same knee-slide system. Toe-Stop Stall releases safely at 0.28–1.1 s; holding beyond 1.4 s loses support. A held F air pose or less than 0.15 s recovery before touchdown bails. Cancel pending contact/air credit on failure, clear incompatible hop/pose/support state, and preserve physical momentum into the slide.

Both selectable characters use the same pad contacts and recovery timing. Changing appearance must also update the knee-slide rig; it must not alter score, collision bounds or failure thresholds. Test each character and both walls.
