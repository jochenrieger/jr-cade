# Acorn Overdrive · Neon Apex

A night grand prix at Cape Coral, and [Neon Trails](../acorn-neon/README.md) taken out of the halfpipe. Juno races five rivals on roller skates around a banked boardwalk circuit over the sea. She has no engine. Speed comes from her legs: crouch on the straight, stand up in the berm, and the apex throws her forward. The camera follows from behind. A second camera stands on a tripod beside the finish line with its shutter open for the whole race, and at the end the session is developed into a photo of everything it gathered: the light of every lap, star trails, the fan of the lighthouse beam and the field frozen by the flash as Juno crosses the line.

Build with `python3 tools/build.py acorn-apex`. Open `dist/games/acorn-apex/index.html` (or run `python3 tools/serve.py`) to play offline. The page is drawn on a 2D canvas with a hand-written perspective projection and has no rendering dependency. Fonts and sound synthesis are embedded. Anton and Space Grotesk are the font files the night session already ships.

- **Race** puts Juno last on a grid of six. Cape Coral Ring runs three laps, Lighthouse Hook and Moonpath Drop two. A race takes about a minute.
- **Bulb** gives her the circuit alone, without a countdown, until you close the shutter from the pause menu.

Hold Space to crouch and let go to stand up. Standing up where the Pump meter is lit adds speed, once per berm, dip or crest. A clean pump extends the Flow, which raises her stride speed and cuts the wind. The arrows carve. T swings the tail out as a rudder for corners a carve alone will not hold. Kickers throw her into the air, where a fresh press of an arrow turns a barrel roll and T is a Tail Whip. A landed trick pays boost. Skating in a rival's light trail is a tow. Three acorns charge the Overdrive, and the up arrow fires it: five seconds of thrust with light in every color and the soundtrack through a waveshaper.

**Save Photo** downloads the print as a 2560 × 1620 PNG. The menu keeps the last four photos as a contact sheet. They are stored in this browser only and are never uploaded. Best times, the chosen circuit, the sound preference, the photo counter and the contact sheet use `acorn-apex-*` storage keys. The game makes no network requests.

The lobby cover is `assets/share/cover.jpg`, a frame of the chase camera from a pilot's race on Cape Coral Ring with seed 3. The link preview is `assets/share/acorn-apex-og-v1.jpg`, a 1200 × 630 card, and `python3 tools/render_share_card.py acorn-apex` sets the title over the cover. `python3 tools/check.py` checks the metadata and the JPEG in the release.

See the [physics contract](docs/PHYSICS.md). The draft for the next version is in [docs/NEXT-LEVEL.md](docs/NEXT-LEVEL.md), and `node games/acorn-apex/tests/measure.cjs` prints its baseline numbers. Run `python3 tools/test_acorn_apex.py` for the simulation checks in Node and one piloted race in a muted test browser.
