# Neon Apex next level: spec

Status: draft of 2026-12-07. Neon Apex itself is unchanged. The plan is built as a separate game, [Acorn Overdrive · Flashpoint](../../acorn-flashpoint/README.md), and its [physics contract](../../acorn-flashpoint/docs/PHYSICS.md) lists what was tuned differently. The text below is the plan as written before that build. It was worked out by Claude and Gemini 4 Neon in a two-round design discussion, and both rounds are merged in. The baseline and the what-if runs are measured. Every target and every tuning number in the design is a proposal that no simulation run has confirmed yet.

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

## Decided

Round 1:

- Faster launch, higher speed floor, closer and lower camera
- The pump becomes a graded timing skill with an apex zone painted on the track and visible speed tiers
- One named Ace rival who may fire one Overdrive, instead of stronger rubber-banding
- Softer bails and rail scrapes
- Wheel glow behind the skates, tapered limbs, no helmet rim bar, no cheek dots
- More to see beside the track, one landmark per circuit, a pier under the photographer
- No drift-charge on the tail: too many fingers at once, worst on touch
- No grinding along any rail: it would pay for riding the outside wall. At most a few dedicated grind rails, entered on purpose
- No separate front-view rig for start and finish

Round 2:

- Lazy play stays competitive. The automatic share stays at 40 % of a pump, paid on leaving the berm. The gap widens upward: a Perfect pays about 2.5 times the hands-off amount, and only Perfect streaks reach the top two tiers. Gemini first proposed cutting the share to 15 % and withdrew that after reading the owner's earlier feedback
- The apex is the point of peak curvature, not of the highest cue, because the cue moves earlier as speed rises
- Circuits are widened and lengthened so every race is about 60 s at the new speed
- The rig stays a rear view. Only the head and the skates turn into the corner. Gemini withdrew the full three-quarter rig: depth sorting on a 2D canvas is not worth it
- The photo: every Perfect pump burns a flare into the print. Gemini withdrew "Light-Weave" (a tow from your own previous lap's line), because it pays for repeating a line instead of improving it
- The six-skater race stays the headline. Medals and the ghost live in a solo time attack, because bumps, tows and slingshots distort race times

## Design

Numbers are proposals unless marked measured.

### 1. Speed and camera

- Hands off she holds about 130 km/h, the ceiling of the first tier (today's cruise without pumping is 77 km/h)
- 100 km/h within 4.5 s of green, a perfect launch about 1 s sooner
- At least 40 % of a race above 150 km/h for the best bot, peaks near 200 km/h
- Camera 5.6 m back and 1.95 m up (today 7.6 and 2.7). Phone portrait keeps its extra distance but scaled the same way
- Field of view ramps from 64° at 80 km/h to 86° at top speed
- Carve up from 26 to about 34 m/s², no carve penalty in a tuck
- A short camera lunge of about 0.35 m on a Perfect pump

### 2. Graded pump and speed tiers

Gemini's numbers from round 2. None is tested.

- Apex zone: a painted band of 12 m, 6 m either side of peak curvature, with a faint 28 m lead-in chevron for the tuck. At least 50 m between apexes, so ripples inside a sweeper do not count as corners
- A crouch of 45 % or more arms the pump, so an S-bend can be re-armed in time
- Graded on the moment she starts to stand up:
  - Perfect: within 0.14 s or 6 m of the apex, whichever is wider at her speed
  - Good: within 0.32 s or 14 m
  - Miss: outside that
- Speed paid per berm at 100, 150 and 190 km/h, scaled by how tight the corner is:
  - Hands off or Space held (the automatic share on leaving the berm): 4.5, 3.0, 1.0 km/h
  - Miss: nothing on top of the automatic share. Crouching down through the apex costs 2 km/h
  - Good: 7.5, 5.5, 2.5 km/h
  - Perfect: 11.5, 8.5, 4.5 km/h
- Four speed tiers replace today's Flow:
  - Cruise: ceiling 130 km/h, base drag, reached hands off
  - Flow, after two Good or Perfect pumps or clean tricks: 148 km/h, 8 % less drag
  - Surge, after two Perfects in a row in Flow: 166 km/h, 14 % less drag
  - Apex, after two more Perfects in a row: 182 km/h, 20 % less drag. Overdrive caps at 209 km/h
- Down: two berms in a row without a Perfect, or a hard rail hit, drops one tier from Surge or Apex. A bail drops two. A clean trick holds the tier
- Feedback, kept sparse:
  - Hands off: the wheel hum rises, nothing else
  - Miss: a quiet low thud, the apex band dims
  - Good: a short pulse at the skates, one chime, the view widens by 1° for 0.15 s
  - Perfect: a bright spark at the skates, the apex band flashes once, a rising chord, the view snaps 2.5° wider with a 6 px camera kick for 0.22 s, and a flare on the photo
- Claude's reservation: the pay per berm is far below today's (a full pump in the tightest berm adds 36 km/h today), so the tiers carry most of the reward. Whether that feels like a pump can only be judged by hand
- Claude's reservation: the 50 m rule must be checked against every S-bend of the reworked circuits, or the second apex of a chicane pays nothing

### 3. Circuits at the new speed

- Measured: the two tight circuits do not hold at the new speed (see what-if runs)
- Cape Coral Ring: about 650 m, four laps (today three), tightest radius 36 m (today 25 m). No braking, pure flow
- Lighthouse Hook: about 1200 m (today 1004 m), two laps, tightest radius 28 m (today 17 m). Its hairpins are deliberate tail-rudder moments
- Moonpath Drop: about 1260 m (today 1096 m), two laps, tightest radius 40 m (unchanged)
- Target: a bot race of 57 to 63 s on every circuit, at most 0.3 rail scrapes per race on Ring and Drop

### 4. Mistakes and the Ace rival

- A bail costs at most 2.5 s (today 7.7): shorter slide, more speed kept, lose two tiers instead of everything. The trick's boost is still forfeited
- A ride along the rail costs at most 1.6 s (today 4.4)
- One rival per race is the Ace: named on the HUD with a live gap in metres, allowed one Overdrive
- Target: the best bot's last place change after 75 % of the race (today 56 %)

### 5. Medals and ghost

- Four medal times per circuit, set from pilot runs at fixed skill levels
- The personal best is stored at 10 Hz, about 600 samples and under 6 KB per circuit in this browser
- The ghost is a translucent skater with a dashed trail. In a race with traffic only its line on the wood is shown
- The result screen names the next goal in one line, for example the gap to the next medal
- A key for an instant restart
- Medals and ghost belong to a solo time attack. The race scores the finishing place and beating the Ace
- Medal times are calibrated from bots: hands off, Good only, Perfect

### 6. Character and gear art

- Juno at least 185 px tall standing at 1280 x 720 (today 130), a skate at least 28 px wide (today 17). Most of that comes from the camera
- Knees track forward, not outward. Limbs are tapered filled shapes
- Two-tone shading and a thin rim light tinted by the nearer neon rail
- Squash and stretch of about 12 % on a pump
- Wheel glow behind the skates: four wheels with dark hubs, a boot cuff and a plate stay sharp
- Rivals keep their species but get the same treatment, with a simpler drawing below a set size on screen so distant ones do not shimmer
- The head turns into the corner: ears shift, one cheek edge shows, the helmet stripe moves off centre. The skates angle with the carve
- Stance: knees bend forward and are drawn foreshortened inside shoulder width. In a carve the inside skate sits slightly higher and smaller

### 7. Beside the track

- Rail stanchions every 12 m, boardwalk seams every 2 m, a neon arch about every 80 m
- A wooden pier under the photographer
- One landmark per circuit: a truss tunnel, the lighthouse close at a hairpin, glowing gates at the drop
- Each prop is two to four clipped shapes, nothing drawn past 140 m
- Dark silhouettes with thin neon, so the scenery does not compete with the racers

### 8. The photo as part of play

- Every Perfect pump burns a flare into the tripod's exposure at that berm
- The print carries one of four exposure grades. Three quarters of all berms Perfect earns the top grade
- The line of the earlier lap stays on the wood as a guide only, tinted where the apex was hit or missed

### 9. Controls and touch

- Touch goes from six buttons to four zones: the brake button goes, a tail hold with no arrow scrubs speed
- The Pump cue moves from the bottom left to where the eyes are: the chevrons on the track and the glow under her skates
- Help text names Shift next to T for the tail

### 10. Later

- Daily run: the date is hashed in the browser into a circuit, a shuffled acorn and pad layout, one modifier and a gold time. No network
- Gear locker: four slots (helmet, tail ribbon, skates, trail colours), three items per slot to start, unlocked by medal count, visible in the race and on the photo
- Dedicated grind rails: two or three per circuit, about 30 m long, entered from the air or with a tail tap, paid on a timed hop-off

## Releases

Gemini's split from round 2, with Claude's additions. Each ships on its own. Acceptance numbers are for the pilot bot unless stated, measured with `measure.cjs`.

### Release 1: speed, camera, rig and circuits

- Speed, carve and recovery constants: 100 km/h within 4.5 s, a bail at most 2.5 s, a rail ride at most 1.6 s
- Closer camera and a compact portrait HUD: Juno at least 185 px tall at 1280 x 720 and at least 125 px at 393 x 852
- Portrait look-ahead: at 150 km/h into every berm, at least 1.8 s of track visible above the touch buttons
- Rear-view rig: knees inside shoulder width at 3x zoom, wheel glow behind the skates, no rim bar, no cheek dots
- Circuits of section 3: bot race 57 to 63 s on all three, at most 0.3 scrapes per race on Ring and Drop
- Left out: graded pump and tiers, photo flares, time attack, Ace rival

### Release 2: graded pump, tiers and the photo

- Before tuning: extend `measure.cjs` to four bots (hands off, Space held, Good only, Perfect with tricks) on all three circuits
- Apex zones, grades and tiers of section 2: the hands-off bot averages 125 to 135 km/h, and the Perfect bot beats it by 7 to 11 s per race
- The gap must hold on every tuning pass: Space held within 1 s of hands off, Good at least 2.5 s ahead of hands off, Perfect at least 4 s ahead of Good
- Feedback per grade and music layers tied to the tier: at most one HUD label per pump
- Photo of section 8: one flare per Perfect
- Left out: time attack, Ace rival, grind rails, daily run, gear

### Release 3: time attack, ghost and the Ace

- Solo time attack with four medals per circuit
- Ghost of the personal best: under 6 KB per circuit, replay within 0.1 m of the recorded line
- Ace rival (Pepper) with one Overdrive and less rubber-banding: finishes within 1.5 s of the Perfect bot with at most 4 % pace swing
- Result screen with the next goal, instant restart key, touch pruned to four zones
- Left out: scenery and landmarks, gear locker, daily run, grind rails, a cup. They are section 7 and section 10 and come after these three

## Risks

- Look-ahead on a phone. A closer camera at higher speed leaves less track visible above the touch buttons. Detect early: the 1.8 s check of release 1, from captures at 393 x 852
- The gap between lazy, good and perfect play. Tiers and the automatic share can crush casual players or make timing pointless. Detect early: the four-bot run of release 2 after every tuning pass
- The new pump can feel weak or unfair. Detect early: play ten berms by hand before tuning anything else
- The plan was tuned by a bot. No number here says whether it is fun

## Questions for you

1. Have you played the current build? Three races with notes would correct more than any bot number above. What felt slow, unclear or unfair?
2. Modes: the plan adds a solo time attack next to Race and Bulb. Three modes, or does the time attack replace Bulb?
3. Lazy play stays mid-field by design, following your earlier feedback on pumping. Still right for a racer?
4. Gear: purely cosmetic, or may wheels and skates change how she rides?
5. Which phone is the slowest one that has to hold 60 fps?
6. Release 1 changes how the game feels at its core. Tag the current state as `acorn-apex-v2` first?
