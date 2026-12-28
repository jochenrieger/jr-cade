# jr-cade

An open-source HTML5 browser game arcade. Every game compiles with Python's standard library alone into a single self-contained, offline-ready HTML file with embedded assets, fonts, and Web Audio synthesis — zero runtime dependencies, zero CDN calls.

> **A quick note before you drop in:** I'm a passionate developer and AI engineer — and an equally passionate rollerskater — not a professional game developer. `jr-cade` is a personal playground where I bring those two worlds together and experiment with what's possible when building small, fun browser games with AI, purely for the joy of tinkering and without any expectation of shipping studio-grade games. Grab your keyboard (or thumbs) and have fun!

Live arcade (GitHub Pages): **https://jochenrieger.github.io/jr-cade/**

## Heusenstamm Sessions

Where the arcade started: the real ramp at the Heusenstamm skatepark, with skateboards, quad skates, BMX, two comic sessions and a physics-first comic sequel on quad skates. German interface, except Heusi Rollerskate 2 (English). Made for [Heusenstamm Enthusiasten](https://www.heusenstamm-enthusiasten.de/).

| Episode | Game | Style | Docs |
| --- | --- | --- | --- |
| 01 | **Heusi Skateboard** | 3D skateboard vert from Georgeo's skateshop: flips, handplants, coping grinds, knee-pad slides, 8-bit soundtrack | [README](games/heusi-half-pipe/README.md) · [Physics](games/heusi-half-pipe/docs/PHYSICS.md) |
| 02 | **Heusi Rollerskate** | Quad skates on the same vert with jr.doing: four-clip Tape Run, Inverts, Death Drops, toe-stop stalls, 80s synthpop | [README](games/heusi-rollerskate/README.md) · [Physics](games/heusi-rollerskate/docs/PHYSICS.md) |
| 03 | **Heusenstamm BMX** | BMX on the measured mini ramp: articulated rigid-body bike (Rapier), tabletops, barspins, tailwhips | [README](games/heusi-bmx/README.md) · [Physics](games/heusi-bmx/docs/PHYSICS.md) |
| 04 | **Heusi Königssturz** | Inked-comic boss fight on the vert: tricks load the hits that knock a pomegranate king off his chain, and every run ends as a comic page | [README](games/heusi-koenigssturz/README.md) · [Physics](games/heusi-koenigssturz/docs/PHYSICS.md) |
| 05 | **Heusi Flow** | Comic vert trick session with real pump rhythm, coping grinds, same-wall airs and ranked lines | [README](games/heusi-flow/README.md) · [Physics](games/heusi-flow/docs/PHYSICS.md) |
| 06 | **Heusi Rollerskate 2** | Inked comic vert on quad skates with real pump physics: coping grinds, slides and handplants, hold-to-turn spins and flips with honest landings, a 90-second run that ends as a comic cover | [README](games/heusi-rollerskate-2/README.md) · [Physics](games/heusi-rollerskate-2/docs/PHYSICS.md) |

## The Juno Trilogy

| Episode | Game | Style | Docs |
| --- | --- | --- | --- |
| 01 | **squirrroll** | 3D rooftop vert halfpipe, live layered 97.3 FM pirate-radio synth mix, bakery rabbit across the alley | [README](games/squirrroll/README.md) · [Physics](games/squirrroll/docs/PHYSICS.md) |
| 02 | **Acorn Overdrive** | 3D coastal arcade halfpipe at Cape Coral, rounded quad-skate visuals, Surf Bar rabbit | [README](games/acorn-overdrive/README.md) · [Physics](games/acorn-overdrive/docs/PHYSICS.md) |
| 03 | **Acorn Overdrive · Neon Trails** | 2D long-exposure night canvas where Juno's skates, lamp, and tail paint a photo | [README](games/acorn-neon/README.md) · [Physics](games/acorn-neon/docs/PHYSICS.md) |

## Juno Overtime

| Episode | Game | Style | Docs |
| --- | --- | --- | --- |
| 01 | **Acorn Overdrive · Neon Apex** | Chase-camera night racer on a 2D canvas: pump the berms for speed, ride the rivals' light trails, keep the long-exposure photo of the race | [README](games/acorn-apex/README.md) · [Physics](games/acorn-apex/docs/PHYSICS.md) |
| 02 | **Acorn Overdrive · Afterglow** | 3D synthwave racer with five rivals, charged carves, three circuits and a gold racing line drawn by your previous lap | [README](games/acorn-afterglow/README.md) · [Physics](games/acorn-afterglow/docs/PHYSICS.md) |
| 03 | **Acorn Overdrive · Flashpoint** | 200 km/h apex racer on a 2D canvas: graded pumps climb four speed tiers, an Ace rival, medals with a ghost, a daily run, a gear locker and a photo with a star for every Perfect | [README](games/acorn-flashpoint/README.md) · [Physics](games/acorn-flashpoint/docs/PHYSICS.md) |

## Quick Start

Requires **Python 3.10+** (standard library only) and **Node.js** (for syntax & simulation tests).

```bash
# Build the arcade lobby and all single-file games into dist/
python3 tools/build.py

# Preview locally at http://127.0.0.1:8091/
python3 tools/serve.py
```

### Build Options

- Build a single game (while keeping the full `dist/` site intact):
  ```bash
  python3 tools/build.py squirrroll
  ```
- Package standalone `.zip` builds ready for **itch.io** HTML5 upload (`dist/itch/<id>.zip`):
  ```bash
  python3 tools/build.py --clean --itch
  ```
- Override canonical / OpenGraph base URL (or set `SITE_URL`):
  ```bash
  python3 tools/build.py --site-url https://example.com/arcade
  ```
- Optional self-hosted leaderboard backend (empty/offline by default). `acorn-neon`, `heusi-half-pipe` and `heusi-rollerskate` each expect their own endpoint, so set it per game:
  ```bash
  HALL_OF_FAME_API_ACORN_NEON=https://example.com/leaderboard/acorn-neon python3 tools/build.py
  ```

### GitHub Pages Deployment

For a fresh repository or fork, enable GitHub Pages under **Settings → Pages → Source → GitHub Actions**. Every push to `main` builds `dist/` using the repository's Pages URL and deploys it automatically via [.github/workflows/pages.yml](.github/workflows/pages.yml).

## Verification & Tests

```bash
# Schema, build freshness, JS syntax, OG share cards, local links, and hygiene
python3 tools/check.py

# Deterministic physics and simulation suites (Node.js)
node games/acorn-neon/tests/sim.test.cjs
node games/acorn-apex/tests/sim.test.cjs
node games/acorn-afterglow/tests/sim.test.cjs
node games/acorn-flashpoint/tests/sim.test.cjs
node games/heusi-koenigssturz/tests/sim.test.cjs
node games/heusi-flow/tests/sim.test.cjs
node games/heusi-rollerskate-2/tests/sim.test.cjs

# Full headless browser test suites (requires agent-browser + Chromium)
python3 tools/test_squirrroll.py
python3 tools/test_acorn_overdrive.py
python3 tools/test_acorn_neon.py
python3 tools/test_acorn_apex.py
python3 tools/test_acorn_flashpoint.py
python3 tools/test_heusi_half_pipe.py
python3 tools/test_heusi_rollerskate.py
python3 tools/test_heusi_rollerskate_2.py
python3 tools/test_heusi_koenigssturz.py
python3 tools/test_heusi_flow.py
python3 tools/test_heusi_bmx.py   # add --node-only for the physics suite without a browser
```

## Repository Layout

```text
jr-cade/
├── games.json          # Extensible catalog of series and standalone games
├── site/               # Arcade lobby HTML template and stylesheet
├── games/<id>/         # Self-contained game source, assets, docs, and tests
│   ├── game.json       # Build template and release assets
│   ├── src/            # HTML/CSS/JS source (uses @@TEXT(...)@@, @@DATA(...)@@, @@VAR(...)@@)
│   ├── assets/         # Covers, SVGs, share cards, fonts, bundled vendor libs
│   ├── docs/           # Contracts per topic; PHYSICS.md first, the game README lists the rest
│   └── tests/          # Automated browser and/or Node test suites
├── tools/              # Zero-dependency Python build, check, preview, and test scripts
├── AGENTS.md           # Short working rules for coding agents (CLAUDE.md links to it)
└── .github/workflows/  # CI verification and GitHub Pages deployment
```

## Adding a New Game or Series

1. Create `games/<slug>/` with `game.json`, `src/index.html`, `assets/`, and `README.md`.
2. Use `@@TEXT(path)@@` to inline source files, `@@DATA(mime|path)@@` to inline binary assets as data URIs, and `@@VAR(...)@@` (`SITE_NAME`, `SITE_URL`, `GAME_URL`, `OG_IMAGE_URL`, `ARCADE_HOME`, `HALL_OF_FAME_API`) for host-independent metadata.
3. Add an entry to `games.json` — assign `"series": "<series-id>"` to place it inside a series (optionally adding a new object to `"series"`, which may carry a `"link": {"label", "url"}` shown under its description), or set `"series": null` for a standalone game.
4. Run `python3 tools/build.py --clean --itch && python3 tools/check.py`.

## Licensing

- Project code and original game assets are released under the [MIT License](LICENSE).
- Embedded third-party assets retain their original licenses inside each game's HTML bundle:
  - **Three.js** (`games/*/assets/vendor/three.min.js`): MIT License.
  - **Rapier** (`games/heusi-bmx/assets/vendor/rapier.min.js`): Apache License 2.0.
  - **Anton**, **Space Grotesk**, and **Press Start 2P** fonts: SIL Open Font License 1.1.
- The Heusenstamm Sessions splash screens show pixel-art portraits and names of real people. They are part of those games, not reusable assets: please do not reuse the likenesses outside this project.
