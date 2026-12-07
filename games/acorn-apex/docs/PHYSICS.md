# Neon Apex physics, racing and exposure

`src/sim.js` holds the whole simulation. It has no DOM, audio or drawing code and runs unchanged in Node. It advances in 120 Hz ticks, and race time is the tick count divided by 120. Rendering reads the state and never advances it. The same file holds the pilot, a skater that uses the same five inputs as the player. It skates the rivals, the title screen and the checks.

This is an arcade model. The pump is the halfpipe's pendulum equation applied to berms and scaled up, and the numbers below are tuned for a race, not measured on a real skater.

## Circuits

A circuit is a closed cubic B-spline through control points with a height, sampled once per metre. Heading, curvature, pitch and vertical curvature come from the samples. Rollers are cosine waves and a crest is a Gaussian bump laid onto a straight. All three circuits run clockwise, 4 m to 19 m above the sea.

- Cape Coral Ring: 632 m, tightest radius 25 m, three laps
- Lighthouse Hook: 1004 m, tightest radius 17 m, two laps
- Moonpath Drop: 1096 m, tightest radius 40 m, two laps

The cross-section is a flat 8 m wide with a bank on each side that rises 1.25 m over 2.5 m and reaches 45° at the rail, 6.5 m from the centre line. The wheels stop 0.35 m inside the rail. Berms are superelevated by up to 0.44 rad, the outside high.

A racer lives in track coordinates: `s` along the centre line, `x` across it, `y` above the surface.

## Legs: strides, tuck and the pump

The centre of mass sits 0.80 m above the wheels standing and 0.42 m crouched. A full crouch takes 0.20 s and a full extension 0.19 s.

Standing, Juno strides on her own with 10 m/s² that fades to zero at 26 m/s. Against rolling resistance of 0.2 m/s² and air drag of 0.0035 · v² that settles at 21 m/s (77 km/h). A full crouch removes 55 % of the air drag and stops the strides. Below 14 m/s she pushes off even while crouched.

Each point of the track has a pump value `q` between -1 and 1. In a berm it is the curvature times the sine of her lean, relative to a radius of 30 m. A dip adds its vertical curvature relative to 0.04 per metre, a crest subtracts it. On a kicker it is 1.

`dv/dt = 1.0 · min(v, 26) · (dh/dt) · q · legs`

Standing up where `q` is positive adds speed, and so does crouching over a crest. A full pump at `q` = 1 is worth 9.9 m/s. A wrong move, such as crouching in a berm, costs 35 % of what the right one would give. Each berm, dip or crest pays for one full move. A second stand-up in the same berm adds nothing.

`legs` runs from 1 to 0 as the load on her legs, from the corner and from gravity, rises from 31 to 52 m/s². It slows the extension and scales the gain, so fast, tight berms pay less and the speed has a ceiling. The Pump meter shows `q · legs`.

### Help for players without the rhythm

- Leaving a berm, Juno gets at least 40 % of a full pump at that berm's best value. A player who gained more gets nothing on top.
- After 1.4 s without a crouch, Juno works her own legs at 40 % effect: she tucks on straights above 18 m/s, stands up where the cue passes 0.3 and crouches over crests. Any crouch from the player takes the legs back at once. Her own pumps do not extend the Flow.
- Holding the crouch forever works the same way. A crouch held through a whole berm, or for 1.5 s below 16 m/s, hands the legs to Juno until the key is let go.

Measured with the pilot at seed 2, best lap as average speed: hands off the legs 103 to 108 km/h, pumping without tricks and without firing the Overdrive 110 to 127 km/h, everything 122 to 136 km/h with peaks of 167 to 170 km/h.

## Carving, rudder and rail

An arrow is a lateral acceleration of up to 26 m/s², a quarter less in a full crouch. Against it act the corner (curvature times speed squared), the camber, the bank under the wheels and an edge damping of 3.6 per second. A corner that asks for more than the carve can give pushes her outward.

Holding the tail on the ground makes it a rudder: 1.55 times the carve, at a drag of 0.085 per second times her speed. The down arrow drags the toe stops at 9 m/s².

At the rail she loses half of her sideways speed as forward speed and 6 m/s² while she stays on it. A hit above 3.5 m/s, or 0.3 s of contact, breaks the Flow.

## Air, rolls and tail

The end of a kicker throws her upward with 17 % of her speed, between 4.5 and 9.5 m/s. Half an extension on the kicker is a full pop and adds 45 %. On a kicker the legs lift her and add no speed. A crest lets go of her on its own when the ground falls away faster than gravity pulls her down.

In the air a fresh press of an arrow adds roll at 17 rad/s² up to 4.5 rad/s for the extended body. A full tuck lowers the moment of inertia to 0.40. With no arrow held the roll is damped and she pulls herself level with up to 26 rad/s², toward the nearer side: short of half a roll she comes back, past it she carries the roll round. An arrow still held from carving starts no roll. Off a crest she must be 0.5 m up before an arrow rolls her. While she is in the air the corner pulls on her at 40 % of its strength.

The roll left at touchdown decides the landing. Up to 0.16 rad after at least one roll is perfect, up to 0.44 rad is clean, up to 1.4 rad is shaky, more is a bail. A Tail Whip takes 0.42 s, at most two per air, and a press up to 0.12 s before the end of a kicker starts it at takeoff. A whip still running at touchdown is saved as a shaky landing without its boost when it is at least half done, otherwise it is a bail.

A clean landing pays boost: 0.5, 1.0 or 1.6 s for one, two or three rolls, 0.25 and 0.15 s for the whips, a quarter more when perfect. A shaky landing pays nothing and keeps between 93 % and 68 % of the speed. A bail slides for 1.2 s with 65 % of the speed, clears the Flow, the acorn pips and the Overdrive, and returns acorns caught in that air.

## Flow, boost and Overdrive

A pump that adds at least 3 % of her speed (capped at cruising speed) and a clean landing with a trick each add a link to the Flow. Each of up to eight links raises the stride speed by 1.5 % and lowers the air drag by 3 %.

Boost is 12 m/s² that fades out toward 44 m/s. A pad gives 0.5 s once per crossing, a launch 0.7 s, a slingshot 0.25 s.

Acorns hang on the circuit for Juno alone and return each lap. Juno collects one within 1.8 m along, 1.5 m across and 1.5 m of height. One caught in the air counts on landing. Each banked acorn switches the colour of her light. Three charge the Overdrive, and the up arrow fires it: 14 m/s² toward 48 m/s for 5 s. Acorns during an Overdrive add 0.75 s each, up to 6 s.

## The field

Five rivals skate by the pilot with a skill between 0.60 and 0.97. Skill is the share of berms they pump, how many rolls they try and their pace: air drag divided by the square of 0.90 to 1.00. A rival up to 150 m behind Juno gets up to 4 % more pace, a rival up to 150 m ahead of her up to 10 % less.

Between 2.5 m and 24 m behind another skater and within 1.3 m of their line, air drag drops by 45 %. Leaving a tow held for 1.2 s gives a slingshot. Skaters that overlap push each other aside, and the one behind gives way.

## A race

The lamps count three seconds. Nobody moves before green. Standing up out of a crouch between 0.06 s before and 0.3 s after green is a launch, full within the first 0.12 s. Juno starts sixth. Lap times are taken at the line between ticks. The race ends 1.4 s after Juno crosses the line for the last time, and the simulation accepts no ticks after that. Bulb has no countdown, no rivals and no end until the shutter is closed.

Measured with the pilot at seed 2: a race takes 61 s on Cape Coral Ring, 63 s on Lighthouse Hook and 73 s on Moonpath Drop. Over seeds 1 to 8 on each circuit the pilot using everything wins 23 of 24 races, by 0.2 to 5.0 s. A pilot that pumps but uses neither tricks nor the Overdrive finishes between first and fifth, within 2.6 s of the first rival. A pilot that only steers finishes fifth or sixth in 22 of 24 and fourth in the other two, 2 to 11 s behind the first rival.

## Cameras and exposure

Everything is projected by hand: a camera is a position and three axes, and the track is drawn as ribs every 2 m, farthest first, clipped at the near plane. The chase camera sits 7.6 m behind Juno and 2.7 m up, rolls with the camber and widens from 62° to 78° with speed. Sky, sea, moon and lighthouse are one painted turn of the horizon that scrolls with the heading.

The rig turns a racer's state into joints seen from behind. The tail is a seven-node chain that follows its rest shape with lag. Three lights leave trails in the chase view for about two seconds: both skates and the tip of the tail. The line of each earlier lap stays on the wood as a faint trace.

The tripod stands 2.6 m outside the left rail, 8.5 m before the line, 2.1 m up, and its lens is fitted to the circuit. Each tick lays one stroke per light onto its exposure, for every racer, the rivals at 28 % of Juno's brightness. Strokes use butt caps and a quarter-size layer takes them wide and faint for the glow, so the photo records ticks and does not depend on the display rate. Stars turn around a pole at 0.0042 rad per second of exposure, and the lamp of the lighthouse turns once in 10 s. The pose of every racer at the moment Juno finishes is the flash in the photo.

## Sound

The music is the night session's synth score moved to D minor: a rolling octave bass, an arpeggio through a dotted delay, a gated snare and a slow lead. The title and the print play it at 88 BPM, a race at 132 BPM. It starts with bass, arpeggio and kick. One link of Flow adds snare and hats, three links add the lead. The Overdrive opens the filters, raises the arpeggio an octave and sends the music through a waveshaper. Wheels and wind rise with speed, and the wind drops in a tow. Each clean pump plays a bell one step up the chord.

Browsers allow sound only after a gesture, so the title tune starts with the first touch, click or key. Sound never feeds back into the simulation, and the test page creates no audio context. The mix has not been measured or listened to on speakers by its author.
