# Heusi Skateboard

Skateboard on the 4.5 m vert of the Heusenstamm skatepark. Georgeo runs the skateshop on the splash screen ("Local. Legende. Ladenchef."), the ramp outside his window is yours. The interface is German. Made for [Heusenstamm Enthusiasten](https://www.heusenstamm-enthusiasten.de/).

Choose **90-Sekunden-Run** for a scored session with eight ordered tasks (Aufgaben) and a hall of fame, or **Frei fahren** to practice without a clock.

Hold **Space** to pump and release near the lip to pop. In the air, **Left / Right** spin, **A** flips, holding **S** grabs (release before landing) and **E** spends a full Special meter on a McTwist. At the coping, hold **D** and release on time for a handplant, or press **Up / Down** as you arrive for a 50–50 grind; balance with Left / Right, toggle a 5-0 with **F** and leave with Space. **Shift** brakes, **1–5** or **K** change the camera, **B** mutes, **Escape** pauses. Touch buttons offer the same actions. A missed landing ends in a knee-pad slide and costs the combo, never the run.

Points multiply with the combo (up to ×8) and shrink when you repeat a trick. Landing in the marked crew line pays extra. The top ten 90-second runs are kept on this device.

## Maintenance and verification

Build with `python3 tools/build.py heusi-half-pipe` from the repository root, then open `dist/games/heusi-half-pipe/index.html` or run `python3 tools/serve.py`.

Read the contract for the area you change, and update it together with the help modal:

- [PHYSICS](docs/PHYSICS.md): ramp, fixed-step simulation, momentum, session outro. Read before any gameplay change.
- [COPING](docs/COPING.md) and [BAILS](docs/BAILS.md): handplants, grinds, knee-pad recovery.
- [CONTROLS](docs/CONTROLS.md), [SCORING](docs/SCORING.md), [AUDIO](docs/AUDIO.md), [HALL_OF_FAME](docs/HALL_OF_FAME.md).
- [TESTING](docs/TESTING.md): `python3 tools/test_heusi_half_pipe.py` and the visual checks it cannot replace.

Coping tricks need timing and physical entry conditions; they are never unconditional animations. Rendering must not mutate the simulation. This game and Heusi Rollerskate share ancestry but are maintained independently: do not sync changes between them.

The splash portrait is pixel art of Georgeo, a real local; keep his likeness and sign as they are. Embedded library and font licenses are in the HTML template.

The lobby cover (`assets/share/cover.jpg`) is staged by `assets/share/cover-scene.js`: evaluate it in the built game opened with `?test=1` and save the frame at 1488 × 837. Its rider is a cover-only rebuild with fuller anatomy, not the in-game figure.
