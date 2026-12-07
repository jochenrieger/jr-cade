# Neon Apex next level: spec

Status: draft of 2026-12-07. Nothing in this file is implemented. It was worked out by Claude and Gemini 4 Neon in a two-round design discussion. Round 1 is merged in. Round 2 was still running when this was written, so its six points are listed as open with the position each side took.

Rules of the current game: [PHYSICS.md](PHYSICS.md). Baseline numbers: `node games/acorn-apex/tests/measure.cjs` ([measure.cjs](../tests/measure.cjs)).

## Goal

- A race that is fast from the second second, where timing the pump is a skill you can see and hear
- A reason to play the next race: a medal, a ghost, a rival
- Juno and her gear readable and polished at racing distance
- Unchanged: one self-contained HTML file, 2D canvas drawn in code, Web Audio synthesis, no network, keyboard and touch, deterministic 120 Hz simulation testable in Node, a session of about one minute, Juno a roller-skating squirrel seen from behind, light trails, the long-exposure finish photo

## Baseline, measured

Pilot bot, seeds 1 to 8 on all three circuits, build of 2026-12-07.

- Pump timing: solo best lap on Cape Coral Ring is 18.05 s well timed, 19.20 s released very early, 18.53 s very late, 22.89 s never pumping. Pumping at all is worth 21 to 27 %, timing it about 6 %
- On Moonpath Drop an early release (35.00 s) beats a late one (37.03 s): its wide berms never reach a high cue
- Speed: the best bot reaches 100 km/h after 17.7 s. It is above 120 km/h for 33 % of the race and above 150 km/h for 13 %. Cruise without pumping is 77 km/h, peaks are 167 to 170 km/h
- Drama: the best bot makes its last place change at 56 % of the race and leads for 47 % of it. A bot that pumps but skips tricks makes its last change at 80 %. A bot that only steers has a rival within 15 m for 33 % of the race and makes 1.2 overtakes
- Mistakes: one bail costs 7.7 s, one ride along the rail 4.4 s. The field finishes within about 5 s
- Events per minute for the best bot: 13 pumps, 7 pads, 9 acorns, 6 tows, 4 slingshots, 2.4 landed tricks, 2 Overdrives. Tail rudder 13 % of the time, brake 5 %, in the air 7 %
- Long-term: three circuits all open, best time and place stored, four photos on a contact sheet. The best bot wins 23 of 24 races
- Size at 1280 x 720: Juno about 130 px tall, a skate about 17 px wide
- Not measured: the sound mix has not been listened to, and no person has played a full session with notes

## What-if runs, measured on a scratch copy

Constants only, best bot, 12 races. Baseline of this smaller sample: 100 km/h after 14.9 s, 13 % above 150 km/h.

- Higher cruise and less drag (stride limit 31 m/s, stride 16 m/s², air drag 0.0029): 100 km/h after 5.0 s, 53 % above 120 km/h, 17 % above 150 km/h, bot still wins 11 of 12
- Gemini's speed targets (stride limit 36 m/s, stride 20 m/s², air drag 0.0026, boost cap 52 m/s, Overdrive cap 58 m/s, carve 34 m/s², no carve penalty in a tuck): 100 km/h after 4.6 s, 84 % above 120 km/h, 42 % above 150 km/h, top 207 km/h
- Side effects of those targets: races shrink to 46 to 53 s. Rail scrapes rise from 0.1 to 1.6 per race. The bot brakes 16 % of the time on Cape Coral Ring and 10 % on Lighthouse Hook (tightest radii 25 m and 17 m). Moonpath Drop (40 m) stays clean with 3 % braking
- Softer bail and rail constants alone cut a bail from 7.7 s to 4.9 s. At the higher speed level a bail costs 3.1 s and a rail ride 2.3 s

## Diagnosis

Inference from the numbers and from the screenshots.

- The headline skill is close to yes or no. The gain is spread over the whole berm, overloaded legs pay less exactly at a fast apex, and the gain stops scaling at 94 km/h
- The first quarter of a race is slow, and the camera (7.6 m back, 2.7 m up) flattens what speed there is. The field of view only widens above 108 km/h. Beside the track there are pylons every 24 m and lamp posts every 36 m
- A good player races alone for the second half. Acorns and Overdrive are Juno's alone, so nobody can answer
- One mistake decides a race, which punishes trying tricks
- Nothing outlasts a session except a best time
- Character: knees bend outward in the drawing plane, which gives a bow-legged stance that flattens to a block in a tuck. Limbs are even strokes. The dark helmet rim with the cream cheek dots reads from behind like a face with sunglasses. Bright rivals wash out to a blob
- Gear: the wheel glow is drawn over the skates at 95 % and hides boots and wheels. Nothing can be chosen, and acorn colours never touch the gear
- Controls: five inputs on keys and six touch buttons, one of them a brake used 1 to 5 % of the time. A tuck costs a quarter of the carve, which fights corner entry. The Pump meter sits bottom left and is blank until she is crouched

## Agreed in round 1

- Faster launch, higher speed floor, closer and lower camera
- The pump becomes a graded timing skill with an apex zone painted on the track and visible speed tiers
- One named Ace rival who may fire one Overdrive, instead of stronger rubber-banding
- Softer bails and rail scrapes
- Medals and a ghost of the personal best first. Daily seeded run and gear locker later. A cup is optional and never gates unlocks
- Wheel glow behind the skates, tapered limbs, no helmet rim bar, no cheek dots
- More to see beside the track, one landmark per circuit, a pier under the photographer
- No drift-charge on the tail: too many fingers at once, worst on touch
- No grinding along any rail: it would pay for riding the outside wall. At most a few dedicated grind rails, entered on purpose
- No separate front-view rig for start and finish

## Design

Numbers are proposals unless marked measured.

### 1. Speed and camera

- Cruise without pumping about 105 km/h (today 77)
- 100 km/h within 5 s of green, a perfect launch about 1 s sooner
- At least 40 % of a race above 150 km/h for the best bot, peaks near 200 km/h
- Camera 5.6 m back and 1.95 m up (today 7.6 and 2.7). Phone portrait keeps its extra distance but scaled the same way
- Field of view ramps from 64° at 80 km/h to 86° at top speed
- Carve up from 26 to about 34 m/s², no carve penalty in a tuck
- A short camera lunge of about 0.35 m on a Perfect pump

### 2. Graded pump and speed tiers

- Every berm, dip and kicker gets an apex zone of about 14 m painted on the wood as chevrons, placed from the simulation's own data so the paint and the physics cannot disagree
- Three grades by when she starts to stand up relative to the apex: Perfect, Good, miss
- The reward has a sharp peak at the apex instead of being spread over the berm. The leg limit no longer cuts the reward at a fast apex
- Four speed tiers, each a higher cruise ceiling (Gemini's proposal: 115, 135, 155, 180 km/h). Clean pumps climb, a miss drops one tier, never all
- The Flow of today becomes the tier display
- Feedback per grade, kept sparse: the chevrons flash in her colour, one bell a step up the chord for Good and a fuller hit for Perfect, the camera lunge for Perfect only, a short word in the small call-out style
- Open in round 2: window width, time or metres, pay per grade, and what a hands-off player gets

### 3. Circuits at the new speed

- Measured: the two tight circuits do not hold at the new speed (see what-if runs)
- Options: widen the tightest corners, add a lap, or keep one hairpin per circuit as a deliberate tail-rudder moment
- Target: a race of 55 to 70 s on every circuit, at most 0.3 rail scrapes per race for the best bot
- Open in round 2: lap length, laps and tightest radius per circuit

### 4. Mistakes and the Ace rival

- A bail costs at most 2.5 s (today 7.7): shorter slide, more speed kept, lose two tiers instead of everything. The trick's boost is still forfeited
- A ride along the rail costs at most 1.5 s (today 4.4)
- One rival per race is the Ace: named on the HUD with a live gap in metres, allowed one Overdrive
- Target: the best bot's last place change after 75 % of the race (today 56 %)

### 5. Medals and ghost

- Four medal times per circuit, set from pilot runs at fixed skill levels
- The personal best is stored at 10 Hz, about 600 samples and under 6 KB per circuit in this browser
- The ghost is a translucent skater with a dashed trail. In a race with traffic only its line on the wood is shown
- The result screen names the next goal in one line, for example the gap to the next medal
- A key for an instant restart
- Open in round 2: medals inside the six-skater race, or in a solo time attack next to it

### 6. Character and gear art

- Juno at least 185 px tall standing at 1280 x 720 (today 130), a skate at least 28 px wide (today 17). Most of that comes from the camera
- Knees track forward, not outward. Limbs are tapered filled shapes
- Two-tone shading and a thin rim light tinted by the nearer neon rail
- Squash and stretch of about 12 % on a pump
- Wheel glow behind the skates: four wheels with dark hubs, a boot cuff and a plate stay sharp
- Rivals keep their species but get the same treatment, with a simpler drawing below a set size on screen so distant ones do not shimmer
- Open in round 2: a full rear-to-three-quarter rig, or the body in rear view with only the head and the skates turning into the corner

### 7. Beside the track

- Rail stanchions every 12 m, boardwalk seams every 2 m, a neon arch about every 80 m
- A wooden pier under the photographer
- One landmark per circuit: a truss tunnel, the lighthouse close at a hairpin, glowing gates at the drop
- Each prop is two to four clipped shapes, nothing drawn past 140 m
- Dark silhouettes with thin neon, so the scenery does not compete with the racers

### 8. The photo as part of play

- Two versions on the table, see open points
- Either way: what you do well in the race should show on the print

### 9. Controls and touch

- Touch goes from six buttons to four zones: the brake button goes, a tail hold with no arrow scrubs speed
- The Pump cue moves from the bottom left to where the eyes are: the chevrons on the track and the glow under her skates
- Help text names Shift next to T for the tail

### 10. Later

- Daily run: the date is hashed in the browser into a circuit, a shuffled acorn and pad layout, one modifier and a gold time. No network
- Gear locker: four slots (helmet, tail ribbon, skates, trail colours), three items per slot to start, unlocked by medal count, visible in the race and on the photo
- Dedicated grind rails: two or three per circuit, about 30 m long, entered from the air or with a tail tap, paid on a timed hop-off

## Releases

Each ships on its own. Acceptance numbers are for the pilot bot unless stated, measured with `measure.cjs`.

### Release 1: speed and feel

- Speed, camera and carve of section 1: 100 km/h within 5 s, at least 40 % of the race above 150 km/h
- Circuits reworked for that speed: races of 55 to 70 s, at most 0.3 scrapes per race
- Graded pump with apex zones and tiers: a well-timed lap at least 15 % faster than a badly timed one (today 6 %), and a bot that never touches Space still finishes within 8 s of the winner
- Softer mistakes: a bail at most 2.5 s, a rail ride at most 1.5 s
- Skates and stance: wheel glow behind the skates, forward-tracking knees, Juno at least 185 px tall at 720p
- Left out: medals, ghost, Ace rival, scenery, gear

### Release 2: reasons to return

- Medals and ghost of section 5: four medals per circuit, ghost under 6 KB
- Ace rival: last place change after 75 % of the race
- Result screen with the next goal, instant restart key
- Touch pruned to four zones
- Left out: daily run, gear, grind rails

### Release 3: identity

- Scenery and landmarks of section 7: 60 fps on an iPhone 14 Pro in portrait
- Full character pass of section 6 for Juno and rivals
- The photo mechanic of section 8
- Gear locker with twelve items
- Daily run
- Left out unless the first three land well: grind rails, a cup

## Risks

- The new pump can frustrate. Detect early: before tuning anything else, play ten berms by hand and check that a late release still feels paid
- Speed can break the circuits and the rivals. Detect early: scrapes, braking share and race length from `measure.cjs` after every change to speed constants
- The plan was tuned by a bot. No number here says whether it is fun

## Open points from round 2

Each side's position, pending Gemini's answer.

1. Help for lazy players. Gemini: cut the automatic pump share from 40 % to 15 %. Claude: keep the lazy player competitive and widen the gap upward. A hands-off berm pays what a Good pump pays today, a Perfect about 2.5 times that, and only Perfect streaks reach the top two tiers
2. Perfect window. Gemini: plus or minus 0.12 s for Perfect, 0.28 s for Good. Open: time or metres, where exactly the apex is, and fairness in 40 m sweepers and in S-bends
3. Circuits. Open: which radii to widen, laps, lap length
4. Rig. Gemini: one continuous rig from rear to three-quarter view, yaw up to 0.6 rad. Claude: rear view stays, only head and skates turn, which avoids drawing a face, sorting limbs by depth and reprojecting the tail
5. Photo in play. Gemini ("Light-Weave"): the line of your previous lap is a tow, and a Perfect pump while on it burns a flare into the photo. Claude: it pays for repeating a line instead of improving it, does nothing on lap one and competes with the rivals' tows. Counter: every Perfect pump burns a flare into the photo at that berm, the print gets an exposure grade, the old line stays a visual guide
6. Mode focus. Claude: the six-skater race stays the headline, medals come as a solo time attack with the ghost. Open: whether a medal time works in traffic

## Questions for you

1. Have you played the current build? Three races with notes would correct more than any bot number above. What felt slow, unclear or unfair?
2. Lazy play: should a player who never touches Space still be able to finish mid-field (my reading of your earlier feedback), or is last place by a few seconds fine?
3. What is the main reason to come back: beating five rivals, or beating your own medal times and ghost?
4. Is "about one minute" fixed, or may a race be 45 s at the higher speed?
5. Gear: purely cosmetic, or may wheels and skates change how she rides?
6. Which phone is the slowest one that has to hold 60 fps?
7. Release 1 changes how the game feels at its core. Tag the current state as `acorn-apex-v2` first?
