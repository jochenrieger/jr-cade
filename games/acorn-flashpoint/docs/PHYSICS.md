# Flashpoint physics, racing and exposure

`src/sim.js` holds the whole simulation. It has no DOM, audio or drawing code and runs unchanged in Node. It advances in 120 Hz ticks, and race time is the tick count divided by 120. Rendering reads the state and never advances it. The same file holds the pilot, a skater that uses the same five inputs as the player, the ghost recorder, the medal times and the daily run.

This is an arcade model. It implements the plan in [Neon Apex next level](../../acorn-apex/docs/NEXT-LEVEL.md). Every number below is tuned with pilots and checked by `node games/acorn-flashpoint/tests/sim.test.cjs`. The measured ones come from `node games/acorn-flashpoint/tests/measure.cjs`. No person has play-tested the tuning yet.

## Circuits

- A circuit is a closed cubic B-spline through control points with a height, sampled once per metre
- Cape Coral Ring: 638 m, four laps, tightest radius 42 m, six berms, a truss tunnel, a kicker 30 m before the line
- Lighthouse Hook: 1262 m, two laps, two hairpins of 27 m and 31 m, esses, four rollers in a row, the lighthouse outside the first hairpin
- Moonpath Drop: 1319 m, two laps, tightest radius 50 m, three rollers, a crest into a drop of 11 m through seven gates of light
- Cross-section: a flat 10 m wide, then a bank on each side that rises 1.25 m over 2.5 m and reaches 45° at the rail, 7.5 m from the centre line
- The wheels stop 0.35 m inside the rail. Berms are superelevated by up to 0.5 rad
- A racer lives in track coordinates: `s` along the centre line, `x` across it, `y` above the surface

## The apex

- Every berm has one apex: the point where the smoothed curvature peaks. Curvature below 1/130 per metre is no berm
- A dip has its apex in the trough: vertical curvature above 0.0016 per metre
- Where two candidates lie closer than 44 m, the stronger one stays
- An apex pays in full when the radius is 50 m or less, and down to 45 % on wide sweepers. A dip pays 80 %
- The wood shows it: a band 6 m either side of the apex and three chevrons from 28 m before it

## The pump

- Hold the crouch for at least 0.08 s, to at least 45 % depth, and let go. The moment she starts to stand up is graded against the apex ahead
- Perfect: within 6 m or 0.14 s of the apex, whichever is wider at her speed
- Good: within 14 m or 0.32 s
- Miss: earlier than that, but inside the window that opens 30 m or 0.75 s before the apex. Standing up before the window costs nothing
- One grade per apex. A tuck carried through the air is no wind-up, so a landing is never a Miss
- What a berm pays at 100, 150 and 190 km/h, times how tight it is:
  - Left to her own legs: 4.5, 3.0 and 1.0 km/h, paid as she passes the apex
  - Miss: the same, nothing on top
  - Good: 7.5, 5.5 and 2.5 km/h
  - Perfect: 11.5, 8.5 and 4.5 km/h
- The speed arrives at 20 m/s². After a Good she glides for 0.8 s, after a Perfect for 1.2 s: the wind takes 55 % of its usual share
- Hands off for 1.4 s, or Space held through a whole berm, and Juno works her legs herself: she winds up, stands up through the apex and tucks at her ceiling
- Measured: Space held finishes within 0.4 s of hands off on all three circuits

## Tiers

- Cruise: stride ceiling 130 km/h, full wind
- Flow: 146 km/h, 8 % less wind. Reached with two Good or Perfect pumps or clean tricks
- Surge: 160 km/h, 14 % less wind. Reached with two Perfects in a row in Flow
- Flashpoint: 173 km/h, 20 % less wind. Reached with two more Perfects in a row. Every further Perfect adds 0.22 s of boost
- Down: two berms in a row without a Perfect drop one tier from Surge or Flashpoint. Three berms without a Good drop Flow to Cruise
- A hard rail hit, or 0.45 s along the rail, drops one tier from Surge or Flashpoint. A bail drops two
- A clean trick starts the count toward a drop over

## Legs and wind

- Centre of mass 0.80 m above the wheels standing, 0.42 m crouched. A full crouch or extension takes 0.16 s
- Standing she strides with 9 m/s² until 5 m/s below her ceiling, then less, and not at all above it
- Rolling resistance 0.2 m/s², air drag 0.0026 · v² times the tier's share
- A full crouch removes half of the air drag and stops the strides. Below the ceiling standing is faster, above it the tuck keeps what standing loses
- Measured: hands off reaches 100 km/h after 3.5 s, with a launch after 2.3 s

## Carving

- A full carve is 40 m/s² sideways, the same tucked as standing. The edges damp sideways speed at 3.6 per second
- Tail with an arrow: a rudder, half again the carve, at a drag of 0.07 per m/s of speed
- Tail alone: a brake of 7 m/s². The down arrow brakes with 9 m/s²
- The rail takes 0.3 m/s per m/s of impact and 3 m/s² while she rides along it
- Measured on Cape Coral Ring with the Perfect pilot: a ride along the rail costs 0.97 s, a bail 1.34 s

## Air

- A kicker is 10 m long and 0.9 m high. It throws her with 13 % of her speed, at least 4.5 and at most 8.5 m/s. Standing up on it adds up to 45 %
- A crest lets go of her when the ground falls away faster than gravity pulls
- An arrow pressed in the air turns a barrel roll. Tucked she turns 2.5 times as fast. Let go and she levels herself out
- T in the air is a Tail Whip of 0.42 s, two per air at most. A press up to 0.12 s before the lip is buffered
- Landing within 0.16 rad is perfect and pays 25 % more, within 0.44 rad clean, within 1.4 rad shaky, beyond that a bail
- Boost paid: 0.5, 1.0 and 1.6 s for one, two and three rolls, 0.25 s and 0.15 s for the whips
- Shaky: no boost, 5 to 20 % of her speed gone. Bail: 20 % gone, 0.75 s on the wood, two tiers down. Acorns stay

## Boost, acorns, tows

- Boost pushes with 12 m/s² toward 187 km/h. Pads give 0.55 s
- Three acorns charge the Overdrive. Fired, it pushes with 14 m/s² toward 216 km/h for 5 s. An acorn taken in the air counts once she lands
- 2.5 to 30 m behind a rival in the same lane the wind is 45 % weaker. Leaving a tow held for 1 s is a slingshot of 0.3 s boost

## The field

- Five rivals with fixed timing: Pepper times 80 % of her berms Perfect, Frost 50 %, Mako 20 %, Miso 5 %, Bramble none
- Pepper is the Ace. She gets one Overdrive at half distance and fires it on a straight when Juno is within reach, or after 72 % of the race
- Rivals behind a leading Juno skate up to 3 % faster within 150 m and 5 % more per further 150 m. Rivals ahead of a trailing Juno ease off by up to 13 %
- Measured over eight races per circuit:
  - Hands off finishes third to fifth, never last
  - Good timing alone finishes second or third, 2.5 to 4 s behind Pepper
  - Perfect timing without tricks finishes level with Pepper, within 0.3 s on average
  - Perfect timing with tricks, acorns and Overdrive wins by 1.8 to 2.6 s

## Time attack

- Alone on the circuit, same countdown, same laps
- Medal times come from pilots on the circuit as it is: Bronze is hands off plus 0.4 s, Silver all Good plus 0.2 s, Gold between Good and Perfect, Flash all Perfect plus 0.3 s
- Today's values: Ring 1:09.1, 1:02.0, 0:58.3, 0:56.5. Hook 1:10.1, 1:00.8, 0:57.5, 0:56.0. Drop 1:15.0, 1:05.4, 1:01.0, 0:58.7
- The pilot with tricks and acorns beats the Flash time by 2 to 3.6 s
- The ghost stores distance, line, height and crouch ten times a second in three 16-bit numbers. A minute is under 6 KB. Replayed it stays within 0.1 m of the line

## The daily run

- The date is hashed into a circuit, a mirror flag, new places for pads and acorns, and one twist
- Twists: Tailwind (15 % less wind), Acorn Rush (twice the acorns), Hot Pads (pads burn twice as long), Mirror Night
- The medals of the day are set by the same pilots on that layout
- Nothing is sent anywhere: two browsers get the same run because they hash the same date

## The photo

- A camera stands on a deck outside the left rail, 9 m before the line, with its shutter open for the whole session
- Every tick each light leaves one stroke on its film: two wheels, the tail, the helmet lamp
- Every Perfect burns a four-pointed star where it happened
- The share of Perfect berms sets the exposure grade on the print: Underexposed, Balanced from 25 %, Brilliant from 50 %, Flashpoint from 75 %
- The line of the earlier lap stays on the wood: bright where the apex was hit, red where it was missed
