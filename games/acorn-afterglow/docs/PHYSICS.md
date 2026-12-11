# Afterglow race model

## Road and steering

Each closed Catmull–Rom spline is sampled by arc length. A frame stores a position, orientation, grade, signed curvature and bank. The renderer interpolates those frames for the ribbon, wheel trails, models and chase camera. A local positive X points right. The track twists around its tangent by up to 0.64 radians. The simulation runs at 120 Hz, with a render-frame catch-up cap of 100 ms.

The road guides Juno's forward heading. Steering sets a lateral velocity target with a finite response time. Outward drift grows with signed curvature and speed squared. Carving reduces drift, increases the lateral speed available and makes the skates hold momentum longer. The inside line shortens the distance travelled per metre of centreline. The shortcut is capped at 12%. The rail is 9.3 m from centre and a hard bounce removes 27% of speed.

## Speed and timing

Cruising target speed is 57 m/s. Grade accelerates or slows Juno. Braking reduces the target by 34 m/s. Drafting adds 6 m/s within 22 m of another skater and 2.4 m of their line. Rivals adjust their pace to the gap, with that assistance fading over the last fifth of the final lap.

Carving costs 5 m/s and stores charge fastest while steering into a bend. Release with at least 29% charge to raise the target to 84 m/s for 0.45 seconds plus 1.6 times the stored fraction. Release at 92% or more for a perfect carve. A cyan pad gives 1.85 seconds of boost. A pink pad starts a 1.38-second ballistic arc with a 3.75 m apex, a full turn and a landing boost. Air control is reduced. Acorns above the road count once per crossing. Every third acorn sets the target to 100 m/s for four seconds.

## Afterglow

Each lap records lateral position every two metres along the centreline. Crossing the line replaces the old trace with the completed one. On the following lap a gold ribbon follows those samples. Staying within 1.25 m of it on the ground adds 5 m/s to the target, equivalent to 18 km/h. The short-lived coloured ribbons use actual boot positions from the animated rig.

The trackside camera keeps a single highlight, preferring clear frames at high speed, under boost and in turns. The final position, elapsed time and lap splits come from the simulation. The photograph's caption records the instant of exposure.
