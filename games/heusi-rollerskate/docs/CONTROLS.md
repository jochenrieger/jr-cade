# Player controls

Use physical key codes on German keyboards. Keep help, footer, touch controls and input handling synchronized. These controls belong to Rollerskate independently from Georgeo's game.

| Input | Action |
| --- | --- |
| Space | Pump; release near lip for pop; exit grind |
| Shift | Brake |
| Up / Down | Change lane; fresh timed press requests 50–50 Grind |
| Left / Right | Fresh press starts grounded 180-Hop in safe lower ramp; spin in air; balance grind; start Death Drop turn when ready |
| A | Liu Kang; with F held, Stag Air |
| S hold | Safety Grab; with F held, One-Foot Air |
| D tap | Buffered Hand Tap at the lip, automatic return |
| D hold | Invert; release in green window to return |
| F near lip | Hold for Toe-Stop Stall; release in green window |
| F in air | Hold Tuck Air; add A for Stag or S for One-Foot Air |
| F in stable Invert | Begin two-hand Death Drop; arrows turn, D releases after completion |
| F in grind | Toggle 50–50 / one-foot 5-0 |
| E | Backflip with full Special |
| 1–5 | Side, park quarter, follow, overhead, opposite cameras |
| K | Cycle camera |
| B | Mute |
| Escape or P | Pause or resume. Closes an open panel first. |
| Enter in name field | Submit hall of fame entry |

Hop lasts 0.35 s and requires both current and anticipated end height at most 1.2 m. It preserves travel direction and only rotates the body. Holding an arrow never repeats grounded hops; above-coping held arrows retain repeated spins. Fakie launch is reduced to 85% velocity once at takeoff. See [PHYSICS](PHYSICS.md).

F air poses register after 0.22 s and require F release at least 0.15 s before landing. F modifiers consume A/S for the pose rather than also starting normal kick/grab. On touch, hold POSE with KICK or GRAB for those variants. A held pose or incomplete recovery bails on landing.

D requests last 0.30 s and survive a quick release. A caught Invert released within 0.18 s becomes Hand Tap; later releases require the Invert's valid window. F switches a stable Invert to Death Drop; after its rise use a fresh arrow press for the turn and release D when green. See [COPING](COPING.md).

## Touch and coaching

A is KICK, S GRAB, D HAND, E FLIP. F is contextual: STOP on ground, POSE in air, 2HAND during an Invert, 5-0 during a grind. Left/right coaching is contextual: HOP on ground, SPIN in air, TURN during Death Drop, BAL during grinds. Update accessible labels with the visible action. HUD feedback explains catch, support, ready, turn and safe release states; keyboard and touch coaching should name the appropriate control.

Gameplay canvas, HUD, coping feedback and touch controls disable text selection and iOS long-press callouts. This is scoped to gameplay surfaces; menu/help scrolling and name-field editing remain native. Pointer handling, simultaneous holds and cancellation are unchanged.

## Selection and input lifecycle

The lower-left shop controls select male/female rider before starting. Persist the selection under `heusi-rollerskate-character`; unknown values fall back to the default rider. Both choices share physics, score, controls and contact dimensions, and apply to normal and knee-slide rigs. Camera and atmosphere preferences remain `heusi-rollerskate-camera` and `heusi-rollerskate-atmosphere`, defaulting to Follow and Feierabend. With reduced motion, a fresh profile starts in side view. Follow tracks the rider from the front deck with a small lead across the flat.

Keyboard repeat must not create fresh coping/hop requests. Controls are ignored appropriately in menus and name fields. Release, blur and touch cancellation must clear held inputs without leaving a pose stuck. During the session outro gameplay input is ignored; Escape and cameras still work. Pause freezes simulation and contact timers.

Help has an always-visible upper-right SVG X with a 44 px tap area and accessible “Hilfe schließen” label and an explicitly named closing button at the end. Both return focus to the opener; opening Help during a run pauses it and closing Help leaves it paused. Navigation chevrons and atmosphere/external-link icons use inline SVG, not emoji-capable glyphs.


## Timed pump, Tape Run and Clip

Hold Space or PUMP to build rolling speed. Release and press again in the green descending-wall window for an extra push. A fresh press in the green landing window absorbs a clean touchdown. Release and hit the next descending pump window to link the two actions. The meter follows simulation timing on desktop and touch.

Tape Run is selected when the game opens. The shop's Drehplan lists the four cuts. During a take, the HUD shows the next required bank, controls and remaining time. During a Hand Tap or Invert approach, a coasting-speed estimate cues a brake, a stronger next pump or the hand input near the lip. Grind objectives report live distance or supported 5-0 time. The pause menu can restart the current take. A failed take offers the same checkpoint on the results screen. See [the clip order](SCORING.md).

Use the Clip button during play to record up to 20 seconds of the current camera. Press Stopp or pause to finish early. Save the most recent clip from pause or results before recording another or closing the page. The browser encodes video and, when audio is running, the game's output mix. The button appears on browsers exposing canvas capture and MediaRecorder.
