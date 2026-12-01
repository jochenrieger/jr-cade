# Acorn Overdrive

Juno carves a coastal halfpipe above the ocean at Kap Koralle. Juno and her quad skates use rounded 3D forms and smoothly lit materials. The pine-covered sea stacks, lighthouse and varnished maple ramp sit against a painted coastal horizon. High-resolution rendering is enabled by default. On slower devices, clear **Hohe Auflösung** in the Mischpult to draw at standard resolution. The title illustration was generated for this edition. The scenery, lettering and favicon are authored locally.

Build with `python3 tools/build.py acorn-overdrive`. Open `dist/games/acorn-overdrive/index.html` (or run `python3 tools/serve.py`) to play offline. All runtime assets, fonts, sound synthesis and Three.js are embedded in that HTML. Camera settings and trick recordings use this edition’s own keys.

This edition branched from squirrroll v1.4.0. Hold Space or PUMP to gain speed, or press downhill and release on the opposite climb for extra lift. In the air, tap T to whip the tail, or hold a spin arrow and tap T for a Rotor. **Steuerung** opens with four basic controls. Expand a topic for individual tricks, landings, balance or camera controls.

- **Freifahrt** is selected on your first visit. Reloading restores the last mode you selected in this game. Skate for as long as you want and end through pause.
- **Punktejagd** gives you 90 seconds to score, followed by Juno’s automatic finale.
- **Auf Sendung** builds a three-channel soundtrack. A fall or expired clock gives you another attempt at the same channel. After the encore, your mix stays live until you end the show.
- **Brandungsbar** gives you two drink requests in one open-ended ride. A Hand Tap makes the rabbit shake citrus over short bass offbeats. A Tail Whip earns a pour and sliding bass. You can repeat either mix.
- **Grind üben** starts Juno on the coping. Each save or fall leads to a result and an immediate retry.

See the [physics contract](docs/PHYSICS.md). Run `python3 tools/test_acorn_overdrive.py` to exercise the soundtrack, rider, tail moves, controls, banking, practice and recovery.
