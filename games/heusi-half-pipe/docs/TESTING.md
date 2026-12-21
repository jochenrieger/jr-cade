# Georgeo verification

Run from the repository root:

```sh
python3 tools/build.py heusi-half-pipe
python3 tools/check.py
python3 tools/test_heusi_half_pipe.py
```

The browser runner requires `agent-browser` with Chromium. It opens an ephemeral localhost server and its own named session, uses `?test=1` to expose `window.__skate`, keeps audio suspended, and closes its browser/server even after a failed assertion.

- `check-audio.js`: cassette availability, finite deterministic score events, verse/chorus dynamics and loop continuity.
- `check-controls.js`: key mapping, cameras (K cycles, C does not), persisted camera/atmosphere preferences, crew line credit while grinding, handplant hold scaling and exit momentum, coping Aufgaben, the Line task, bonus task cycling, the variety bonus, coping entry/timing, contact transitions, longer supported handplants on both walls, fast grind entry/distance/energy bounds, over-speed rejection, and shirt attachment.
- `check-skating.js`: momentum, launch, gravity, tricks, scoring, pause, and run completion including the outro (phases, frozen score, ignored input, rider parked on the flat).
- `check-bails.js`: both walls at multiple speeds, lateral slip, pad clearance, recovery and timer/pause behavior.
- `check-hall-of-fame.js`: qualification, cap and sorting, name sanitization, free-ride exclusion, results entry/skip flow, storage failure, list modal and reset, plus the online mode with a mocked fetch. It clears the local list and nickname in its test profile before and after. See [HALL_OF_FAME.md](HALL_OF_FAME.md).

A passing deterministic suite does not verify appearance. For animation/UI changes also inspect normal play, the session outro (finale air, powerslide, score card), both walls, all cameras, 1728 × 995 desktop and 390 × 844 phone layouts. Check that knees remain on the surface, the board stays visible, and controls/help remain readable. Keep test sound off and close only your own test sessions. Store captures under ignored `artifacts/`.

After the suites the same runner launches
fresh browser sessions with speaker audio muted and tests both allowed
autoplay and gesture-blocked fallback. The shop starts with cassette 2
(Kopfstein & Krawall); new runs select cassette 0 (Beton & Limette).
The checks also cover selector/footer synchronization, manual track choices
across pause/resume, returning to shop, mute persistence and hidden-tab
suspend/resume. Each session is closed even after failures.
