# Presentation

Heusi Flow uses ink outlines, violet hatching, a white rider contour, warm sunset light and mint accents. The crowd jumps and cheers more as the line builds. Georgeo keeps his original likeness, sign and line.

| Module | Responsibility |
| --- | --- |
| `ink.js` | WebGL 2 geometry and print passes, crowd animation, speed lines and impact frames |
| `world.js` | Vert, stands, scoreboard, skyline and three lighting presets |
| `choreo.js` | Fan block: card mosaic, flag and La Ola |
| `rider.js` | Four riders, board, limb poses, grabs, grinds, stalls, handplant pivot, cloth and trail |
| `props.js` | Landing dust, ink bursts and rings |
| `comic.js` | Pump strip, timing rings, lettering, coaching captions and printable comic |
| `audio.js` | Synthesised menu and surf-punk tracks, wheels, grinding, wind, crowd and effects |
| `game.js` | Controls, camera, interpolation, event responses, HUD, menus and local storage |

The pump cue is a strip under the curve with a ring that closes on the best release. It turns green while the wheels are on the strip and orange after it, and the touch button lights up with it. The strip after a landing appears only for players who released their last pump themselves. Grinds and handplants have a ring with a green release sector. During a grind the camera steps into the ramp and looks along the coping, sparks fly and a metal scrape follows the speed; with reduced motion the camera stays outside. The airtime bar empties on descent and turns red for a rotation that will run out of time or a grab still held in the final 0.3 seconds. The yellow strip previews a clean landing. The centre plate shows rank and the next target.

KRRRSCH marks a grind, KLACK a stall, POP a hop off the coping. Two types with a 360 trigger BOOM, doubles with a grind RATSCH, other doubles BANG and three or more types trigger KRAWUMM. ZUGABE marks a trick at the crowd's board, KENNEN WIR the third identical landing in a row. Every fifth clean landing highlights the length of the line instead. A fall triggers CRASH. Rank changes raise the music key and a line of five brings in the extra lead. The selected light stays constant throughout a run.

On a clean landing from a continuous grind of at least 4 m, the release ring appears without the short SAUBER and Georgeo's “Sauber die Haar' geschnidde!” replaces the ordinary landing word for 1.35 seconds. It breaks after “Haar'” on narrow screens. ZUGABE, streak and repeat notices take priority.

Hints appear one at a time in a paper box at the bottom with key caps inside the sentence. The first two come in order, the rest take turns until each move has worked once. Text in square brackets becomes a key cap. Ranks and time calls use the cut lettering in the same place.

A banner on two poles behind the last row carries the full name HEUSENSTAMM ENTHUSIASTEN and moves with the hype. The green wall behind the ramp repeats the name in large letters that run on behind the transitions, so only part of it is visible. Display and floodlights stand behind the stand: nothing in the block may pierce the flag or the cards. A sticker of the Enthusiasten sits under the board between the trucks, seen in the menu, in flips and in grabs.

The fan block has two earned shows. The first landing of a run with three or more types and every tenth clean landing in a row raise cards that spell HEUSI, bone on red, then turn to lime on ink. Reaching Legende and every twentieth clean landing in a row bring down a flag over the whole stand with the portrait of the current rider. The Legende flag places HEUSI and LEGENDE on either side of the portrait with the rider’s name across its lower edge. The streak flag shows the length of the line. An earned flag replaces running cards. Cards cannot interrupt an earned show. The portrait is drawn from the rider model at the start of each run. Signs go down and the crowd stays behind cards and cloth meanwhile. A pause holds the show. Reduced motion keeps both shows without the turning cards and the waves in the cloth. On upright screens the cards are narrower. The comic page includes the flag, the one for Legende first.

The card wave carries a left-to-right paper rustle, then cheers without words, applause and a few whistles. They swell again, larger, as the colours turn. The flag opens with rolling cloth, a bass drum and scattered footsteps. A wordless chant over loose claps gives way to a roar and the sound of the cloth coming down. The flag follows the beat and its chant starts in the track’s current key. Each voice has its own pitch, timing and vocal tract. The opening rustle or cloth plays while the game synthesises the voices in short batches. Both shows use the effects slider and lower the music. Pumps, grind entries and exits, the time warning and countdown briefly lower the stand. Sheets that freeze the show also pause its sound. Closing them resumes at the saved offset. Restarting, returning to the menu or replacing a show fades its sound out.

Three secret words work in the menu and during a run. HEUSI raises the cards, OLEOLE brings down the flag and LAOLA starts a crowd wave. Letters may be 1.5 seconds apart. Neither A in LAOLA starts a kickflip. Five quick taps in the menu also work, on the logo for the cards, on Georgeo's picture for the flag or on the stands for the wave. A called show changes no score, is left out of the comic page and gives way to one the run has earned. The help does not mention it.

La Ola is only called in secret. Over four seconds spectators rise with both arms overhead and sit down again, section by section from the right edge of the screen to the left in either camera view. Reduced motion gives a single two-second salute in place. Pause holds the wave and restart clears it.

In the rider selector, “Dein Name” accepts up to 14 characters. One local name applies to every model. The cast name is editable text, selected on first focus. Clearing it leaves the field empty until focus moves away, then restores the selected model’s name. Game shortcuts and secret words stay inactive while typing. The name appears on both LEGENDE flags, in the comic header and as the suggested score entry. Without a custom name or saved nickname the score field starts empty. Changing the name or model updates a visible menu flag. The leaderboard nickname stays separate and earlier entries keep their names.

The board carries the word ZUGABE and stands on the deck, with a mint strip on the coping. The camera follows the rider along the ramp at 55 % of the way, in the close and portrait views at 80 %. The board under the rider's feet turns into the carve.

The simulation owns movement, timing and scoring. Hit stop and slow motion delay ticks. Reduced motion disables flashes, shake, slow motion, speed lines and vibration, and shortens hit stop. The renderer lowers resolution under sustained load. Without WebGL 2 the game shows a German error message.

The results sheet draws up to four frames on a 1500 × 2000 comic page. Its footer shows heusenstamm-enthusiasten.de. Saving exports a PNG locally. The `heusi-flow-` storage prefix covers preferences, lessons, the rider unlock, run count and, by default, a local Top Ten. Only completed 90-second runs with points count, including the final trick. Quitting early and free rides still give a comic but no entry.

With `HALL_OF_FAME_API_HEUSI_FLOW` set, the menu and leaderboard read the shared standings with GET. Each timed start requests a single-use token with POST to the endpoint's `/run` path. Only “Veröffentlichen” sends the public name, score, rider rank and run stats. The server decides placement. The shared board has no clear button and never reads or syncs local scores. Failures are reported in German and leave comic export available. Standalone exports always use local scores.
