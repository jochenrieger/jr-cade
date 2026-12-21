# BMX verification

Build and run the browser suite from the repository root:

```sh
python3 tools/test_heusi_bmx.py
python3 tools/check.py
```

Node.js, `agent-browser` and its Chromium installation must be available. The runner builds the game, runs the component physics suite against the actual vendored Rapier bundle (it reports every failing check, not only the first), starts one ephemeral local server and a uniquely named muted browser, and closes both in `finally`, including after a failure. No npm installation is required. It does not use your everyday browser profile or touch the other games' storage.

`tests/check-geometry.js` checks supplied dimensions, collision profiles and normals. `tests/check-interface.js` checks the root game clock, rendering ownership, menu/input transitions, the workshop mode switch and its saved choice, the collapsible key strip, the lime last-ten-seconds clock, touch cancellation and local records. Interface score fixtures inject explicit landing events to exercise score handling; they are not evidence that a rider performed a trick. `tests/check-session.js` runs the full sixty-second clock, pause, bounded catch-up and free-ride timing, and allows an actual airborne barspin fixture to catch and land after time expires.

`tests/check-physics-node.cjs` requires assisted pump alone to sustain a full 60 seconds on each of three lines (`z=0`, `-5.5`, `5`), with no bails, at least 20 landed coping airs per line, the first within six seconds, landings inside both coping edges and completed 180 returns on at least 90 per cent of airs. The centre line must also produce an air above 0.5 m. Additional checks cover release/brake cancellation before an automatic jump starts, a stable readiness scale when the pending request clears, and direct mode pumping without an automatic pop. Tapped hop directions are checked both ways from rest, forward travel and fakie, with a landed half turn and preserved travel direction.

The session suite exercises the novice route through both keyboard Space and touch Pumpen events: hold for twelve seconds without jump input, then require at least four landed airs, height above 0.5 m, a positive air score and no bails. Keyboard F with either arrow is also checked from a fakie fixture, releasing both keys after one tick and verifying the half-cab returns to forward-facing riding without reversing travel. Interface checks verify the pending „Absprung bereit“ label, accessible value text and unchanged bar level.

The earlier explicit-jump trick route remains a regression check, rather than the introductory instructions: pump on the flat until ready, then press F with S or D. Barspin covers both keeping Space held and releasing it to coast; tailwhip uses the coasting fixture. These require a real takeoff, named physical articulation and catch, then a scored landing whose score includes the trick (an air bonus may add to it). The trace continues for more than six seconds after the request, but these advanced-trick checks do not require a bail-free following transition. A separate release-only trace must keep rolling without creating a new jump request.

The runner also opens the generated HTML as a fresh local file with browser networking disabled, verifies that embedded scripts initialize, and checks for unexpected external requests and browser errors. It does not confuse a warm HTTP cache with an offline release.

`tests/check-audio.js` decodes both embedded MP3s and checks their approved track metadata, stereo signal, musical duration, headroom and loop boundaries. Muted browser checks cover the shop button, automatic switching, pause/resume, B-key repeat, mute, hidden tabs, pending decodes and disposal. Playback uses looping audio buffers without a scheduling timer. Musical taste and device speaker balance still require listening.

`?test=1` exposes `window.__bmx` only for local verification. `manual(true)` disables animation-driven stepping; `setInput()` and `step()` replay inputs at 120 Hz. `advance()` exercises the frame accumulator. Direct access to physics and geometry permits reproducible contact fixtures. Normal play has no global test harness.

Grounded steering checks cover both rider headings and turn directions, compare stronger Left/Right against fine Up/Down, and steer from the centre to each end region before releasing into the air loop. Each end-to-end trace runs 30 seconds, requires the target within 16 seconds, and rejects bails or departures from the ramp.

## Visual and interaction review

Check the splash, free ride, help, pause and results at 1728 × 995 and 390 × 844 CSS pixels. Compare the five `view.setReferenceCamera(0..4)` views with the site photographs the ramp was modeled from (authoring references, not part of this repository) and with [GEOMETRY.md](GEOMETRY.md). Check the two-line `MARK‘S` / `BRETT` sign and the separate white sign. Save temporary screenshots only in ignored `artifacts/`.

Use native keyboard activation and Escape as well as scripted events. Verify the focused game canvas receives Space after starting and holding it produces ordinary airs with Timinghilfe. Check that grounded Left/Right makes a clear carve across the ramp width and Up/Down remains a fine line adjustment, including after changing heading. Verify a deliberate hop and both 180 directions, including recovery from fakie, then check direct-mode manual lip timing. Release pump or brake while „Absprung bereit“ is shown and verify an automatic pending jump clears before its stroke starts; an F-confirmed jump should remain deliberate. Dialogs trap focus and return to the correct screen; losing focus clears held input and pauses. On touch, press more than one control, cancel a pointer, and open a modal while holding a control. A canceled pump must not create a new hop request.

## Recorded desktop sample

On 6 September 2026, the initial two-substep build (before the first-play scene revisions) ran in Chromium with ANGLE Metal on an Apple M4 Pro at 1728 × 995 CSS pixels and DPR 2. After 60 warm-up frames, 240 sampled frames had a 33.3 ms median, 33.4 ms 95th percentile and 33.5 ms maximum. Other test browsers were closed. A separate 1,200-tick sample averaged 0.258 ms per 120 Hz physics tick, including both solver substeps.

A diagnostic with rendering disabled still measured a 33.3 ms median frame interval. This suggests the sample was limited by browser scheduling; it does not verify 60 fps for the final build. These are short development-machine samples, not phone performance or long thermal-stability tests.

## Acceptance requiring people and devices

Three inexperienced players should each start and land ordinary airs by holding pump, then learn a deliberate 180 hop within a few minutes. An experienced BMX rider should review pumping, transition contact, fakie, return airs, trick catches and landing feel. These are outstanding acceptance exercises, not automated test claims.

Check sustained frame time on the development MacBook and representative phones. Desktop viewport emulation checks layout, not actual phone performance, multitouch ergonomics or Safari/WebGL behavior. Confirm uncertain profile measurements separately before calling the reconstruction survey-accurate.

`tests/check-autoplay.cjs` checks the production page with permissive and gesture-required Chromium audio policies: fresh enabled startup, click fallback, saved sound-on and saved mute. It launches only muted test browsers and closes them in `finally`. Run with `PLAYWRIGHT_MODULE` pointing to an installed Playwright package: `node games/heusi-bmx/tests/check-autoplay.cjs`. Set `BMX_URL` to check a deployed page instead of the local build.
