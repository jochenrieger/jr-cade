# Heusi Rollerskate 2 audio

`RS2.Audio.create()` returns the game's Web Audio engine. The first gesture calls `unlock()`, which creates the audio context and synthesises the waveforms, surface textures and short stereo reverb. Subsequent gestures can resume the same context. No sound files, downloads or external libraries are used. The engine only reads simulation state and events.

## Music

- `music('menu')` plays an eight-bar shop groove at 94 BPM. Swung sixteenths, electric keys and a rounded bass leave room for a slower version of the run melody.
- `music('run')` starts a fresh 44-bar D minor track at 140.8 BPM. The first eight bars introduce the syncopated hook. A breakbeat verse leads into a four-on-the-floor reprise. A half-time break and a rising fill set up the final two six-bar phrases. The form loops after 75 seconds. The 90-second run continues into the hook until the clock cues the closing phrase.
- `music('off')` fades the track and stops the sequencer. Effects have their own volume.

The sequencer uses the audio clock. It schedules 125 ms ahead and skips missed notes after a stalled frame. The song keeps its tempo through slow motion and hit-stop. During play the music bus stays at unity, with fixed 26 Hz high-pass and 15 kHz low-pass filters. Air, landing, coping and bail effects play independently. Each run kick briefly trims only the bass and power chords by up to 2.2 dB.

Speed, multiplier and hype are sampled on the downbeat. New notes in the adaptive parts fade between the previous and current strengths over two beats. The drums, bass and hook follow the arrangement throughout.

| Input | Response |
| --- | --- |
| Speed | Faster rolling adds hi-hat subdivisions. |
| Multiplier | Offbeat plucks at ×2, upper octave at ×3 and power chords at ×4. The full refrain also brings these parts in. |
| Hype | The lead and chord accents get stronger. Above 68%, a high arpeggio answers the hook. |
| Last ten seconds | The next bar picks up the six-bar closing phrase with extra hats, a building snare roll and claps. The crowd rises. The beat nearest each of the last five seconds gets a stronger clap. |

## Last trick and results

- At zero, `lastTrick` sounds a D and A buzzer. Kick, bass and claps pulse under the wheels and wind until the trick resolves.
- At `finish` the score locks. The landing or bail plays first. The opening bar of the hook returns over the roll-out as the crowd swells. Entering `outro.stage === 'stop'` adds a toe-stop chirp and scrape.
- At `pose` the music resolves to D major. No medal gets one soft chord, bronze two hits, silver three and gold three with a brass accent and a roar. Hits are an eighth note apart (213 ms). A personal best adds a sparkle. A final bail gets a falling wah and applause.
- At a natural `outroEnd`, the open fifth rings into the results as the shop groove fades in over a bar. Skipping or restarting cuts the remaining sounds with a short fade and clears the delays. Free Skate resolves directly at `finish`.

## Effects

`update(state, dt)` drives the paired wheel impacts on board joints, load rumble, carving, wind and coping sounds. Passing `null` on pause silences movement and pauses the run track. The shop continues without a simulation.

`event(ev, state)` handles drop-in, pump, takeoff, apex, trick, landing, bail, recovery, coping events, pivot, blocked flip, multiplier, record, countdown and finish. Unknown events and coach text are silent.

- The five pump grades range from a downward thud to a rising two-note reward. An automatic stroke has a short double pop.
- Perfect pumps, perfect pops and absorbed landings have different D minor pentatonic figures. Each trick climbs a step until the next takeoff resets the sequence.
- Air speed shapes the wind. A narrower whoosh follows the combined spin and flip rates and fades as the turn settles. The apex adds a light chime. Straddle, Straight Leg and Zen each have a different cloth swish.
- Safety Grab has a dry tick. Liu Kang answers it higher, Method lower, and Cannonball adds a low pop.
- A pivot whips across the stereo field. A blocked flip gets a soft descending pair. Clean landings stomp. A clean air of at least 0.25 m landing on the ramp at a positive multiple of five in the line adds one low swell. Sketchy landings chirp and rebound. Rotation bails tumble through three impacts and a trailing scrape. Other bails have a comic pitch dive and a second impact.

`ui(kind)` accepts `click`, `start`, `tick`, `stamp` and `medal`. The shell also uses `tick` for the final five seconds. Ticks are spaced at least an eighth note apart. Stamps and medal chimes soften during the resolution.

## Coping

- `lipStart` plays a metal clack for a grind, a rubber chirp for Toe Stop Stall, a wooden knock for Rock to Fakie or a palm slap for a plant. Frontside Stall stops with a dull plate scuff, including when a slide becomes a stall. A quiet contact texture lasts as long as a stall or plant. A perfect lock adds a bright chime.
- Truck pitch follows travel speed. Axle and 5-0 sound thinner and higher than 50-50. Soul mixes in a plate scrape. Frontside, Backside and Backslide crossfade to a duller scrape. Fastslide has a lighter, higher single-plate sound. Each `lipVariant` plays a higher tick within the visit. `grindTick` marks distance. The paired `grindStart` and `grindEnd` events only supply fallback sounds when the simulation has no `lip` field.
- While `lip.inGreen` is true, overlapping notes rise to signal the release window. The shimmer fades when the window closes or the rider starts a Death Drop.
- `lipEnd` marks the release. A hand lifts with a soft brush and trucks leave a short metallic ring. A perfect exit adds a quiet D minor chord, a sketchy exit wobbles and a hop pops. Death Drop ends in a bass-heavy stomp. A failed plant uses the bail sound. On release, wheel contact builds over the first 0.16 s of `lip.exit.t` and fades with `lip.exit.x` as speed and load take over during the roughly 0.8 s descent. Hops skip the swell.

## Output and lifecycle

`setVolumes({ music, fx })` accepts independent values from 0 to 1. Volume changes and `setMuted(bool)` ramp smoothly. The shell mutes test mode. A hidden tab suspends the context and stops scheduling. A soft saturation curve leaves headroom on the master output.

The budget is 40 scheduled or playing music sources and 24 one-shot effect sources, plus four continuous textures. Each short-lived source disconnects when it ends. Restarting a run fades the previous track and resets its position, layers and countdown. An unavailable audio device or failed sound must never interrupt play.
