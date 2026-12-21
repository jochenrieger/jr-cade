# Soundtrack

Heusi Rollerskate synthesizes two original 80s synthpop instrumentals and one
optional legacy chip-grunge cassette in `src/game.js`. No recordings, remote
streams or samples are loaded. This soundtrack is independent of Georgeo's.
The limiter, music/effects controls and pause/preview lifecycle apply to all
three cassettes. Roll noise remains a 450 Hz band-pass.

## Original synthpop cassettes

| Context | Cassette | Tempo | Length |
| --- | --- | --- | --- |
| Shop, index 2 | Feierabend auf Rollen | 112 BPM | 64 bars, about 137 seconds |
| New run, index 0 | Neon über Beton | 128 BPM | 64 bars, 120 seconds |

Both compositions have eight sections of eight bars: intro, verse, lift,
chorus, second verse, chorus, breakdown, final chorus. The last section loops
into the intro. Sections change orchestration and dynamics, not tempo.

**Feierabend auf Rollen** uses C-major/A-minor harmony, sustained seventh
chords, syncopated bass, a bell melody, light snares, and spacious eighth-note
percussion. **Neon über Beton** has its own
D-minor melody and progression, driving octave bass, a brighter lead in the
chorus, arpeggios and a four-on-the-floor kick. The 90-second run travels
through several sections before it finishes; the music is not a short riff
repeated for the whole session.

The shared synth engine provides filtered warm pads, rounded bass, harmonic
bell tones, a brighter two-oscillator lead, stereo chorus for pads, short
delay for lead/bell/arpeggio notes, and a synthesized snare with a short gated
stereo reverb tail. Seeded noise supplies the drums and reverb impulse.
Everything is generated locally with Web Audio primitives.

`scoreSynthpopStep(song, step, time, sixteenthDuration, emitEvent)` is the pure,
deterministic composer. Events contain `voice`, MIDI `note`, `t`, `duration`,
`velocity` and `pan`. `createSynthEngine(context, musicGain)` and
`renderSynthEvent(event, engine)` work with live or offline contexts. The test
harness exports all three so offline previews use exactly the live score and
instruments. To render a full cassette, create an `OfflineAudioContext`,
connect a music gain to its destination, create the synth engine, then compose
1024 steps at `step * 60 / bpm / 4`, passing each event to `renderSynthEvent`.
Allow an extra second for the effects tail. Normal runtime scheduling retains
its short look-ahead and does not create a full song of nodes in advance.

## Optional legacy cassette

**Kopfstein & Krawall**, index 1, remains available at 118 BPM. Its original
32-bar chip-grunge arrangement is unchanged: 4 intro, 8 verse, 8 chorus,
4 breakdown, 8 chorus. It uses pulse-like chords, triangle bass and filtered
noise. `scoreGrungeStep` remains its pure event composer.

## Playback lifecycle and verification

Keep `tracks`, the settings selector, footer labels and tests synchronized.
The shop selects cassette 2 and attempts audible autoplay on load. If browser
policy leaves AudioContext suspended, the first pointer or keyboard gesture
retries resume. The sound button resumes blocked playback instead of muting
it. Browser policy may require a gesture, especially on fresh mobile visits.

Each new session selects cassette 0, resetting its sequence when switching
tracks. Returning to the shop selects cassette 2 and resumes preview unless
the user muted it. A new run or return to the shop restores that context's
default. Manual choices persist across pause/resume; mute and volume are not
reset by scene changes. Hiding the tab suspends the audio context and prevents
scheduling. Gameplay remains paused on return. Effects route through the
music gain, so muting or leaving playback also silences chorus/reverb/delay.

`check-audio.js` checks cassette labels, tempo, full arrangements, instruments,
section dynamics, deterministic events and 64-bar loop continuity. It also
renders eight chorus bars of each new song through OfflineAudioContext and
checks finite, non-silent stereo PCM without clipping. Offline rendering is
silent. `python3 tools/test_heusi_rollerskate.py` also covers allowed and
gesture-blocked startup, context routing, mute persistence, pause/resume and
hidden-tab behavior. Keep all browser test sessions speaker-muted and close
them after checks.

A timed pump plays a short rising triangle tone. Soft landings add a sine tone to the wheel contact. A linked pump answers it with a higher note. These sounds follow the effects fader.

Opt-in video recording taps the output limiter through a temporary MediaStream destination. Volume and mute apply to the recording. Finishing the clip disconnects this recording branch.
