# Hall of Fame

The top ten 90-second runs. The arcade build ships without a leaderboard backend, so the list is device-local by default; a build configured with an API switches to a shared online list and keeps the local list as fallback. Free ride can view the list.

## Rules

- Only the 90-second run with a positive score can enter. Ending a run early via "Session beenden" still counts.
- A run qualifies when fewer than ten entries exist or its score beats the tenth. Ties keep the older entry ahead.
- "★ NEUER REKORD" means the session score beat the current top entry before it was added.
- Skipping the name, starting another run or returning to the menu stores nothing.
- Names are 1 to 20 characters: letters, digits, space, period, hyphen, underscore. Displayed uppercase; written to the DOM through `textContent` only.
- Menu HI is the top entry. The former single best key is no longer written.

## Storage

```
heusi-half-pipe-hall-of-fame-v1   {"v":1,"entries":[{id,client,name,score,mode,date,bestAir,bestCombo,landed,bails,challenges}],"remote":true}
heusi-half-pipe-player-name       last submitted name (prefill)
heusi-half-pipe-client-id         random id per browser profile, sent with online submissions
heusi-half-pipe-camera            last camera index 0–4 (see CONTROLS.md)
heusi-half-pipe-atmosphere        last atmosphere: sunset, night or day
```

Reads and writes never throw. The online cache includes `remote: true`. A device-local save omits that field. A failed write keeps the entry in memory and shows "Konnte nicht speichern." Malformed data is treated as an empty list. Keys are prefixed because all arcade games share one origin.

## UI

- Approved podium styling: ranks 1–3 use lime position, name and score text on the existing dark backgrounds across the board, full list and results preview. Ranks 4–10 use the same muted grey-green for position, name and score. Rank 1 also carries a drawn trophy. Podium styling follows the actual rank, not the displayed row position. A newly submitted run keeps a separate pale outline.

- Results: entry block with rank, name form and "Ohne Eintrag weiter"; outcome line; compact top-five preview with the new row highlighted; "Ganze Hall of Fame" link.
- Menu, desktop: a pinned top-5 board (`#hallBoard`) between the heading and the shop controls. `layoutHallBoard()` measures the speech bubble and the controls on resize and when the menu opens: the board sits beside the bubble when at least 280 px are free, otherwise below it; it switches to a three-row compact variant when the five rows would touch the controls, and hides when even that does not fit. While the board is visible the small HI button is hidden. This is presentation only.
- Menu, phones and small windows: "HALL OF FAME · HI 000000" button opens the full list (`src/partials/hall-of-fame.html`).
- Settings: "Hall of Fame zurücksetzen" needs a second click within four seconds.
- Escape closes the list first. Typing in the name field never triggers game keys; Enter submits.

## Online list

`<meta name="hall-of-fame-api">` in `src/index.html` is filled from the build (`@@VAR(HALL_OF_FAME_API)@@`). It is empty by default, which disables every request. To enable it for this game only, build with `HALL_OF_FAME_API_HEUSI_HALF_PIPE=https://example.com/leaderboard/heusi-half-pipe` (the global `--hall-of-fame-api` would point every game at the same list). The backend is not part of this repository; the client expects:

- `GET <api>` returns `{entries:[...]}`. Boot and every return to the menu fetch it (6 s timeout). Success switches to online mode: the server list replaces the local one and is cached in the localStorage key; the modal says "Online · alle Spieler", the board eyebrow gets "· ONLINE", and the settings reset is hidden. Failure leaves the local mode.
- `POST <api>/run` returns `{token}`. Every 90-second session start requests one, independently of the list fetch. Submission waits for an outstanding token request and ignores late responses from older runs. The backend should accept each token once, between 20 seconds and 30 minutes after issue.
- `POST <api>` with `{token,name,score,bestAir,bestCombo,landed,bails,challenges,client}` returns `{id,rank,entries}` or `{error}` with one of `token_too_young`, `token_expired`, `token_invalid`, `token_used`, `rate_limited`, `invalid`, `score_implausible`. The button shows "SENDET…", then the game renders the server's list and rank. A rejection shows a reason, keeps the name and run available for retry, and does not claim the score was saved. Missing tokens in online mode are reported as an error. If both list and token are unavailable, local saving explicitly says it is not an online entry.
- Score guards for a backend are in [SCORING.md](SCORING.md). Air heights reach about 11.24 m (14.85 m/s maximum takeoff), so cap `bestAir` no lower than 12 m.
- Free ride never posts.

## Tests

`tests/check-hall-of-fame.js` runs in `tools/test_heusi_half_pipe.py`: qualification, cap, sorting, ties, sanitization, free-ride exclusion, entry and skip flow, prefill, full-list gap note, storage failure, modal and reset, and the online mode against a mocked fetch (sync, run token, submit body, server list adoption, rejected submission retaining the run for retry, startup/token races, missing-token feedback, offline keeping the list). It clears its own keys before and after.
