# Presentation

The look is an inked adult comic: heavy blacks, engraved hatching, a limited dusk palette with blood red and acid green, dry humour. No cute proportions, no rounded pastel UI, no confetti. The king is a threat with a bad mood, the riders are lean and unimpressed.

## Modules

| File | Owns |
| --- | --- |
| `ink.js` | G-buffer and print pass: hatching along the per-vertex coordinate `aH`, ink edges from id, depth and normal, white sticker contour around the rider, speed lines, two-colour impact frames |
| `world.js` | Ramp, crowd, scoreboard, sky; the light sets `feierabend`, `regen`, `flutlicht` |
| `rider.js`, `king.js` | Figures and their poses; `CAST` lists the riders |
| `props.js` | Fruit, cans, seeds, juice, dust, rings |
| `comic.js` | 2D overlay: lettering, captions, speech, timing aids, the comic page |
| `audio.js` | Synthesised effects and two tracks, "Ich häng hier nur rum" (menu) and "Krone runter" (run) |
| `game.js` | Input, camera, hit stop, slow motion, HUD, sheets, storage |

Figures interpolate between two simulation ticks. Hit stop and slow motion delay the ticks; they never change them.

## Rules

- The trail is red exactly while `Sim.armed(S)` holds. It is the main cue for a hit and must stay readable in all three light sets.
- Lettering names what just happened in one or two words. HUD values sit on black plates; nothing covers the rider or the coping ring.
- An impact frame appears at most once per 0.9 s. "Weniger Wackeln und Blitze" (preset by `prefers-reduced-motion`) removes impact frames, shake, slow motion, speed lines and vibration and shortens hit stop.
- One coaching sentence at a time, repeated until the player has done it once.
- The light set changes every two kings. Georgeo speaks only his existing line.
- Without WebGL 2 the page explains that instead of starting. Below roughly 50 fps the render resolution drops in steps, down to half.

## Comic page

`Comic.page()` draws a 1500 × 2000 canvas from up to four stills taken during the run (knockout, Königssturz, best trick, hit, fall, last frame) plus the result. It stays on the device; "Comicseite speichern" downloads a PNG.

## Stored data

`localStorage`, prefix `heusi-koenigssturz-`: `prefs`, `memory` (runs, lessons learnt, Der Kern) and `hall` (top ten of 90-second runs). The game sends nothing anywhere.
