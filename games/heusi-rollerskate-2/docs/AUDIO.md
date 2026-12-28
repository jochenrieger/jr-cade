# Heusi Rollerskate 2 audio

`RS2.Audio.create()` returns the game's Web Audio engine. The first gesture calls `unlock()`, which creates the audio context and synthesises the waveforms, surface textures and short stereo reverb. Subsequent gestures can resume the same context. No sound files, downloads or external libraries are used. The engine only reads simulation state and events.

## Music

- `music('menu')` plays an eight-bar shop groove at 94 BPM. Swung sixteenths, electric keys and a rounded bass leave room for a slower version of the run melody.
- `music('run')` starts a fresh 44-bar D minor track at 140.8 BPM. The first eight bars introduce the syncopated hook. A breakbeat verse leads into a four-on-the-floor reprise. A half-time break and a rising fill set up the final two six-bar phrases. The form repeats in untimed play.
- `music('off')` fades the track and stops the sequencer. Effects have their own volume.

The sequencer uses the audio clock. It schedules 125 ms ahead and skips missed notes after a stalled frame. The song keeps its tempo through slow motion and hit-stop.

| Input | Response |
| --- | --- |
| Speed | Faster rolling adds hi-hat subdivisions. |
| Multiplier | Offbeat plucks at ×2, upper octave at ×3 and power chords at ×4. The full refrain also brings these parts in. |
| Hype | The lead and chord accents get stronger. Above 68%, a high arpeggio answers the hook. |
| Air height | The bottom drops out at the lip. The band gets quieter and narrower with height. Touchdown restores the full mix. |
| `setSlowmo(true)` | A rising tone and filtered swell mark the muffled passage. Passing `false` reopens the filter. |
| Bail | The music ducks and loses its high end during the fall. |
| Last ten seconds | The next bar picks up the closing phrase with extra hats and a building snare roll. The last air can continue past zero. |
| Finish | Three hits resolve to D major, then the sequencer stops. |

## Effects

`update(state, dt)` drives the paired wheel impacts on board joints, load rumble, carving, wind and metal scrape. Grind speed and balance change the pitch and colour of the rail. Passing `null` on pause silences movement and pauses the run track. The shop continues without a simulation.

`event(ev, state)` handles drop-in, pump, takeoff, apex, trick, landing, bail, recovery, grind start/tick/end, pivot, blocked flip, multiplier, record, countdown and finish. Unknown events and coach text are silent.

- The five pump grades range from a downward thud to a rising two-note reward. An automatic stroke has a short double pop.
- Perfect pumps, perfect pops and absorbed landings have different D minor pentatonic figures. Each trick climbs a step until the next takeoff resets the sequence.
- A pivot whips across the stereo field. A blocked flip gets a soft descending pair. Sketchy landings skid and rebound. Bails end in a comic pitch dive and a second impact.

`ui(kind)` accepts `click`, `start`, `tick`, `stamp` and `medal`. The shell also uses `tick` for the final five seconds.

## Output and lifecycle

`setVolumes({ music, fx })` accepts independent values from 0 to 1. Volume changes and `setMuted(bool)` ramp smoothly. The shell mutes test mode. A hidden tab suspends the context and stops scheduling. A soft saturation curve leaves headroom on the master output.

The budget is 40 scheduled or playing music sources and 24 one-shot effect sources, plus four continuous textures. Each short-lived source disconnects when it ends. Restarting a run fades the previous track and resets its position, layers and countdown. An unavailable audio device or failed sound must never interrupt play.
