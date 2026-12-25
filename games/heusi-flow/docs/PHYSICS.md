# Physics and scoring

`src/sim.js` runs at 120 Hz in metres, seconds and radians. `create({ mode })` starts the rider on the left wall. `step(S, input)` owns the simulation and replaces the event list every tick. Identical inputs produce identical runs. The test pilot uses the same controls.

## Riding

The 6 m flat connects two quarter circles of radius 4 m. Each ends in 0.5 m of vertical ramp, with the coping at height 4.5 m and x = ±7 m. The surface coordinate is signed arc length s, with limits ±L. Tangent speed u changes with the tangent component of gravity (9.81 m/s²), rolling drag of 0.022 times u and air drag of 0.0014 times u². z runs along the coping. Below 2 m small steps add 6 m/s² along the path if the projected exit speed falls below 4.6 m/s, so a rider without any input still clears the coping by about a metre.

## Carving

z grows towards the viewer. The rideable strip reaches from −4.1 to 3.5 m. Down and up steer to ±2.7 m/s with 10 m/s² of grip. Without a key the rider drifts at 0.75 m/s in the last direction. 0.7 m before an end the drift turns and steering further out has no effect. Carving does not touch the speed along the profile, so it never costs height.

An air keeps up to 1.3 m/s of the carve and never lands past an end. A grind follows the carve; see below.

## Pumping

The rider is a pendulum of variable length. The centre of mass sits 0.95 m above the wheels standing and 0.45 m crouched. The pump key bends the legs in 0.18 s, releasing it stretches them in 0.2 s. In a curve of radius R, a leg movement dh changes the speed by

`du = u · dh / (R − h) · push`

Elsewhere the legs change nothing. The rules around that formula:

- `push` is the share of the load the legs can still work against. The load is `u² / (R − h) + g · cos(slope)`. Up to 24 m/s² the legs have full effect, at 74 m/s² none. At speed the best release therefore moves up the curve and the zone around it gets shorter: about 0.35 s at 5 m/s exit speed and 0.11 s at 9 m/s.
- Each curve pays for one full stroke. Bending the legs inside a curve costs 35 % of the physical loss.
- Rising and descending curves both pay. One pump per crossing is the basic rhythm, two are the expert one.
- Easy mode needs no setting. With the key held through the rising curve, the rider stands up alone after the good moment has passed, at 90 % of what is left there. Releasing during that stroke takes the legs back.

`planPump(s, u)` rides ahead with the same tick function and tries every release. The result in `p.cue` holds the best release, the strip that earns at least 93 % of it (never shorter than 0.055 s to each side) and the point where the automatic stroke starts. The overlay and the test pilot read the same cue. The `pump` event grades a stroke against the best one: 93 % or a full crouch released on the strip is `perfekt`, 60 % `gut`, less `schwach`, and an automatic stroke `auto`. The grade has no effect of its own; the speed is the reward.

| Riding style | Settles near |
| --- | --- |
| No input | 4.6 m/s, 1.1 m of air |
| Space held | 6 m/s, 1.8 m |
| One timed pump per crossing | 7 to 8 m/s, 2.5 to 3.3 m |
| Two timed pumps per crossing | 10 m/s, 5.1 m |

## Above the coping

The launch speed is the speed at the lip, limited to 4.6–10 m/s. Every flight has fixed s = side × L, x = side × 7 and zero speed across the ramp. Only z keeps moving. At time t after launch with speed v, height is 4.5 + vt − 9.81t²/2. The rider touches the same coping at 2v/9.81 and rolls back down with 93 % of the launch speed. The only route to the other wall runs through the flat.

Press the spin key in the last 0.24 s on the ramp and hold through the coping for a handplant. Release after 0.8 s for 900 points or earlier for 300. The minimum hold is 0.3 s. Holding beyond 1.35 s causes a fall. The return takes 0.26 s and re-enters the same wall at 2 m/s.

## On the coping

The grind key works from below at the end of the ramp and from above at the end of an air. It counts when held at contact or pressed in the 0.28 s before.

- **Held at contact: a grind.** The rider travels along the coping in the direction of the carve at 2.4 + 0.22v + 0.45 · carve speed, 14 % less unless the press came in the last 0.12 s (`perfekt`, 100 points extra). With less than 1.7 m of coping ahead the grind goes the other way, without the carve's share. It ends when friction has eaten the speed down to 0.5 m/s or the coping ends, after 0.6 to 1.6 s and up to about 5 m. The ring shows whichever comes first.
- **Tapped and already released: a stall** of 0.46 s. From below a rock to fakie (180), out of an air a disaster (350).

In a grind the arrows choose the variant and the last one stays. Up or down held for more than 0.3 s before contact belongs to the carve and must be pressed again. A change costs 0.25 m/s and is possible every 0.2 s.

The landing event reports the distance of the finishing grind in metres (`grindM`), zero for other landings. Switching variants keeps the same starting point. A hop ends the measurement and the next grind starts from zero.

| Grind | Key | Points | Friction |
| --- | --- | --- | --- |
| 50-50 | none | 200 | 3.2 m/s² |
| Boardslide | ← | 260 | 4.1 |
| 5-0 | ↑ | 300 | 3.5 |
| Nosegrind | → | 340 | 3.7 |
| Smith | ↓ | 380 | 3.9 |

A variant counts after 0.16 s and adds 260 points per second from then on. Ways off the coping, each followed by a 0.3 s roll-in:

- **Release in green**, when 68 % of the ring is full: 250 points and 94 % of the entry speed for the ride back.
- **Release earlier:** always clean. The shorter the grind, the more speed remains.
- **Hold too long:** 0.16 s after the speed runs out the rider rolls in with 70 %. The 50-50 stays clean but does not raise the multiplier. The others tip and land shaky.
- **Pump key**, without a roll-in: an ollie off the coping at 4.5 m/s with the pot still open, 0.6 m/s less each further time, three at most. It allows a flip out or another grind.

While the grind key is down, arrows start no flips or grabs, and a held grab lets go. A flip that an arrow started less than 0.15 s before the grind key is taken back. A rotation still running at contact lands on the ramp under the usual rules.

## Tricks

| Move | Duration | Points |
| --- | --- | --- |
| Kickflip | 0.4 s | 200 |
| 360 | 0.58 s | 300 |
| Backflip / frontflip | 0.76 s | 400 / 450 |
| McTwist | 1.3 s, longer than an easy air | 900 |
| Indy, Method or Tailgrab | at least 0.16 s | 150 plus 240 per second from the threshold |
| Airwalk / rocket air | at least 0.16 s | 240 / 260 plus 240 per second |

Each rotation needs a fresh press. Body rotations run one at a time. A kickflip or a grab can overlap a rotation. Spin and up pressed within 0.15 s of each other become a McTwist. Grabs wait for the board to finish flipping. The second key of an airwalk or rocket air may follow within 0.16 s. Release all grab controls before changing grips. Repeat base points are divided by the occurrence number in the current flight. A move landed cleanly on the previous wall pays 65% of its base.

## Landings and ranks

A landing with at least one trick pays

`(tricks + 40 · height) · types · height bonus · multiplier · repeat share · board`

- **Types:** each trick type after the first adds 75 %. All grabs share one type, and so does everything done with the grind key.
- **Height bonus:** 35 % for every metre above 1.8 m, the height of an easy air.
- **Multiplier:** a clean landing with at least one trick that the last landing did not have raises it by one, up to ×10. The first repeat of the same tricks still raises it, further ones do not.
- **Repeat share:** the same tricks again pay 100, 85, 70 and then 55 %. This comes on top of the 65 % for each trick known from the last landing.
- **Board:** 150 % for a clean landing within 1.05 m of the crowd's board, or after a grind through that strip. The board then moves to the other wall. `S.spot` holds its place and the order is fixed.

The score is rounded once at touchdown.

| Landing | Points | Multiplier | Series |
| --- | --- | --- | --- |
| Clean | full | as above | continues |
| Shaky: a held grab, at most 0.08 s of rotation left or a tipped grind | half, without the board | halved, also for this landing | ends, 72 % of the re-entry speed |
| Without a trick | none | gone | ends |
| Fall: more rotation left or a handplant held too long | flight lost | gone | ends, 1.25 s slide |

Banked points and earned ranks survive.

| Current rank | Clean landings to advance |
| --- | --- |
| Rookie | One trick |
| Local | Two different types in one flight |
| Amateur | Three consecutive flights with at least two types each |
| Pro | Three consecutive flights with at least three types each |
| Legende | Highest rank |

Each stage starts a new count. For consecutive qualifying flights, include at least one move absent from the last flight. A change of grab counts for this purpose. Repeating the same set neither counts nor costs, and the HUD asks for another trick. A missed requirement clears progress. Pro unlocks the fourth rider.

Timed runs end after 90 simulation seconds, allowing a current flight, grind, handplant or slide to finish. Free skating has no time limit.
