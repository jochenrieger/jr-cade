# squirrroll

Juno, a red squirrel on roller skates, runs a pirate-radio station from a rooftop vert. Each safe trick bank in **Auf Sendung** opens another channel in the soundtrack. Hold Space or the touch PUMP button to build speed. Hold S or GRAB in the air, then release before landing to bring the first channel on air. The Sendeplan in the menu lists all three goals.

The menu starts on **Auf Sendung** on your first visit. Reloading restores the last mode you selected in this game.

**Steuerung** opens with four basic controls. Expand a topic for air tricks and landings, lip tricks, grind balance or camera controls.

For an easy ride, keep **Space / PUMP** held. To try the faster rhythm, choose **Freifahrt**. As Juno rolls down a wall, press when **Bergab** appears. Hold across the flat. When Juno starts climbing the opposite wall and **Bergauf** appears, release. Leave the button up through the air and repeat coming down the other side. Follow the curve of the ramp. The time between presses changes with speed and airtime. A quick downhill tap still gives a smaller push.

For a line using Juno’s tail, land a Safety Grab for the kick, a **Tail Whip** for bass and a **Tail Rotor** for melody. Tap T or TAIL in the air for the Whip. Hold a spin arrow as you tap for the Rotor, then release the arrow to land a single 180. Each jump allows one tail move, and you can add a grab to either.

Choose **90 Sekunden** for the tail challenges. Land a Tail Whip for +500. On a later jump, hold either spin arrow, tap T / TAIL, then release the arrow. Hold S / GRAB until **Safety Grab** appears and release before landing. Banking the Rotor and Grab in that same jump earns +1,000. A missed attempt leaves the current goal open.

Listen to the 90-second run as you skate. It starts with drums. The first safe landing adds bass and the next adds melody. A plain air counts, as does a coping trick once Juno rolls safely back in. Each bank sounds a short pitched note. Cushion an air with a fresh Space / PUMP press. Keep holding through touchdown and release as you climb the opposite wall for a rising two-note reply. A separate downhill tap after cushioning also earns the reply. A bail leaves the drums playing while you recover.

To feel the Whip landing, use the repeatable first jump in **Backstube**. Tap **T / TAIL** as Juno clears the lip. On the way down, press **Space / PUMP** when **Whip abfedern** appears. Her tail reaches back, then gathers as her knees bend. Keep holding through the flat and release on the climb to carry your speed into the next air. Use **Anfahrt wiederholen** and try the same early press on a plain air to compare.

To remix the melody in **Auf Sendung**, open Kick and Bass first. At takeoff, hold either spin arrow, tap **T / TAIL**, then release the arrow. Land the Tail Rotor and listen on the next downbeat for two climbing runs of notes. For the other melody, land a 180° with a Safety Grab. It plays two sustained notes per bar. Adding a grab to the Rotor keeps the Rotor melody. Your bass plays under either melody through the encore.

To remix the bass, open Kick first. Ease off the pump and approach the coping at moderate speed. Tap D or HAND just before the lip and let Juno roll back in. On the next bar you’ll hear short bass notes between the kicks. Choose a Tail Whip instead for long pitch slides, or a Liu Kang for the original line. Your choice plays under the melody and through the encore. The Bass lamp follows the rhythm even with sound off.

Watch the small shop window across the alley when you land a Whip or bank a Hand Tap. Choose **Backstube** and **Frühschicht fahren** for a close-up of the baker and a repeatable approach. Juno already has the speed she needs. Tap and release **D / HAND** just before the first lip. When Juno rolls back in, the window lights up and the rabbit kneads the dough on the offbeats. On the next run, let Juno leave the lip and tap **T / TAIL** in the air. Land the Tail Whip to see the baker shuffle. Pause and choose **Anfahrt wiederholen** for another approach. The result gives you a cassette label, and the Sendeplan remembers both recordings locally.

Build from the repository root with `python3 tools/build.py squirrroll`. Open the generated `dist/games/squirrroll/index.html` in a WebGL-capable browser (or run `python3 tools/serve.py`). The radio, timed run, free ride and capture controls run locally.

To try the counterweight, enter a 50–50 or 5-0 grind and watch the balance needle. Tap T or TAIL when the prompt says **Kippen abfangen**. Juno throws her tail against the lean. Keep balancing or release the lane arrow to drop back in. One save is available per grind.

Choose **Grind üben** to start right on the coping. Watch the needle drift, then tap **T** (or **TAIL** on touch) when prompted. Juno drops back into the ramp automatically after the save. The result counts safe returns, and Enter or **Nächster Grind** puts you back on the rail. Uncheck **Zeitlupe beim Kippen** there to practice at full speed.

In the Follow camera, watch Juno’s hands as the balance needle drifts. One arm opens toward the high side while the other draws closer. For a different view of her technique, hold a Safety Grab in the air. She brings the boot up to her paw and reaches around the knee. During a Death Drop turn she moves one paw at a time along the coping.

For an air trick, tap as the wheels clear the top edge. A brief press just before takeoff also counts. Watch the tip of Juno’s tail as she turns. It leaves a short ribbon along the path it just took, even as her body moves on. A Tail Whip leaves pink and orange, a Rotor leaves violet and cyan, and a grind save leaves turquoise and lime. The trick name and prompts still work with reduced motion, which hides the trail.

The dawn splash invites you onto the roof with “Eine Runde vor dem Frühstück?”. The tab uses the acorn favicon.

## Maintenance and verification

- Edit this edition's `src/`, assets and tests. See the [physics contract](docs/PHYSICS.md).
- Simulation owns scoring, contacts and channel changes. The moving rig, its recovery variant and Follow camera consume presentation motion. Rendering must preserve the physical state.
- Run `python3 tools/test_squirrroll.py` for broadcast progression, audio, skating, repertoire and bail checks. Run `python3 tools/check.py` for release freshness and integrity.
- On desktop and phone check the illustrated menu, close Follow view, transmitter lamps and audio during a fresh broadcast, pause, recovery, retry and encore. Check Juno’s ear tufts, muzzle, brush tail, radio and skates in the riding and recovery poses. Each boot has two transverse axles with two wheels apiece and a separate toe stop. Keep capture and muted play functional.

The cover uses the playable Juno model over an illustrated skyline. The model, station and musical score are authored locally. Embedded library and font licenses are in the HTML template.
