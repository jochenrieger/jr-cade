# Heusi Rollerskate 2 audio

`src/audio.js` synthesises everything with Web Audio; there are no samples. It reads simulation state and events and never changes them. Sound starts after the first user gesture. An audio error must never stop the game.

## Tracks

- **Menu**: a relaxed 96 BPM shop groove, 8 bars.
- **Run**: synth-punk at 128 BPM in D minor, 16 bars. Every second cycle ends in a breakdown: kick and bass drop out for half a bar under a rising lead, then the full groove lands on bar 1.

## Adaptive layers in a run

| Driver | Effect |
| --- | --- |
| Always | Drums and a quiet hook |
| First points or a good pump | Bass joins, hook gets louder |
| Multiplier from ×2 | Brass stabs, full hook |
| Multiplier from ×3 | Offbeat clav |
| Flow over 70% | Arpeggio lead |
| Average speed | Denser hi-hats |
| Air height | Music thins out and gets quieter, a soft pad fades in; the landing brings the mix back |
| Bail | Pitch and filter drop for about a second |
| `setSlowmo(true)` | Muffled mix with a soft riser, same tempo; `setSlowmo(false)` snaps back, a drop-in or finish also ends it |
| Last 10 s | Extra snares, key up a whole tone from the next bar |

## Effects

Continuous sounds follow the state: rolling (speed), ramp pressure (load and speed), wind (vertical speed in the air), carving (lean) and grinding (balance and speed). They fall silent when updates stop, for example on pause.

One-shots answer simulation events: drop-in, pump by rating, takeoff, apex (pitch rises with height), tricks, landing by quality and impact, bail, recovery, grind start and end, multiplier, record, coach, final seconds and finish. `src/main.js` triggers the `ui` sounds: `click`, `start`, `tick` (two-note chime), `stamp` (cleared goal tier) and `medal`. Unknown kinds are ignored.

## Rules

- Music and effects have separate volumes. Mute, a hidden tab and `?test=1` silence everything.
- Voices are capped (`MAX_VOICES`, `MAX_MUSIC_VOICES`). Keep the cap when adding sounds.
- A new simulation event needs a handler here only if it should be heard; unknown events are ignored.
