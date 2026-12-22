# Rollerskate verification

Run from the repository root:

```sh
python3 tools/build.py heusi-rollerskate
python3 tools/check.py
python3 tools/test_heusi_rollerskate.py
```

The browser runner requires `agent-browser` with Chromium. It shares `tools/browser_harness.py` with the other skate games, opens an ephemeral localhost server and its own named session, uses `?test=1` to expose `window.__skate`, keeps audio suspended, and closes its browser/server even after a failed assertion. The deterministic suites assert on internal identifiers (`flipTime`, `grabDone`, `fiveO`, `specialDone`, `coping.type`, `knee-cap` meshes) and, in `check-controls.js` and `check-skating.js`, on the Rollerskate display names: `pendingContact.name` (`Invert`, `50–50 Grind`, `50–50 + 5-0`), the challenge texts, the Special label `E : BACKFLIP`, and the `Liu Kang` / `Safety Grab` keys in `p.stale`.

- `check-repertoire.js`: stance and hop behavior on both walls, fakie velocity/height, new coping and air poses, pending score, timer/pause, hand and toe-stop contact, landing HUD and modifier release.
- `check-character.js`: portrait selection, persistence/fallback, both rider rigs, outfit parity, neutral/pump/fakie poses and render purity.
- `check-audio.js`: cassette availability, finite deterministic score events, verse/chorus dynamics and loop continuity.
- `check-controls.js`: key mapping, camera and atmosphere preferences, crew line credit, coping entry/exit and scoring, and shirt attachment. Tape Run cases cover all four cuts, ordering, near misses, bail recovery, timeout, retries, and exclusion from the Hall of Fame.
- `check-skating.js`: momentum, launch, gravity, tricks, scoring, pause, and run completion including the outro (phases, frozen score, ignored input, rider parked on the flat).
- `check-bails.js`: both walls at multiple speeds, lateral slip, pad clearance, recovery and timer/pause behavior.
- `check-hall-of-fame.js`: qualification, cap and sorting, name sanitization, free-ride exclusion, results entry/skip flow, online saves despite blocked localStorage, no local score fallback, list modal and absence of a public reset. The suite mocks fetch in its own test profile. See [HALL_OF_FAME.md](HALL_OF_FAME.md).

A passing deterministic suite does not verify appearance. For animation/UI changes also inspect normal play, the session outro (finale air, powerslide, score card), both walls, all cameras, 1728 × 995 desktop and 390 × 844 phone layouts. Check that knees remain on the surface, both skates stay on the feet, and controls/help remain readable. Keep test sound off and close only your own test sessions. Store captures under ignored `artifacts/`.

Visual checks specific to this game:

- Backflip: one full backward flip about the rider's lateral axis, face rising first, in the same sense on both walls in camera 1 (Seite).
- Liu Kang: the kicking leg opens along the travel axis and is fully visible in cameras 1 (Seite) and 3 (Verfolger); the second kick in one air uses the other leg.
- 50–50 Grind: the coping sits between the front and rear wheel pair of both skates, feet staggered along the coping.
- 5-0 Grind: back foot lifted, front skate pitched toe-up so only its rear axle rides the coping, forward lean.
- Menu bubble "Ei gude! / Rollschuhe an. / Die Rampe ruft!": all three lines fit at 1728 × 995 and 390 × 844; the text sits optically centered in the bubble body, excluding its tail (raised by 0.4 em).
- Mobile splash: also check 393 × 660 and 390 × 600 to represent the space left by browser chrome. Check the 67% artwork crop, the bubble clearing the thumb, and the sign appearing above the character portraits and three mode buttons. Verify both character choices, each mode, and the full accessible 90-second label. The start button should be reachable above the music bar. Check the Drehplan in Tape Run, Hall of Fame and the help/settings/spot row, including scrolling on shorter screens. Verify the spot icon and the SVG icons for all three atmospheres.
- Touch selection: long-press HUD text and hold/slide between touch controls. No text selection or iOS callout should appear; simultaneous pump/trick holds and cancellation still work, and the nickname input remains editable/selectable.
- Photo export at 393 px width: caption "HEUSENSTAMM ROLLT" fits the export bar; the file is `heusenstamm-rollt.png`.
- Knee slide and recover: the skates stay on the feet, the front skate tips onto its toe stop while the rider pushes up.

After the suites the same runner launches
fresh browser sessions with speaker audio muted and tests both allowed
autoplay and gesture-blocked fallback. Verify the shop and run selections against the current mapping in [AUDIO](AUDIO.md).
The checks also cover selector/footer synchronization, manual track choices
across pause/resume, returning to shop, mute persistence and hidden-tab
suspend/resume. Each session is closed even after failures.

## Repertoire extension checks

- Headless simulation owns facing/fakie. Check odd/even spins, normal landings, no-air wall rollbacks and stall reversal without calling render; rendering must not change results.
- Hop on both walls/stances and flat: fresh input only, 0.35 s duration, 0.15 m clearance, start/end height bounds, tangent/lane momentum, no point/combo/Special gain, no overlap with air/contact/bail, pause and timer completion.
- Matched forward/fakie launches: one 0.85 velocity factor and unchanged gravity. Midair turns never alter velocity or reapply the penalty.
- Hand Tap: released request survives, valid/invalid speeds, automatic return, early-Invert conversion and delayed banking.
- Invert: preserve catch/hold/fatigue/release tests; later unstable release bails. Death Drop: stable entry only, rise, fresh turn input, completed 180, release window, timeout, contact continuity and forward exit.
- Toe-Stop Stall: speed limits, release boundaries, timeout, backward return and no false Invert-task completion.
- Air poses: registration after 0.22 s, each variant once per flight, consumed A/S modifiers, clean 0.15 s recovery and held/unfinished-pose bails.
- Score contact variants only after safe descent; cancel on bail. Verify variant Special gains, repeat penalties, variety and all original eight tasks/four bonus tasks. Tap/stall must not count as Invert or its Line prerequisite.
- Verify contextual touch labels and accessible labels, multi-touch combinations, release/cancel, character persistence and identical physics for both characters.
- Visually inspect relaxed/pumping/landing arms, both handplant contacts during turning, toe stops at coping, hops following ramp, all air poses, both character rigs and knee recovery in side/follow views. Check 1728 × 995 and 390 × 844.

Treat deterministic test results and visual inspection as separate evidence. Soundtrack checks and current cassette mapping are in [AUDIO](AUDIO.md); keep autoplay assertions synchronized with the selected shop/run tracks.


## Tape Run and Clip acceptance

Check all four cuts in order, rejected near misses, a bail followed by recovery, a timed-out cut and retry from its checkpoint. Check fresh pump and landing inputs on both walls, linked momentum, held input and repeated lip releases. Run the browser suite above.

In a capture-capable browser, start a take, record a moving camera with Clip, stop or pause, then download and decode the result. Check the capture has video and game audio when audio is running. Verify that results and pause offer the last recording across retries. Inspect the Follow camera, timing meter and current cut at desktop and phone sizes.

The character suite rolls both riders across the flat with Follow at 50 and 144 display frames per second. It checks frame-to-frame travel speed, on-screen head direction and the first paused frame.
