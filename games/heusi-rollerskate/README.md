# Heusi Rollerskate Vol. 2

Quad roller skates on the 4.5 m vert of the Heusenstamm skatepark, hosted by jr.doing from his Rollschuhladen ("Rollen. Rampe. Rock'n Roll."). The interface is German. Made for [Heusenstamm Enthusiasten](https://www.heusenstamm-enthusiasten.de/).

Pick the male or female skater (same physics), then a mode:

- **Tape Run**: film four ordered clips, opening with a Safety Grab and ending with a Backflip. Retry single takes, and record your own camera footage with **Clip** where the browser supports capture.
- **90-Sekunden-Run**: the classic score session with ordered tasks.
- **Frei fahren**: no clock.

Hold **Space** to pump and release near the lip to pop. A fresh **Left / Right** press low in the ramp is a 180-Hop into fakie; in the air the arrows spin. **A** is a Liu Kang kick and holding **S** a Safety Grab. Hold **F** in the air for a Tuck Air, adding A for a Stag or S for a One-Foot Air, and let go before landing. **E** spends a full Special meter on a Backflip. At the coping, tap **D** for a Hand Tap or hold it for an Invert and release in the green window; press F during a stable Invert for a two-hand Death Drop. Hold F near the lip for a Toe-Stop Stall. A timed **Up / Down** press starts a 50–50 grind, F toggles the one-foot 5-0. **Shift** brakes, **1–5** or **K** change the camera, **B** mutes, **Escape** pauses. Touch buttons relabel themselves for the current situation.

The skates stay on in a bail: you slide on the knee pads and push back up over the toe stop.

The hall of fame is a shared online list and needs a leaderboard backend. This arcade build has none, so the board stays empty and scores are not saved; see [HALL_OF_FAME](docs/HALL_OF_FAME.md).

## Maintenance and verification

Build with `python3 tools/build.py heusi-rollerskate` from the repository root, then open `dist/games/heusi-rollerskate/index.html` or run `python3 tools/serve.py`.

Read the contract for the area you change, and update it together with the help modal:

- [PHYSICS](docs/PHYSICS.md): ramp, stance and fakie, hops, timing windows. Read before any gameplay change.
- [COPING](docs/COPING.md) and [BAILS](docs/BAILS.md): Hand Tap, Invert, Death Drop, Toe-Stop Stall, grinds, knee-pad recovery.
- [CONTROLS](docs/CONTROLS.md), [SCORING](docs/SCORING.md), [AUDIO](docs/AUDIO.md), [HALL_OF_FAME](docs/HALL_OF_FAME.md).
- [TESTING](docs/TESTING.md): `python3 tools/test_heusi_rollerskate.py` and the visual checks it cannot replace.

Simulation owns stance, hops and trick phases; rendering only consumes state. Coping tricks need physical entry and release conditions. The sources began as a clone of Heusi Half Pipe and have diverged on purpose: do not sync changes between the two games.

German player copy says Rollschuh(e), Rollen, Stopper and Pads, never "Quad". Write the host as "jr.doing" in running text and "JR.DOING" on the sign. Splash palette: off-white bubble, lime start action and character selection, orange `#ff8a3d` for the sign and hall of fame, pink `#ff6f9a` as the second character accent. The splash portrait is pixel art of a real person; keep the likeness. Embedded library and font licenses are in the HTML template.

The lobby cover (`assets/share/cover.jpg`) is staged by `assets/share/cover-scene.js`: evaluate it in the built game opened with `?test=1` and save the frame at 1488 × 837. Its rider is a cover-only rebuild with fuller anatomy, not the in-game figure.
