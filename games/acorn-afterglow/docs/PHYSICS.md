# Afterglow race model

## Road and steering

Each closed Catmull–Rom spline is sampled by arc length. A frame stores a position, orientation, grade, signed curvature and bank. The renderer interpolates those frames for the ribbon, wheel trails, models and chase camera. A local positive X points right. The track twists around its tangent by up to 0.64 radians. The simulation runs at 120 Hz, with a render-frame catch-up cap of 100 ms.

The road guides Juno's forward heading. Steering sets a lateral velocity target with a finite response time. Outward drift grows with signed curvature and speed squared. Carving reduces drift, increases the lateral speed available and makes the skates hold momentum longer. The inside line shortens the distance travelled per metre of centreline. The shortcut is capped at 12%. The rail is 9.3 m from centre and rail impacts reflect 42% of the incoming sideways speed. Faster lateral hits cost more forward speed, up to 40%. A hard hit also cancels a pad or carve boost.

## Speed and timing

Cruising target speed is 57 m/s. Grade accelerates or slows Juno. Braking reduces the target by 34 m/s. Drafting adds 6 m/s within 22 m of another skater and 2.4 m of their line.

Carving costs 5 m/s and stores charge fastest while steering into a bend. Release with at least 29% charge to raise the target to 84 m/s for 0.45 seconds plus 1.6 times the stored fraction. Release at 92% or more for a perfect carve. A cyan pad gives 1.85 seconds of boost. A pink pad starts a 1.38-second ballistic arc with a 3.75 m apex, reduced air control and a landing boost. Acorns above the road count once per crossing. Every third acorn sets the target to 100 m/s for four seconds.

## Tricks

A 0.52-second tail whip extends the lateral pickup radius from 2.15 to 4.7 m. The middle of the sweep reaches riders within 3.55 m and a height difference under 1.5 m. Each rider receives at most one impulse per sweep. Juno braces on the road and takes some recoil. A ground whip recharges in 2.2 seconds. A separate whip is available once per jump until 0.33 seconds before landing.

In the air a fresh directional tap starts a 0.49-second roll or flip about the rig’s centre. The simulation requires room to complete each move. Up to two completed rotations and one whip count toward the landing. Each trick adds 5 m/s and extends the base 0.9-second boost by 0.55 seconds. Speed is capped at 120 m/s.

## Rivals and contact

Each rival has its own mass, launch acceleration, preferred pace, cornering skill, look-ahead distance, steering response and interest in pads. The browser selects a fresh seed for pace variation and sprint timing. Tests can pass a fixed seed to `create(track, seed)`. Skaters look for a draft, steer around slower riders and can reply to a pass with a 2.7-second sprint. Recovery takes 9 to 13 seconds. A faraway player has no influence on their pace.

Every physics step resolves all pairs three times. The separation calculation uses an elliptical footprint in the local road plane, corrects for inside and outside lane length and wraps at the start line. The contact area shrinks with vertical separation and vanishes at 1.95 m. Normal impulses use the closing speed and both masses. Tangential friction is capped at 15% of the normal impulse. A separate position correction resolves overlap without adding speed. Damped torso pitch and lean follow the impact. A brief sound cooldown leaves physical contact active.

The camera fades nearby skaters, flares, shadows and ribbons together, giving more clearance to riders directly between Juno and the camera. Wheel history continues behind Juno for the rear view.

## Afterglow

Each lap records lateral position every two metres along the centreline. Crossing the line replaces the old trace with the completed one. On the following lap a gold ribbon follows those samples. Staying within 1.25 m of it on the ground adds 5 m/s to the target, equivalent to 18 km/h. The short-lived coloured ribbons use actual boot positions from the animated rig.

The trackside camera keeps a single highlight, preferring clear frames at high speed, under boost and in turns. The final position, elapsed time and lap splits come from the simulation. The photograph's caption records the instant of exposure.
