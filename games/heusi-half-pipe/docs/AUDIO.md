# Soundtrack

The game synthesizes its music in `src/game.js` using Web Audio. No recordings,
remote streams or samples are loaded. The existing limiter, music/effects
volume controls and pause/preview lifecycle apply to every cassette.

## Kopfstein & Krawall

Third track and default skateshop soundtrack, 118 BPM: an original chip-grunge composition inspired by
1990s quiet/loud dynamics, syncopated power chords and a heavy backbeat. It is
not a transcription of the reference song; the riff, progression and melody
are original. Uses pulse-like square waves, triangle bass and filtered noise.

The repeating 32 bars are 4 intro, 8 verse, 8 chorus, 4 breakdown, 8 chorus.
The roots are D, F, C, G, D, A, G, C; the lead uses a separate D-minor
pentatonic phrase. `scoreGrungeStep` is a pure event composer shared by runtime
scheduling and offline rendering/tests. Sections change density and dynamics,
not tempo. At 118 BPM the full loop is about 65 seconds.

Keep `tracks`, the settings selector, footer labels and tests synchronized.
The skateshop selects this track and attempts audible autoplay on load. If
browser policy leaves AudioContext suspended, the first pointer or keyboard
gesture retries resume. The sound button also resumes blocked playback instead
of accidentally muting it. Audible autoplay cannot be guaranteed on browsers
that require interaction (notably fresh mobile visits). Each new session selects **Beton & Limette** (176 BPM) and starts its sequence
from the beginning when switching tracks. Returning to the shop selects
**Kopfstein & Krawall** and resumes preview unless the user muted it.
The settings selector and footer always reflect the active track. Manual
track choices remain available; pause/resume preserves the current choice
and phrase. A new run or return to the shop restores that context’s default. Hiding the tab suspends the audio context and prevents
further scheduling; gameplay remains paused when returning. Testing must not
leave audible browser sessions behind.
