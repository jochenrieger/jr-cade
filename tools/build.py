#!/usr/bin/env python3
"""Build the jr-cade static arcade site, single-file HTML games, and optional itch.io zips. Stdlib only."""
from pathlib import Path
from urllib.parse import urlsplit
import argparse
import base64
import hashlib
import html
import json
import os
import re
import shutil
import subprocess
import zipfile

ROOT = Path(__file__).resolve().parents[1]
TOKEN = re.compile(r'@@(TEXT|DATA|VAR|RAW)\(([^)]+)\)@@')
SLUG_RE = re.compile(r'^[a-z0-9]+(?:-[a-z0-9]+)*$')


def load_catalog():
    return json.loads((ROOT / 'games.json').read_text(encoding='utf-8'))


def load_game_config(entry):
    folder = (ROOT / entry['directory']).resolve()
    if not folder.is_relative_to(ROOT.resolve()):
        raise ValueError(f'Game directory escapes repository: {entry["directory"]}')
    return folder, json.loads((folder / 'game.json').read_text(encoding='utf-8'))


def validate_site_url(url):
    parsed = urlsplit(url)
    if parsed.scheme not in ('http', 'https') or not parsed.netloc or parsed.query or parsed.fragment:
        raise ValueError(
            f'Invalid site URL {url!r}: expected an absolute http(s) URL without query or fragment'
        )
    return url.rstrip('/')


def resolve_site_config(catalog, site_url=None, site_name=None, hall_of_fame_api=None):
    site = catalog['site']
    raw_url = (site_url if site_url is not None else os.environ.get('SITE_URL', site['url'])).strip()
    url = validate_site_url(raw_url)
    name = (site_name if site_name is not None else os.environ.get('SITE_NAME', site['name'])).strip()
    if not name:
        raise ValueError('Site name must not be empty')
    api = (
        hall_of_fame_api
        if hall_of_fame_api is not None
        else os.environ.get('HALL_OF_FAME_API', '')
    ).strip().rstrip('/')
    return {
        'url': url,
        'name': name,
        'title': site['title'],
        'tagline': site['tagline'],
        'repo': site['repo'],
        'hall_of_fame_api': api,
    }


def project_license_comment():
    license_text = (ROOT / 'LICENSE').read_text(encoding='utf-8').strip().replace('--', '- -')
    return f'<!-- jr-cade project license\n{license_text}\n-->'


def inject_project_license(html_text):
    comment = project_license_comment()
    marker = '</body>'
    if marker in html_text:
        head, tail = html_text.rsplit(marker, 1)
        return f'{head}\n{comment}\n{marker}{tail}'
    return f'{html_text}\n{comment}\n'


def expand_template(base_dir, template_rel, variables, raw_tokens=None):
    base_resolved = base_dir.resolve()
    raw_tokens = raw_tokens or {}

    def read_text(rel_path, stack=()):
        resolved = (base_dir / rel_path).resolve()
        if not resolved.is_relative_to(base_resolved):
            raise ValueError(f'Include escapes folder: {rel_path}')
        if resolved in stack:
            raise ValueError(f'Cyclic include: {rel_path}')

        def replace(match):
            kind, value = match.groups()
            if kind == 'TEXT':
                return read_text(value, stack + (resolved,))
            if kind == 'DATA':
                mime, asset = value.split('|', 1)
                target = (base_dir / asset).resolve()
                if not target.is_relative_to(base_resolved):
                    raise ValueError(f'Asset escapes folder: {asset}')
                return 'data:' + mime + ';base64,' + base64.b64encode(target.read_bytes()).decode('ascii')
            if kind == 'VAR':
                if value not in variables:
                    raise KeyError(f'Unknown template variable: {value}')
                return html.escape(str(variables[value]), quote=True)
            if kind == 'RAW':
                if value not in raw_tokens:
                    raise KeyError(f'Unknown raw template token: {value}')
                return str(raw_tokens[value])
            raise ValueError(f'Unknown token kind: {kind}')

        return TOKEN.sub(replace, resolved.read_text(encoding='utf-8'))

    return inject_project_license(read_text(template_rel)).encode('utf-8')


def game_variables(entry, config, site_cfg, standalone=False):
    game_id = entry['id']
    og_name = Path(entry['og_image']).name if entry.get('og_image') else ''
    if not og_name and config.get('release_assets'):
        og_name = config['release_assets'][0]['filename']
    per_game_env = f"HALL_OF_FAME_API_{game_id.upper().replace('-', '_')}"
    hof_api = '' if standalone else os.environ.get(per_game_env, site_cfg['hall_of_fame_api']).strip().rstrip('/')
    game_url = f"{site_cfg['url']}/games/{game_id}/"
    og_url = f"{site_cfg['url']}/games/{game_id}/{og_name}" if og_name else ''
    return {
        'SITE_NAME': site_cfg['name'],
        'SITE_URL': site_cfg['url'],
        'GAME_URL': game_url,
        'OG_IMAGE_URL': og_url,
        'HALL_OF_FAME_API': hof_api,
        'ARCADE_HOME': '' if standalone else '../../index.html',
    }


def render_game(entry, site_cfg, standalone=False, folder=None, config=None):
    if folder is None or config is None:
        folder, config = load_game_config(entry)
    variables = game_variables(entry, config, site_cfg, standalone=standalone)
    return expand_template(folder, config['template'], variables)


def cover_dist_name(entry):
    suffix = Path(entry['cover']).suffix.lower()
    return f"{entry['id']}{suffix}"


def render_game_card(entry):
    game_id = html.escape(entry['id'], quote=True)
    title = html.escape(entry['title'])
    tagline = html.escape(entry['tagline'])
    badge = html.escape(entry.get('badge', 'HTML5'))
    accent = html.escape(entry.get('accent', '#ffb45f'), quote=True)
    cover = html.escape(f"assets/covers/{cover_dist_name(entry)}", quote=True)
    ep_html = ''
    if entry.get('episode') is not None:
        ep_html = f'<span class="pill ep">EP {int(entry["episode"]):02d}</span>'
    return (
        f'        <article class="card" style="--accent:{accent}">\n'
        f'          <div class="card-media">\n'
        f'            <img src="{cover}" alt="{title} cover art" loading="lazy">\n'
        f'            <div class="card-pills">{ep_html}<span class="pill">{badge}</span></div>\n'
        f'          </div>\n'
        f'          <div class="card-body">\n'
        f'            <h3>{title}</h3>\n'
        f'            <p>{tagline}</p>\n'
        f'            <a class="play-btn" href="games/{game_id}/" aria-label="Play {title}"><span>Play</span><span aria-hidden="true">→</span></a>\n'
        f'          </div>\n'
        f'        </article>'
    )


def render_catalog_html(catalog):
    games = catalog['games']
    sections = []
    assigned = set()

    for series in catalog.get('series', []):
        sid = series['id']
        members = [g for g in games if g.get('series') == sid]
        if not members:
            continue
        # Newest episode first, so a series always opens with its latest game.
        members.sort(key=lambda g: (g.get('episode') is None, -(g.get('episode') or 0), g['title'].lower()))
        assigned.update(g['id'] for g in members)
        count_label = '1 game' if len(members) == 1 else f'{len(members)} games'
        cards = '\n'.join(render_game_card(g) for g in members)
        subtitle = series.get('description') or series.get('subtitle') or ''
        desc_html = f'\n          <p class="series-desc">{html.escape(subtitle)}</p>' if subtitle else ''
        link = series.get('link')
        if link:
            desc_html += (
                f'\n          <p class="series-link"><a href="{html.escape(link["url"], quote=True)}" '
                f'target="_blank" rel="noopener noreferrer">{html.escape(link["label"])} ↗</a></p>'
            )
        sections.append(
            f'    <section class="series" aria-labelledby="series-{html.escape(sid, quote=True)}">\n'
            f'      <div class="series-head">\n'
            f'        <div>\n'
            f'          <p class="eyebrow">Series</p>\n'
            f'          <h2 id="series-{html.escape(sid, quote=True)}">{html.escape(series["title"])}</h2>{desc_html}\n'
            f'        </div>\n'
            f'        <span class="series-count">{count_label}</span>\n'
            f'      </div>\n'
            f'      <div class="grid">\n'
            f'{cards}\n'
            f'      </div>\n'
            f'    </section>'
        )

    standalone = [g for g in games if g['id'] not in assigned]
    if standalone:
        count_label = '1 game' if len(standalone) == 1 else f'{len(standalone)} games'
        cards = '\n'.join(render_game_card(g) for g in standalone)
        sections.append(
            '    <section class="series" aria-labelledby="series-standalone">\n'
            '      <div class="series-head">\n'
            '        <div>\n'
            '          <p class="eyebrow">Standalone</p>\n'
            '          <h2 id="series-standalone">Single Editions</h2>\n'
            '        </div>\n'
            f'        <span class="series-count">{count_label}</span>\n'
            '      </div>\n'
            '      <div class="grid">\n'
            f'{cards}\n'
            '      </div>\n'
            '    </section>'
        )

    return '\n'.join(sections)


def render_lobby(catalog, site_cfg):
    site = catalog['site']
    og_name = Path(site['og_image']).name
    variables = {
        'SITE_NAME': site_cfg['name'],
        'SITE_TITLE': site_cfg['title'],
        'SITE_TAGLINE': site_cfg['tagline'],
        'SITE_URL': site_cfg['url'],
        'REPO_URL': site_cfg['repo'],
        'SITE_OG_IMAGE': f"{site_cfg['url']}/{og_name}",
        'SITE_OG_IMAGE_ALT': site.get('og_image_alt', site_cfg['title']),
    }
    return expand_template(ROOT, 'site/index.html', variables, raw_tokens={'CATALOG': render_catalog_html(catalog)})


def write_itch_zip(zip_path, html_bytes):
    zip_path.parent.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(zip_path, 'w', compression=zipfile.ZIP_DEFLATED, compresslevel=9) as zf:
        info = zipfile.ZipInfo('index.html', date_time=(2026, 1, 1, 0, 0, 0))
        info.compress_type = zipfile.ZIP_DEFLATED
        info.external_attr = 0o644 << 16
        zf.writestr(info, html_bytes)


def git_revision():
    try:
        rev = subprocess.check_output(['git', 'rev-parse', 'HEAD'], cwd=ROOT, text=True, stderr=subprocess.DEVNULL).strip()
        dirty = bool(subprocess.check_output(['git', 'status', '--porcelain'], cwd=ROOT, text=True, stderr=subprocess.DEVNULL).strip())
        return rev, dirty
    except (subprocess.CalledProcessError, FileNotFoundError):
        return None, None


def build(selected=None, site_url=None, site_name=None, hall_of_fame_api=None, itch=False, clean=False):
    catalog = load_catalog()
    site_cfg = resolve_site_config(catalog, site_url=site_url, site_name=site_name, hall_of_fame_api=hall_of_fame_api)
    games = catalog['games']
    game_ids = {g['id'] for g in games}
    if selected and selected not in game_ids:
        raise ValueError('Unknown game: ' + selected + '. Choose from: ' + ', '.join(sorted(game_ids)))

    dist = ROOT / 'dist'
    if clean and dist.exists():
        shutil.rmtree(dist)
    dist.mkdir(parents=True, exist_ok=True)
    (dist / '.nojekyll').write_text('', encoding='utf-8')

    # Always remove stale itch.io bundles before (re)building so dist/itch/ matches manifest.json
    itch_dir = dist / 'itch'
    if itch_dir.exists():
        shutil.rmtree(itch_dir)

    # Lobby HTML + covers
    covers_dir = dist / 'assets' / 'covers'
    covers_dir.mkdir(parents=True, exist_ok=True)
    lobby_bytes = render_lobby(catalog, site_cfg)
    (dist / 'index.html').write_bytes(lobby_bytes)

    manifest_games = []
    manifest_assets = []
    manifest_itch = []

    # Copy lobby OG share card into dist root
    site_og_src = (ROOT / catalog['site']['og_image']).resolve()
    if not site_og_src.is_relative_to(ROOT.resolve()):
        raise ValueError(f'Site OG image escapes repository: {catalog["site"]["og_image"]}')
    site_og_dest = dist / site_og_src.name
    site_og_bytes = site_og_src.read_bytes()
    site_og_dest.write_bytes(site_og_bytes)
    manifest_assets.append({
        'game': 'site',
        'kind': 'site_og_image',
        'path': str(site_og_dest.relative_to(dist)),
        'source': str(site_og_src.relative_to(ROOT)),
        'sha256': hashlib.sha256(site_og_bytes).hexdigest(),
        'bytes': len(site_og_bytes),
    })

    for entry in games:
        gid = entry['id']
        if not SLUG_RE.match(gid):
            raise ValueError(f'Invalid game id: {gid}')
        folder, config = load_game_config(entry)

        # Copy lobby cover art
        cover_src = (folder / entry['cover']).resolve()
        if not cover_src.is_relative_to(folder):
            raise ValueError(f'Cover escapes game folder: {entry["cover"]}')
        cover_dest = covers_dir / cover_dist_name(entry)
        cover_bytes = cover_src.read_bytes()
        cover_dest.write_bytes(cover_bytes)
        manifest_assets.append({
            'game': gid,
            'kind': 'cover',
            'path': str(cover_dest.relative_to(dist)),
            'source': str(cover_src.relative_to(ROOT)),
            'sha256': hashlib.sha256(cover_bytes).hexdigest(),
            'bytes': len(cover_bytes),
        })

        # Always render all game bundles so dist/ never mixes site configurations
        game_dist = dist / 'games' / gid
        game_dist.mkdir(parents=True, exist_ok=True)
        out_html = game_dist / 'index.html'
        html_bytes = render_game(entry, site_cfg, standalone=False, folder=folder, config=config)
        out_html.write_bytes(html_bytes)
        if selected is None or selected == gid:
            print('Built', out_html.relative_to(ROOT))

        manifest_games.append({
            'id': gid,
            'path': str(out_html.relative_to(dist)),
            'sha256': hashlib.sha256(html_bytes).hexdigest(),
            'bytes': len(html_bytes),
        })

        # Copy release assets (e.g. OG share cards) alongside the game
        for asset in config.get('release_assets', []):
            source = (folder / asset['source']).resolve()
            filename = asset['filename']
            if not source.is_relative_to(folder) or Path(filename).name != filename:
                raise ValueError(f'Release asset must stay inside its game folder and use a plain filename: {asset}')
            asset_bytes = source.read_bytes()
            dest = game_dist / filename
            dest.write_bytes(asset_bytes)
            manifest_assets.append({
                'game': gid,
                'kind': 'release_asset',
                'path': str(dest.relative_to(dist)),
                'source': str(source.relative_to(ROOT)),
                'sha256': hashlib.sha256(asset_bytes).hexdigest(),
                'bytes': len(asset_bytes),
            })

        # Optional itch.io standalone zip build
        if itch and (selected is None or selected == gid):
            standalone_bytes = render_game(entry, site_cfg, standalone=True, folder=folder, config=config)
            zip_path = itch_dir / f'{gid}.zip'
            write_itch_zip(zip_path, standalone_bytes)
            zip_bytes = zip_path.read_bytes()
            manifest_itch.append({
                'game': gid,
                'path': str(zip_path.relative_to(dist)),
                'sha256': hashlib.sha256(zip_bytes).hexdigest(),
                'bytes': len(zip_bytes),
            })
            print('Packaged', zip_path.relative_to(ROOT))

    revision, dirty = git_revision()
    manifest = {
        'site_url': site_cfg['url'],
        'site_name': site_cfg['name'],
        'hall_of_fame_api': site_cfg['hall_of_fame_api'],
        'source_revision': revision,
        'source_dirty': dirty,
        'lobby': {
            'path': 'index.html',
            'sha256': hashlib.sha256(lobby_bytes).hexdigest(),
            'bytes': len(lobby_bytes),
        },
        'games': manifest_games,
        'assets': manifest_assets,
        'itch': manifest_itch,
    }
    (dist / 'manifest.json').write_text(json.dumps(manifest, indent=2) + '\n', encoding='utf-8')
    print('Built lobby and manifest in', dist.relative_to(ROOT))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('game', nargs='?', help='Focus output / --itch packaging on one game while keeping dist/ consistent')
    parser.add_argument('--site-url', default=None, help='Override canonical/OG base URL (or set SITE_URL)')
    parser.add_argument('--site-name', default=None, help='Override site display name (or set SITE_NAME)')
    parser.add_argument('--hall-of-fame-api', default=None, help='Optional Hall of Fame API base URL (default: empty/offline)')
    parser.add_argument('--itch', action='store_true', help='Also create standalone itch.io .zip bundles in dist/itch/')
    parser.add_argument('--clean', action='store_true', help='Remove dist/ before building')
    args = parser.parse_args()
    build(
        selected=args.game,
        site_url=args.site_url,
        site_name=args.site_name,
        hall_of_fame_api=args.hall_of_fame_api,
        itch=args.itch,
        clean=args.clean,
    )


if __name__ == '__main__':
    main()
