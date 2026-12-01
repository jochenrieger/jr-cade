# Acorn Overdrive · Neon Trails

A night session at Kap Koralle and a second reading of [Acorn Overdrive](../acorn-overdrive/README.md). A camera stands at the open end of the halfpipe with its shutter open. Juno's skate wheels, her helmet lamp and the tip of her tail leave light on the exposure. During play a trail fades within a few seconds to a faint trace. When the shutter closes, the session is developed into a photo of everything the exposure gathered, with star trails, the fan of the lighthouse beam and Juno frozen by the flash at her best trick.

Build with `python3 tools/build.py acorn-neon`. Open `dist/games/acorn-neon/index.html` (or run `python3 tools/serve.py`) to play offline. The page is drawn on a 2D canvas and has no rendering dependency. Fonts and sound synthesis are embedded. Anton and Space Grotesk are the font files the coastal edition already ships.

- **60 Sekunden belichten** runs for six turns of the lighthouse. An air in progress is finished before the shutter closes.
- **Bulb** stays open until you close the shutter from the pause menu.

Juno pumps a little on her own, enough for low airs. Hold Space to crouch and release it to stand up. Standing up in the curve adds speed, crouching in the curve costs speed, and crouching on the flat, on the wall or in the air is free. In the air the arrows turn a flip and a crouch tucks Juno so she turns faster. T whips the tail in a circle. Up and down change the lane along the pipe to reach the acorn above the lip. Three safely landed acorns start the Overdrive: twelve seconds of doubled Lux, light in every colour and the soundtrack through a waveshaper.

**Foto speichern** downloads the print as a 2560 × 1620 PNG. The menu keeps the last four photos as a contact sheet. They are stored in this browser only and are never uploaded. Best scores, the sound preference, the photo counter and the contact sheet use `acorn-neon-*` storage keys.

The link preview is `assets/share/acorn-neon-og-v1.jpg`, a 1200 × 630 card. Its cover is a real exposure from a 60-second bot session with seed 3, and `python3 tools/render_share_card.py acorn-neon` sets the title over it. `python3 tools/check.py` checks the metadata and the JPEG in the release.

## Optional online top ten

By default (including GitHub Pages and itch.io builds), the `hall-of-fame-api` meta tag is left empty so the game runs purely locally using browser `localStorage` personal bests with zero external network requests.

For self-hosted deployments with a compatible leaderboard backend, pass `--hall-of-fame-api <url>` (or set `HALL_OF_FAME_API`) when running `tools/build.py`. When configured, a timed session requests a single-use token from `<api>/run` at session start and offers a name field on the developed print (sending name, Lux, highest air, best single air, airs, falls, acorns, and a random browser id — photos are never uploaded). A test page reaches the API only with `?test=1&api=1`.

See the [physics contract](docs/PHYSICS.md). Run `python3 tools/test_acorn_neon.py` for the simulation checks in Node and one bot session in a muted test browser.
