# Acorn Overdrive · Afterglow

A three-lap 3D roller racer for the Juno Overtime series. Start in sixth, find a gap between five rival skaters and build a faster line with each lap. The wheels paint two ribbons of light. Your previous lap stays on the road in gold, ready to ride for extra speed.

Build from the repository root with `python3 tools/build.py acorn-afterglow`. Open `dist/games/acorn-afterglow/index.html` in a WebGL-capable browser. All artwork, fonts, meshes and sound synthesis work offline. For an itch.io bundle, add `--itch` to the build command.

| Circuit | Setting | Original score |
| --- | --- | --- |
| Sunset Bay | Palm-lined curves and a long climb through the skyline | Pacific Drive, 132 BPM |
| Ion Heights | Tight switchbacks among crystalline towers | Electric Blue, 144 BPM |
| Solar Circuit | Long redline straights and orbital sculptures | Redline 2088, 156 BPM |

Select a circuit with the arrows and click the track name at the bottom of the screen to preview its music. Press Enter or choose **Start Race**.

| Action | Keyboard | Touch |
| --- | --- | --- |
| Steer | ← → or A D | Left and right arrows |
| Brake | ↓ or S | Brake |
| Carve | Hold Space | Hold Carve |
| Look back | Hold C | Hold the map |
| Pause | P or Esc | Pause button |
| Sound | M | Speaker button or pause menu |
| Fullscreen | F | Expand button, when supported |

Juno accelerates automatically. Hold a carve through a bend and release once the charge turns gold. Wait for 92% for a perfect carve. Draft close behind another skater, take a cyan boost pad or launch a spin from a pink ramp. Three acorns ignite four seconds of Overdrive. On laps two and three, decide when to leave your gold trail for a better line.

At the finish you can download a trackside highlight as a PNG. Photos stay in memory until you leave the results. Only the sound setting and personal best for each circuit persist in local storage.

[Race physics](docs/PHYSICS.md) · [Title artwork and generation prompt](assets/ART.md) · [Embedded third-party licenses](assets/licenses.txt)

Run the deterministic race checks from the repository root with `node games/acorn-afterglow/tests/sim.test.cjs`.
