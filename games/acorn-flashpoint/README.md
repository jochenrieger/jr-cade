# Acorn Overdrive · Flashpoint

A night grand prix at Cape Coral at up to 200 km/h. Juno races on roller skates around banked boardwalk circuits over the sea. She has no engine. Every berm has an apex painted on the wood: hold the crouch into the berm, let go as her skates reach the band, and the timing is graded. Perfect pumps climb four speed tiers. A second camera stands beside the finish line with its shutter open, and at the end the run is developed into a long-exposure photo with a star for every Perfect.

Flashpoint is the next version of [Neon Apex](../acorn-apex/README.md), built from its [next-level plan](../acorn-apex/docs/NEXT-LEVEL.md). Neon Apex stays as it is.

Build with `python3 tools/build.py acorn-flashpoint`. Open `dist/games/acorn-flashpoint/index.html` (or run `python3 tools/serve.py`) to play offline. The page is drawn on a 2D canvas with a hand-written perspective projection and has no rendering dependency. Fonts and sound synthesis are embedded.

## Modes

- **Race**: last on a grid of six, about a minute. Pepper is the Ace: her gap is on the HUD, and she carries one Overdrive
- **Time Attack**: alone against the clock for Bronze, Silver, Gold and Flash, with the ghost of your best run and a live split
- **Daily**: one circuit a day, sometimes mirrored, with reshuffled pads and acorns and one twist. A streak counts the days in a row
- **Bulb**: the circuit to yourself until you close the shutter from the pause menu

## Controls

- Space: crouch, then stand up. Let go on the bright band
- Arrows or A D: carve. In the air a fresh press turns a barrel roll
- T or Shift: tail. With an arrow a rudder, alone a brake, in the air a Tail Whip
- Up or W: Overdrive after three acorns
- Down or S: brake
- R: restart at once. Enter: again. P or Esc: pause. M: sound
- Touch: two carve buttons, TAIL, PUMP, and an OD button that appears when the Overdrive is charged

## What keeps you playing

- Tiers: Cruise, Flow, Surge, Flashpoint. Two Perfects in a row lift you one, two berms without a Perfect drop you one
- Lazy play works: ignoring or holding Space gets you round in Cruise and into the middle of the field
- Stamps: a circuit gives up to seven (four medals, a podium, a win, the Ace beaten). They open helmets, tail ribbons, skates and trail colours in the locker
- The result screen names the next goal: the gap to the next medal, to the skater ahead, or to your ghost

## Storage

**Save Photo** downloads the print as a 2560 × 1620 PNG. The menu keeps the last four photos as a contact sheet. Progress, the ghosts, the gear, the daily streak, the sound preference, the photo counter and the contact sheet use `acorn-flashpoint-*` storage keys in this browser only. The game makes no network requests.

## Checks

- [Physics contract](docs/PHYSICS.md)
- `node games/acorn-flashpoint/tests/sim.test.cjs`: 36 simulation checks
- `node games/acorn-flashpoint/tests/measure.cjs`: the measured numbers the contract quotes
- `python3 tools/test_acorn_flashpoint.py`: the simulation checks, then a piloted race, two time attacks, the daily run, a Bulb session and the locker in a muted test browser

Not checked by a person yet: the sound mix has not been listened to, and the tuning comes from pilots, not from play-testing.

The lobby cover is `assets/share/cover.jpg`, a frame of the chase camera from a pilot's race on Moonpath Drop with seed 2. The link preview is `assets/share/acorn-flashpoint-og-v1.jpg`, a 1200 × 630 card, and `python3 tools/render_share_card.py acorn-flashpoint` sets the title over the cover.
