# Presentation

Heusi Flow uses ink outlines, violet hatching, a white rider contour, warm sunset light and mint accents. The crowd jumps and cheers more as the line builds. Georgeo keeps his original likeness, sign and line.

| Module | Responsibility |
| --- | --- |
| `ink.js` | WebGL 2 geometry and print passes, crowd animation, speed lines and impact frames |
| `world.js` | Vert, stands, scoreboard, skyline and three lighting presets |
| `rider.js` | Four riders, board, limb poses, grabs, grinds, stalls, handplant pivot, cloth and trail |
| `props.js` | Landing dust, ink bursts and rings |
| `comic.js` | Pump strip, timing rings, lettering, coaching captions and printable comic |
| `audio.js` | Synthesised menu and surf-punk tracks, wheels, grinding, wind, crowd and effects |
| `game.js` | Controls, camera, interpolation, event responses, HUD, menus and local storage |

The pump cue is a strip under the curve with a ring that closes on the best release. It turns green while the wheels are on the strip and orange after it, and the touch button lights up with it. The strip after a landing appears only for players who released their last pump themselves. Grinds and handplants have a ring with a green release sector. During a grind the camera steps into the ramp and looks along the coping, sparks fly and a metal scrape follows the speed; with reduced motion the camera stays outside. The airtime bar empties on descent and turns red for a rotation that will run out of time or a grab still held in the final 0.3 seconds. The yellow strip previews a clean landing. The centre plate shows rank and the next target.

KRRRSCH marks a grind, KLACK a stall, POP a hop off the coping. Two types with a 360 trigger BOOM, doubles with a grind RATSCH, other doubles BANG and three or more types trigger KRAWUMM. ZUGABE marks a trick at the crowd's board, KENNEN WIR the third identical landing in a row. Every fifth clean landing highlights the length of the line instead. A fall triggers CRASH. Rank changes raise the music key and a line of five brings in the extra lead. The selected light stays constant throughout a run.

Hints appear one at a time in a paper box at the bottom with key caps inside the sentence. The first two come in order, the rest take turns until each move has worked once. Text in square brackets becomes a key cap. Ranks and time calls use the cut lettering in the same place.

A banner above the back row of the crowd carries the full name HEUSENSTAMM ENTHUSIASTEN and moves with the hype. The green wall behind the ramp repeats the name in large letters that run on behind the transitions, so only part of it is visible.

The board carries the word ZUGABE and stands on the deck, with a mint strip on the coping. The camera follows the rider along the ramp at 55 % of the way, in the close and portrait views at 80 %. The board under the rider's feet turns into the carve.

The simulation owns movement, timing and scoring. Hit stop and slow motion delay ticks. Reduced motion disables flashes, shake, slow motion, speed lines and vibration, and shortens hit stop. The renderer lowers resolution under sustained load. Without WebGL 2 the game shows a German error message.

The results sheet draws up to four frames on a 1500 × 2000 comic page. Its footer shows heusenstamm-enthusiasten.de. Saving exports a PNG locally. The `heusi-flow-` storage prefix covers preferences, lessons, the rider unlock, run count and a top ten for timed runs. Free rides are unranked on the leaderboard.
