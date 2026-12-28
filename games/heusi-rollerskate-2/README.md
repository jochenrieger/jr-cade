# Heusi Rollerskate 2

Comic, cel-shaded vert on quad roller skates at the Heusenstamm skatepark, home of the jr.doing roller skate shop. Made for [Heusenstamm Enthusiasten](https://www.heusenstamm-enthusiasten.de/).

**Earn your altitude.** Speed comes from leg timing: go low on the flat, extend in the transition while the ramp presses back. In the air you turn for as long as you hold an arrow and stop when you let go, so every landing is yours: straight is clean, crooked is sketchy, sideways is a bail. Landing help in the settings (Easy, Real by default, Pure) only sets how many of the last degrees are pulled straight and whether the pump helps.

Pick the skater in the black cap or the pink helmet. Both ride with the same physics. Enter an optional name for the crowd to cheer, choose a mode and press **Enter** or **Start Run**.

- **90 Seconds of Fame** (`ruhm`): score against the clock, with bronze, silver and gold medals. A last trick still counts after the buzzer.
- **Height Hunt** (`hoehe`): no clock, three bails, one goal: higher.
- **Free Skate** (`frei`): no clock, no limit.

When the clock or the bails run out, the score locks and the skater rolls home to a pose while the last trick is printed as the cover of your issue. The score counts up, the medal is stamped on, and the results page grows out of both; the cover can be saved as a picture.

Hold **Space** to crouch and release it to extend; the first press drops in, and in the air Space tucks, which turns faster. On the ramp a fresh **Left / Right** press is a 180 and **Up / Down** carve. In the air Left / Right spin and a fresh Up / Down press flips on airs above 1.5 m: hold to turn, let go to stop. A needle beside the skater shows where the turn would stop.

The letters choose the body part and the arrows the version. **A** is the legs: Straddle Air, with Up a Straight Leg Air, with Down a Zen Air; on the coping a tap is a Frontside Stall and a hold a Frontside Slide, with the arrows a Backside Slide, Backslide or Fastslide. **S** is the hand on the skate: Safety, with Up a Liu Kang, with Down a Method, while tucked a Cannonball. **D** is the hand on the coping: tap for a Handplant 180, hold for an Invert, Up inside it for a Death Drop. **F** (or X) is the trucks: tap for a Rock to Fakie or, out of an air, a Toe Stop Stall; hold for a 50-50, Up for an Axle Grind and again for a 5-0, Down for a Soul. Release a grind or slide in the green window, Space hops off. All names are the ones quad skaters use. **Shift** brakes with the toe stop, **Escape** pauses, **Backspace** restarts, **B** mutes. Touch buttons cover everything except the brake.

Personal bests stay in the browser. There is no online leaderboard.

## Maintenance and verification

Build with `python3 tools/build.py heusi-rollerskate-2` from the repository root, then open `dist/games/heusi-rollerskate-2/index.html` or run `python3 tools/serve.py`.

| Module | Owns |
| --- | --- |
| `src/sim.js` | Positions, velocities, rotation, score, timers, lives, medals and coach hints. Deterministic, no DOM; it also runs in Node. |
| `src/render.js` | The three.js scene, rider pose, camera and effects. It only consumes state and events. |
| `src/ink.js` | The ink printer: scene materials, the two render targets and the print pass that draws every line. Needs WebGL 2. |
| `src/audio.js` | Synthesised music and effects, driven by the same state and events. |
| `src/main.js` | Input, screens, HUD, hit-stop, saved settings and bests, and the frame loop. |

`src/index.html` is the build template. The menu, HUD, help, results and touch markup is in `src/partials/`, the title screen and panel styling in `src/styles.css`, and the HUD, touch and results styling in `src/game.css`.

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

The interface is English. Keep the internal ids for the modes (`ruhm`, `hoehe`, `frei`), pump grades (`perfekt`, `gut`, `mau`, `falsch`) and medal (`silber`). Translate them for display only. Saved data and tests depend on them.

The title screen looks down the coping at the selected skater on the live ramp. The tilted title, halftone burst and lime start button use the same print colours as the HUD. The skater buttons show the black cap and the pink helmet. Switching skaters changes the model on the deck. Start pulls the camera back to the gameplay shot in half a second. Reduced motion holds the title pose still and cuts straight to play.

Write the shop name as "jr.doing" in running text and "JR.DOING" on the booth. The crowd holds up the player's own name, or "GO!" when the field is empty. The same optional name appears on the drop-in prompt, the results headline and the personal bests panel. Both skaters share the name and records in this browser.

In-game art direction:

- An engraved evening print: flat colour, violet core shadow and brush strokes that thicken into black, real cast shadows, warm rim light. Ink is `#0e0a1c`; the sky runs from `#33497c` over `#e7765c` to `#ffc67e` behind spruces and the Frankfurt skyline; the ramp is `#d9c19a`.
- Lines come from the print pass (`src/ink.js`), not from outline meshes: thin inner lines between parts and at creases, and one heavy contour with a paper edge that only the skater gets. Parts that share an outline id have no line between them. Weight and stroke density follow the size of the figure on screen.
- Accents: pink `#e8315f`, cyan `#3fc4cc` and lime `#c3ea2c`. Lime marks good timing, clean landings and the coping; pink marks danger and records.
- The HUD is skewed comic panels in bone `#f6efdf` with ink borders and hard shadows, set in Anton.
- A device that cannot hold 60 fps gets fewer pixels, never fewer frames.

The three.js and font licenses are embedded in the HTML template, `src/index.html`. Keep them there.

The two skaters are cool adults with a daredevil streak, never toys and never grim: loose clothes that hide the joints, jointed hands (open, fist and grab states) and real quads with trucks, toe stops and laces.

- He is the shop host: black cap (crown and brim only, ears free) over cropped grey hair, amber aviators, at most light stubble, half a grin with a chipped tooth, an open blue rink shirt over a bone tee, torn khaki shorts with a sewn-on patch, striped tube socks, dark striped boots on orange wheels.
- She is a beauty who picks fights with ramps: pink helmet with stickers, a crack and road rash, oxblood ponytail, open amber eyes with a winged lash line, a small upturned nose, a plaster on the cheek, freckles, hoops, a black vest with a back patch over a cropped tank, ripped teal trousers, bone boots on teal wheels.
- Both wear the marks of their slams: taped fingers, one taped and one ground-down knee cap, a graze, mismatched laces, scuffed toes. A clean landing with a 360, a flip or two tricks earns a fist pump.
- Eyes stay clear of shadow and engraving, her nose and mouth nearly so: thin alpha in the face texture marks them for `src/ink.js`. A small figure swaps to a bolder face drawing.

The crowd shares the language in one merged draw, with calmer colours and no contour.

The lobby cover (`assets/share/cover.jpg`) and the share card are staged by `assets/share/cover-scene.js`: evaluate it in the built game opened with `?test=1`, wait until `window.__cover` is set, and save the frame at 1488 × 837 (cover) or 1200 × 630 (share card).
