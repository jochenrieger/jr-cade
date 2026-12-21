# Player controls

Use physical key codes so the left-hand cluster works on German keyboards without Y/Z ambiguity. Keep help, footer, touch controls, and input handling synchronized.

| Input | Action |
| --- | --- |
| Space | Hold to pump, release near the lip for pop, or press to exit a grind |
| Shift | Brake |
| Up / Down | Change lane; a fresh timed press near coping requests a grind |
| Left / Right | Spin in air; balance during a grind |
| A | Flip |
| S (hold) | Grab |
| D (hold, then timed release) | Handplant |
| F | Toggle 50–50 / one-truck 5–0 during a grind |
| E | McTwist |
| 1–5 | Side, park quarter, follow, overhead, opposite cameras |
| K | Cycle camera (K for Kamera; far from the A/S/D/F/E trick cluster) |
| B | Mute |
| Escape or P | Pause or resume. Closes an open panel first. |
| Enter (in the name field) | Submit the hall of fame entry |

Default camera is the side view. The chosen camera and the atmosphere (Nachmittag, Feierabend, Flutlicht) persist in localStorage (`heusi-half-pipe-camera`, `heusi-half-pipe-atmosphere`) and are restored on the next visit; unknown stored values fall back to the side view and Feierabend. Lane arrows should not generate fresh trick requests from key repeat. A missed handplant/grind should respect [COPING.md](COPING.md), not silently turn into a successful trick. Test that controls are ignored appropriately in menus and that releases/blur do not leave inputs stuck. Keystrokes inside the hall of fame name field never reach the game. During the session outro (see [PHYSICS.md](PHYSICS.md)) all gameplay input is ignored; Escape still pauses and camera keys still work.

On phones, the splash header opens Help; the camera switcher appears during gameplay. Score/time, trick credit, speed/height and Special use a compact overlay. Objective detail is available while paused. Touch labels replace keyboard coaching during contact.

The game canvas, HUD feedback and touch controls suppress text selection and iOS long-press callouts. The rule stays on those gameplay surfaces so menu/help scrolling and form-field editing remain native. On a touch device, hold a control and slide across nearby HUD text: no selection handles or copy menu should appear. Verify simultaneous controls and release/cancel still work.

Navigation and touch-direction icons use inline SVG with the control’s current color, not emoji glyphs. Decorative icons are hidden from assistive technology; the button’s text or accessible label names the action. Keyboard-arrow notation remains text. Verify icon direction, contrast and button activation on desktop and phones.
