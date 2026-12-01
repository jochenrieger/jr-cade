# Neon Trails physics, scoring and exposure

`src/sim.js` holds the whole simulation. It has no DOM, audio or drawing code and runs unchanged in Node. It advances in 120 Hz ticks, and session time is the tick count divided by 120. Rendering reads the state and never advances it. `src/bot.js` is a rider that uses the same four inputs as the player. It skates the title screen and drives the checks.

## Profile

One coordinate `s` runs along the ramp, zero at the middle of the flat. The flat is 6 m long. Each transition has a curvature of 1/3.4 per metre that fades in and out over 0.6 m, so the slope and the load on the rider change without a step. A straight wall of 0.29 m leads to the coping at 4.00 m. Above the coping `s` continues as a virtual vertical wall. An air uses the same equation as the wall, without ground forces.

A second coordinate `z` runs along the pipe from 1.0 m to 7.6 m. Juno drifts along it at 0.75 m/s on her own and turns at the ends. Up and down steer at up to 2.3 m/s. The lane does not change the profile motion. It places the light in depth and decides whether she reaches an acorn.

## Pumping

The state is the speed `w` of the centre of mass. The centre of mass sits 0.80 m above the wheels standing and 0.42 m crouched. A full crouch takes 0.20 s and a full extension 0.19 s. In the curve the rider is a pendulum of variable length:

`dw/dt = -g · sin(slope) + w · (dh/dt) · k / (1 - k·h) - drag`

Here `k` is the local curvature and `h` the height of the centre of mass above the wheels. Standing up where the ramp is curved adds speed, about 14 % for a full extension in the full curvature. Crouching there would remove the same share; the game charges only part of it, see below. On the flat, on the wall and in the air `k` is zero and the legs change nothing. There are no timing windows in the code.

The legs carry the normal acceleration `w² · k / (1 - k·h) + g · cos(slope)`. Extension runs at full speed up to 26.4 m/s² and stops at 44 m/s². At speed Juno can therefore only stand up higher in the curve, where she is slower, and the gain per pump shrinks. This sets the ceiling. Rolling resistance is 0.08 m/s² and air drag 0.002 · w² per metre.

### Help for players without the rhythm

Three rules keep a session moving for players who do not time their pumps, without lowering the ceiling.

- Leaving a curve, Juno gets at least 40 % of a good pump. The share uses the same leg limit, so it shrinks at speed. A player who gained more in that curve gets nothing on top.
- After 1.4 s without a crouch, Juno works her own legs on the ground: she crouches where the ramp is straight and stands up in the curve, at 40 % effect. Any crouch from the player takes the legs back at once.
- Crouching in the curve costs 35 % of the physical loss.

Measured with the bot at these values: hands off settles near 1.6 m of air, one late pump per pass near 3.4 m, two pumps per pass near 4.5 m. With the assist switched off, a rider who never pumps stays below the lip.

Below 4.6 m/s on the flat Juno pushes off on her own. A held arrow pushes harder, up to 7.4 m/s. Strides only act where the slope is under 0.5 rad.

## Air, flips and tail

In the air the body angle is free. An arrow adds angular momentum at 17 rad/s² up to 4.5 rad/s for the extended body. A full tuck lowers the moment of inertia to 0.40, so she turns 2.5 times as fast. With no arrow held the rotation is damped, and within 0.8 rad of feet-to-wall a spring pulls her straight.

An arrow counts in the air only once it has been pressed there. An arrow still held from pushing on the ground starts no flip until it is released and pressed again.

At the lip the remaining angle decides the landing. Up to 0.16 rad with at least one flip is perfect, up to 0.44 rad is clean, up to 1.4 rad is shaky, more is a fall. With no arrow held the spring pulls her straight from within 1.1 rad. A tail whip takes 0.42 s, at most two per air. A press up to 0.12 s before the lip starts the whip at takeoff. A whip still running at the lip is saved as a shaky landing without its points when it is at least half done, otherwise it is a fall.

## Banking

Nothing scores before a landing. A clean or shaky landing banks the air: 100 Lux per metre from 0.5 m, 500, 1500 or 3000 for one, two or three flips, 300 and 200 for the whips, 250 per acorn. Each clean air of 0.5 m or more extends the chain, which multiplies by 1 + 0.25 per link up to ×3. A perfect landing multiplies the air by 1.25. A shaky landing halves the air and keeps between 93 % and 68 % of the speed, less the further off it is. The chain holds but does not grow. A wall visit that does not reach the lip also ends it.

A fall banks nothing, clears the chain and the acorn pips, ends the Overdrive and returns a collected acorn to its place. Juno slides on her knees for at least 1.2 s with 65 % of her speed and 2.6 m/s² of drag, then skates on. The checks require a metre of air again within ten seconds.

One acorn hangs above the lip at a time, alternating walls. Its height starts at 1.0 m and rises by 0.4 m per banked acorn up to 4.2 m. Juno collects it within 0.75 m of height and 1.5 m of lane. Each banked acorn switches the colour of the light. Three banked acorns start the Overdrive for 12 s: doubled Lux. Further acorns add 4 s each, up to 16 s.

A timed exposure ends at 60 s. If Juno is in the air, the shutter waits for the landing. The simulation accepts no ticks after the end.

## Camera and exposure

The camera stands 18 m in front of the open end, 5 m above the flat, and looks down the pipe. The rider's profile plane is undistorted and scales with depth. All layers share one 2400 × 1350 frame, which is also the photo. Narrow screens show an 1100 pixel wide part of the frame that follows Juno.

The rig turns the state into joints. The tail is a seven-node chain that follows its rest shape with lag. Each tick lays one stroke per light onto the exposure: two wheel lights, the tail tip and the helmet lamp. Strokes use butt caps, so a slow stretch is exposed no more than a fast one. A quarter-size layer takes the same strokes wide and faint for the glow. The photo therefore records ticks and does not depend on the display rate. Sparks are the one exception: they move per frame and leave faint traces.

During play the eye sees less than the film. Every stroke also goes onto a live layer that fades: a third of a trail's light is left after 3.2 s, and after eight seconds it is nearly gone. Under it the full exposure shows at 16 % as a faint trace. The fade runs per frame and only affects the view. The developed photo always shows the complete exposure.

Stars turn around a pole above the lighthouse at 0.0042 rad per second of exposure. The lamp turns once in 10 s, which makes six turns a timed session. At the apex of each air the pose is stored. When that air banks the highest gain so far, its pose becomes the flash in the photo.

## Sound

The music is a synth score in A minor over four chords: a rolling octave bass, an arpeggio through a dotted delay, a gated snare and a slow lead. The synths duck under every kick. The title screen and the print play it at 84 BPM with long bass notes and two bars per chord. A session plays it at 112 BPM. It starts with bass, arpeggio and kick. One link of the chain adds snare and hats, three links add the lead. The Overdrive opens the filters, raises the arpeggio an octave and sends the music through a waveshaper. Pause holds the tune back without stopping it.

Browsers allow sound only after a gesture, so the title tune starts with the first touch, click or key. Until then the sound button reads Ton starten, and its first press only starts the sound. Height plays a bell on the current chord every half metre. Sound never feeds back into the simulation, and the test page creates no audio context.

Rendered offline, the music sits between -24 dB (title) and -17 dB RMS (Overdrive) with peaks up to 0.62 of full scale. These are measurements, not a listening test.
