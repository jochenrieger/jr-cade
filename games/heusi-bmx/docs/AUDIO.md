# BMX soundtrack

Two original instrumental chiptunes accompany Mark's workshop and mini-ramp. The approved arrangements use thick bass, sustained stereo chords, rounded leads and full drums with C64-inspired timbres. They are independent of the skateboard soundtrack and replace the previous BMX pair.

| Song | Where | Tempo | Loop | Character |
| --- | --- | --- | --- | --- |
| Goldene Speichen | Workshop and results | 116 BPM | 32 bars, 66.21 s | Relaxed workshop groove, warm chords and a melodic chorus. |
| Beton & Rückenwind | Free ride and timed session | 144 BPM | 32 bars, 53.33 s | Driving bass and drums with a broad, energetic lead melody. |

The workshop tempo sits near the skateboard game's relaxed 118 BPM tune. The riding tempo sits between that tune and its 176/184 BPM fast tracks. Each arrangement has a four-bar intro, eight-bar verse, eight-bar chorus, four-bar bridge and eight-bar final chorus.

## Sources and rendering

`assets/audio/score.js` preserves the editable note scores. `assets/audio/render.py` is the manual offline renderer for the approved sound, using Node.js, NumPy and ffmpeg. It renders the complete stereo arrangements and exports the checked-in MP3 assets. Releases and echo tails wrap into the next loop; mastering runs across repeated loops before extracting the middle pass. These authoring dependencies are unnecessary for ordinary game builds or playback.

`src/soundtrack.js` exposes `BMX.Soundtrack.tracks` with each song's name, tempo, bar count, exact musical loop duration and embedded MP3 data URL. The normal game builder embeds the local assets in the self-contained HTML, without downloading or rendering music. The browser decodes those complete mixes, preserving the approved instruments, stereo image and balance. It does not synthesize a different arrangement from the score at runtime.

## Playback contract

- Sound is enabled by default; the saved sound preference controls both songs and mechanical effects. Workshop autoplay is attempted immediately. If the browser blocks it, any subsequent click, tap or keypress retries context activation. An explicit saved mute is respected and constructs no context. Deterministic test mode remains muted by default.
- Tracks decode lazily and their decoded buffers are cached. Each active song uses one looping `AudioBufferSourceNode` with the exact musical loop end, excluding codec padding. Late decode completion cannot start music for an obsolete screen or while paused, muted, hidden or disposed.
- Workshop/results select the shop song; free ride/session select the riding song. A changed song begins at its introduction with a brief fade. Re-entering the same song after mute or pause continues from the retained playback position.
- Pause and riding help fade out music and effects. Workshop help retains workshop music. Hidden tabs stop music and suspend the context. Gameplay still requires an explicit resume after a hidden-tab pause.
- Playback uses the audio clock and does not depend on animation frames, the fixed simulation or a note scheduling timer. Stopping fades the retired source and stops it within 50 ms; ended sources disconnect themselves. Disposal stops playback and the rolling sound, and closes the context.
- Music and mechanical effects use separate gain buses feeding a shared master and compressor. Effects retain tire texture, freewheel clicks, landings, bails and trick feedback.
- Audio consumes state and snapshots. It never advances position, time, tricks or score.

Run `python3 tools/test_heusi_bmx.py` to check the actual embedded MP3s for stereo format, musical duration, finite samples, audibility, headroom and loop seams. Muted browser checks cover lazy startup, cached decoding, screen routing, late decode completion during pause, playback position, mute, hidden-tab suspension, source cleanup and disposal. Human listening remains the final judgment for melody, groove and speaker balance.
