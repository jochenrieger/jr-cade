# Heusi Rollerskate 2

Comic, cel-shaded vert on quad roller skates at the Heusenstamm skatepark, hosted by jr.doing from the pixel-art skate shop on the splash. Made for [Heusenstamm Enthusiasten](https://www.heusenstamm-enthusiasten.de/).

**Earn your altitude.** No button adds speed. It comes only from leg timing: go low on the flat, extend in the transition while the ramp presses back. Tuck in the air to spin and flip faster, open up to spot the landing.

Pick the male or female skater (same physics), then a mode:

- **75 Seconds of Fame** (`ruhm`): score against the clock, with bronze, silver and gold medals. A last air still counts after the buzzer.
- **Height Hunt** (`hoehe`): no clock, three bails, one goal: higher.
- **Free Skate** (`frei`): no clock, no limit.

Hold **Space** to crouch and release it to extend; the first press drops in, and in the air Space tucks. **Left / Right** held just before the lip throws a spin, **Up / Down** a Backflip or Frontflip; on the ramp Up / Down carve across it. **G** (or S) holds a Safety Grab, **X** (or D) locks a Coping Grind on a slow approach with sideways speed, **Shift** brakes with the toe stop. **Escape** pauses, **R** restarts, **B** mutes. Touch buttons cover everything except the brake.

Personal bests stay in the browser. There is no online leaderboard.

## Maintenance and verification

Build with `python3 tools/build.py heusi-rollerskate-2` from the repository root, then open `dist/games/heusi-rollerskate-2/index.html` or run `python3 tools/serve.py`.

| Module | Owns |
| --- | --- |
| `src/sim.js` | Positions, velocities, rotation, score, timers, lives, medals and coach hints. Deterministic, no DOM; it also runs in Node. |
| `src/render.js` | The three.js scene, rider pose, camera and effects. It only consumes state and events. |
| `src/audio.js` | Synthesised music and effects, driven by the same state and events. |
| `src/main.js` | Input, screens, HUD, hit-stop, saved settings and bests, and the frame loop. |

`src/index.html` is the build template. The menu, HUD, help, results and touch markup is in `src/partials/`, the shop styling in `src/styles.css`, and the HUD, touch and results styling in `src/game.css`.

Read the contract for the area you change, and update it together with the help modal:

- [PHYSICS](docs/PHYSICS.md): ramp, legs, air, landing, grind and bail. Read before any gameplay change.
- [CONTROLS](docs/CONTROLS.md): keyboard, touch and what each input does in each state.
- [SCORING](docs/SCORING.md): points, multiplier, medals, modes and saved bests.
- [AUDIO](docs/AUDIO.md): tracks, adaptive layers and effects.
- [TESTING](docs/TESTING.md): what the suites cover and the visual checks they cannot replace.

Tests, from the repository root:

```sh
node games/heusi-rollerskate-2/tests/sim.test.cjs
python3 tools/test_heusi_rollerskate_2.py
```

Heusi Rollerskate and Heusi Rollerskate 2 are independent games. Never sync constants, controls, art or fixes between them.

## Look and copy

The interface is English by decision, the only English game among the otherwise German Heusenstamm Sessions. Two things stay German:

- The Hessian greeting "Ei gude!" on the splash, as local flavour.
- Internal ids: the modes `ruhm`, `hoehe` and `frei`, the pump grades `perfekt`, `gut`, `mau` and `falsch`, and the medal `silber`. Translate them for display only; saved data and tests depend on them.

Write the host as "jr.doing" in running text and "JR.DOING" on the sign.

The splash is a pixel-art skate shop, kept from Heusi Rollerskate. Its portrait shows a real person; keep the likeness. Splash palette: lime `#a8d50d` for the speech bubble, sign, start action and character selection, charcoal `#16181a`, off-white `#f5f4f1`, orange `#ff8a3d` for the board of personal bests and the first character portrait, pink `#ff6f9a` for the second.

In-game art direction:

- Flat toon shading with halftone shadows and thick ink outlines (`#161224`) under a sunset sky from `#ffd166` to `#ff9f68`, on a cream ramp (`#f4e4c1`).
- Accents: hot pink `#ff3b6b`, cyan `#2ce8f5` and lime `#c8ff2e`. Lime marks good timing and clean landings; pink marks danger and records.
- The HUD is skewed comic panels in off-white `#fffdf5` with ink borders and hard shadows, set in Anton.

The three.js and font licenses are embedded in the HTML template, `src/index.html`. Keep them there.

The two skaters are grown-up comic figures with jointed hands (open, fist and grab states), engraved hatching in the shadow band of body and clothes, and a heavier contour than anything else on screen. Their heads are flat "sticker" heads: bean eyes, brows, a button nose, a simple mouth and unhatched skin. The male skater is the shop host from the splash, clean-shaven in the game (black cap with a white skate mark, short grey hair, blue tee with a skate print); the female skater has a pink helmet, a ponytail and her own ready and air poses. The crowd is one merged draw and stays smaller and more muted than the skater.

The lobby cover (`assets/share/cover.jpg`) and the share card are staged by `assets/share/cover-scene.js`: evaluate it in the built game opened with `?test=1`, wait until `window.__cover` is set, and save the frame at 1488 × 837 (cover) or 1200 × 630 (share card).
