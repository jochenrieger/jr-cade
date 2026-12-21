# Hall of Fame

One shared list of the ten best 90-second Rollerskate runs, owned by a leaderboard backend. It is independent of the skateboard game's list. The arcade build ships without a backend: the board then stays empty, shows “Online · zurzeit nicht erreichbar.”, and a qualifying run cannot be saved (there is deliberately no local fallback). The list is available from the shop. Free ride and Tape Run are ineligible for entry, and Tape Run results omit the list and entry form. Nicknames can be reused across runs and browser profiles.

## Rules

- Only the 90-second run with a positive score can enter. Ending a run early via "Session beenden" still counts.
- A run qualifies when fewer than ten entries exist or its score beats the tenth. Ties keep the older entry ahead.
- "★ NEUER REKORD" means the session score beat the current top entry before it was added.
- Skipping the name, starting another run or returning to the menu stores nothing.
- Names are 1 to 20 characters: letters, digits, space, period, hyphen, underscore (so `jr.doing` is a valid name). Displayed uppercase; written to the DOM through `textContent` only.
- Menu HI is the top entry. The former single best key is no longer written.

## Storage

- The backend owns persistence (see Online behaviour). The browser keeps the fetched list and random client identifier only in page memory. There is no local score cache or fallback save. The client identifier is not an account and is regenerated on reload.
- On startup, obsolete `heusi-rollerskate-hall-of-fame-v1` and `heusi-rollerskate-client-id` localStorage keys are removed. Old device-only scores are not imported into the server list. No other game's keys are touched.
- `heusi-rollerskate-player-name` retains the last submitted nickname. Existing camera, atmosphere, character and audio settings remain localStorage preferences. A storage-blocking browser can still submit online, but cannot remember its nickname/settings.

## UI

- Board framing, tape, heading, link accents, entry highlights and Hall of Fame dialog actions use orange to distinguish this edition from the skateboard game. The JR.DOING sign uses the same orange lettering and border.
- Approved podium styling: ranks 1–3 use orange (#ff8a3d) position, name and score text on the existing dark backgrounds across the board, full list and results preview. Ranks 4–10 use the same muted grey-green for position, name and score. Rank 1 also carries a drawn trophy. Podium styling follows the actual rank, not the displayed row position. A newly submitted run keeps a separate pale outline.

- Results: entry block with rank, name form and "Ohne Eintrag weiter"; outcome line; compact top-five preview with the new row highlighted; "Ganze Hall of Fame" link.
- Menu, desktop: a pinned top-5 board (`#hallBoard`) between the heading and the shop controls. `layoutHallBoard()` measures the speech bubble and the controls on resize and when the menu opens: the board sits beside the bubble when at least 280 px are free, otherwise below it; it switches to a three-row compact variant when the five rows would touch the controls, and hides when even that does not fit. While the board is visible the small HI button is hidden. This is presentation only.
- Menu, phones and small windows: "HALL OF FAME · HI 000000" button opens the full list (`src/partials/hall-of-fame.html`).
- Settings and all other public UI offer no Hall of Fame reset control. Clearing browser storage cannot remove server entries.
- Escape closes the list first. Typing in the name field never triggers game keys; Enter submits.

## Online behaviour

`<meta name="hall-of-fame-api">` in `src/index.html` is filled from the build (`@@VAR(HALL_OF_FAME_API)@@`) and is empty by default. To enable it for this game only, build with `HALL_OF_FAME_API_HEUSI_ROLLERSKATE=https://example.com/leaderboard/heusi-rollerskate`. The backend is not part of this repository and must not share its list or token secret with the skateboard game.

Boot and every return to the menu `GET <api>` for `{entries:[...]}` (6 s timeout). Success updates the in-memory list and displays “Online · alle Spieler.” A failed GET retains the last fetched list for the current page only and displays “Online · zurzeit nicht erreichbar.” A fresh offline page has no scores.

Every 90-second session start POSTs `<api>/run` for `{token}` independently of the list fetch. Submission waits for a pending token and ignores late responses from older runs. The backend should accept each token once, between 20 seconds and 30 minutes after issue, cap `bestAir` at 12 m and `challenges` at 80, and reject `challenges` above `landed`. Vol. 2's timed pump can raise the speed ceiling above the value used to set that air limit. See [SCORING.md](SCORING.md).

`POST <api>` with `{token,name,score,bestAir,bestCombo,landed,bails,challenges,client}` returns `{id,rank,entries}` or `{error}` (`token_too_young`, `token_expired`, `token_invalid`, `token_used`, `rate_limited`, `invalid`, `score_implausible`). Success displays the server rank and list. Any rejection or connection failure retains the run/name form with an error for retry; it never claims a local save. Missing or expired tokens require a new run. Free ride and Tape Run never request tokens or submit. Duplicate nicknames and multiple top-ten runs by one player are allowed.

## Tests

`tests/check-hall-of-fame.js`, run by `tools/test_heusi_rollerskate.py`, verifies the offline default, legacy-key cleanup, preference preservation, absence of local scores/identifiers, ranking/podium, reusable nicknames, storage-blocking browsers, server list adoption, free-ride exclusion, missing tokens, startup races, retries and offline feedback with mocked fetch. `check-controls.js` covers Tape Run exclusion.
