# MARK · Heusenstamm BMX

BMX on the mini ramp of the Heusenstamm skatepark, rebuilt from on-site photographs and measurements and hosted by Mark König from his workshop. The interface is German. Made for [Heusenstamm Enthusiasten](https://www.heusenstamm-enthusiasten.de/). The game shares no code, storage or scores with the two skate games of the series.

From the repository root:

```sh
python3 tools/build.py heusi-bmx
python3 tools/serve.py
```

Open `http://127.0.0.1:8091/games/heusi-bmx/`. The generated `dist/games/heusi-bmx/index.html` is self-contained, including graphics, music, renderer and physics WASM. It can also be opened directly as a local file. Browser storage for local files varies by browser.

Pick **60-Sekunden-Session** (default) or **Frei fahren** with the mode switch, then press the start button; the choice is remembered on the device. While riding, the key strip at the bottom right can be collapsed with **Tasten**, which is also remembered. For the first airs, leave **Timinghilfe** on and hold Space: the rider builds speed, prepares a jump at the coping and turns back toward the ramp. Keep holding to repeat the line. Release to coast; releasing or braking cancels an automatic jump that has not yet begun. The Schwung bar shows approach readiness, and **Absprung bereit** means a lip jump is queued.

F requests a deliberate supported hop, with lip timing assistance when appropriate. Press F with Left or Right for an immediate 180 hop in that direction; the direction is remembered after release. While rolling backward, this is a half-cab that turns the bike to face its existing travel direction. The turn does not reverse travel momentum or create extra speed. Left and Right steer firmly while the tires contact the ramp, or choose the wall-air spin direction. Up and Down make fine line adjustments across the ramp, Up away from the default camera and Down toward it. Holding a direction during a wall air can request an additional half turn when enough airtime remains. A holds a tabletop, S requests one barspin, D requests one tailwhip. Start with plain airs before adding tricks; advanced catches and turns need enough airtime. Shift brakes, C cycles four cameras (1–4 select Seite, Verfolgen, Übersicht and Park directly), B toggles sound and Escape pauses. Touch controls provide the same actions. Sound is enabled by default; an explicit saved mute is respected.

The original C64-style soundtrack has two 32-bar songs: **Goldene Speichen** (116 BPM, warm workshop groove) and **Beton & Rückenwind** (144 BPM, melodic chip rock). The workshop attempts autoplay on arrival, then retries on a click, tap or keypress if the browser blocks it. Toggle music with the workshop footer button or B; the songs switch automatically when entering or leaving a ride. Sound pauses with the game and stops in hidden tabs. The sound preference is remembered; a fresh page may require a click or keypress to unlock browser audio. The approved stereo music mixes are embedded in the HTML; mechanical effects are synthesized locally. Neither needs audio downloads. See [the soundtrack contract](docs/AUDIO.md).

The default timing assistance prepares lip jumps while pumping, checks trick airtime and helps return a tabletop before landing. The direct setting leaves jump timing to F and does not schedule jumps from pumping. Space release only coasts in both settings. Both use the same gravity, ramp, tire contacts and bike, with explicit, bounded assists described in the physics contract: a pumping servo, an attitude hold, a lateral grip supplement, and a return pull with an automatic half turn on qualifying wall airs. These are game simplifications for the reduced rider model on the measured 61° to 64° lips, not claims about real riding. Every ride and every recovery starts with a roll-in from wall A. Scores are awarded on landed tricks, with reduced points for repeated moves, and on each air by its height above the local coping, with a higher multiplier on the two extensions. A session also runs four ordered challenges that pay a bonus when completed. Local records are separate for assisted and direct sessions. There is no online leaderboard.

## Source and contracts

- [Geometry](docs/GEOMETRY.md): supplied dimensions, height datum, fitted profiles and remaining estimates.
- [Physics](docs/PHYSICS.md): the articulated bicycle, controller, contacts and limitations.
- [Controls](docs/CONTROLS.md): keyboard, touch, pause and interface behavior.
- [Testing](docs/TESTING.md): repeatable checks and human acceptance work.
- [Architecture](docs/ARCHITECTURE.md): module interfaces and simulation ownership.

Three.js r160 renders the scene. Gameplay runs at 120 Hz, with Rapier 3D deterministic compat 0.20.0 integrating six dynamic bodies in two 240 Hz substeps per tick. The local [vendor manifest](assets/vendor/manifest.json) records hashes and the adjacent license files retain upstream notices. Ordinary builds use only checked-in assets and Python's standard library.

Only when deliberately rebuilding the Rapier bundle:

```sh
cd games/heusi-bmx
npm ci --ignore-scripts --no-audit --no-fund
npm run vendor
```

Update the vendor hash and run `python3 tools/test_heusi_bmx.py` after changing a dependency. Do not upgrade the sibling games incidentally.

The measured height datum and center-section interpretation of the 8.10 m coping span are explicit modeling assumptions. Extension widths, transition radii and background details still include photo estimates. The game is a custom riding simulation; it has not received professional rider validation or real-phone performance validation.

Rapier owns dynamic integration and contact; assists are explicit and documented, never hidden in renderer transforms. Keep the supplied ramp dimensions, the separate 0.20 m ground offset and the two-line wooden sign `MARK‘S` / `BRETT`. The splash portrait is pixel art of Mark König, a real person; keep the likeness and signature as they are.

The lobby cover (`assets/share/cover.jpg`) is staged by `assets/share/cover-scene.js`: evaluate it in the built game opened with `?test=1` and save the frame at 1488 × 837. Its rider is a cover-only rebuild with fuller anatomy, not the in-game figure.
