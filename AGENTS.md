# jr-cade agent guide

A public arcade of independent single-file HTML5 games. [README.md](README.md) covers layout, build options and how to add a game; this file holds the working rules.

## Where to read

1. `games/<id>/README.md`: what the game is and which contract doc covers which area.
2. `games/<id>/docs/PHYSICS.md` before any gameplay change; the other docs in that folder only for the area you touch.
3. Optional local-only project docs (`private/STATUS.md` and `private/README.md`, gitignored in the primary checkout): read when asked about project status, backlog, future plans or release strategy. Follow `private/README.md` for private notes; never commit or leak anything from `private/` into tracked files, and never delete `private/`.
4. Nothing else is required reading. Do not load another game's docs for context.

## Rules

- Edit `games/<id>/src/`, assets, docs and tests. `src/index.html` is a build template (`@@TEXT`, `@@DATA`, `@@VAR` tokens). `dist/` is generated and ignored; never patch it.
- Games are independent, also within a series and when they share ancestry (Heusi Skateboard / Heusi Rollerskate, squirrroll / Acorn Overdrive). Never sync constants, controls, art or fixes between games unless asked.
- Builds stay deterministic and offline: Python standard library only, no downloads, no CDN or runtime network calls. Leaderboards are optional and empty by default.
- Simulation owns positions, velocities, score and timers. Rendering only consumes state.
- Keep controls, help text, HUD, touch buttons, tests and the contract doc in sync in the same change.
- Keep each game's language (the Heusenstamm Sessions are German except the English Heusi Rollerskate 2, the Juno games English), embedded license notices, and the names and likenesses on the Heusenstamm splash screens.
- Privacy: this repository is public. No local paths, private hosts or server paths, credentials, or source photos of people. `tools/check.py` enforces part of this; the rest is on you.
- Docs describe the current contract, not history. No changelogs, plans or status files; put the reason for a change in the commit message.

## Verify

```sh
python3 tools/build.py --clean --itch && python3 tools/check.py   # always
python3 tools/test_<game>.py                                      # browser suite of the game you changed
```

Browser suites need `agent-browser` with Chromium. They run muted, serve `dist/` on an ephemeral port and close their own browser. Passing suites do not verify appearance: for UI changes also look at 1728 × 995 and 390 × 844. Put screenshots and logs in ignored `artifacts/`.

## Git

A push to `main` deploys the arcade to GitHub Pages. Work on a branch and commit verified changes there; push, merge to `main`, or open a pull request only when asked.
