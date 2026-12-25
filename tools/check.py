#!/usr/bin/env python3
"""Verify games.json schema, dist/ freshness, JS syntax, OG metadata, Markdown links, licenses, and hygiene."""
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import unquote, urlsplit
import argparse
import hashlib
import json
import re
import shutil
import struct
import subprocess
import zipfile

from build import (
    ROOT,
    SLUG_RE,
    load_catalog,
    load_game_config,
    render_game,
    render_lobby,
    resolve_site_config,
    validate_site_url,
)

UNEXPANDED_TOKENS = (b'@@TEXT(', b'@@DATA(', b'@@VAR(', b'@@RAW(')
HEX_COLOR_RE = re.compile(r'^#[0-9a-fA-F]{6}$')
FORBIDDEN_PATTERNS = [
    # The Heusenstamm Enthusiasten homepage is promoted on purpose; deep links are stale prototype URLs.
    ('prototype site deep link', re.compile(r'heusenstamm-enthusiasten\.de/[^\s"\'<>)`]', re.IGNORECASE)),
    ('private server path', re.compile(r'/var/www/|HEUSI_DATA_DIR')),
    ('hardcoded VPS leaderboard path', re.compile(r'/api/hall-of-fame/')),
    ('personal macOS home path', re.compile(r'/Users/[a-zA-Z0-9._-]+/')),
    ('source prototype repo name', re.compile(r'astra-test')),
    ('internal cag workflow command', re.compile(r'\./cag\b')),
]


class HeadParser(HTMLParser):
    def __init__(self):
        super().__init__()
        self.meta = {}
        self.canonical = None

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag == 'meta':
            key = a.get('property', a.get('name'))
            if key:
                assert key not in self.meta, f'Duplicate metadata tag: {key}'
                self.meta[key] = a.get('content', '')
        elif tag == 'link' and a.get('rel') == 'canonical':
            self.canonical = a.get('href')


def jpeg_size(data):
    assert data[:2] == b'\xff\xd8', 'Expected JPEG data'
    i = 2
    while i < len(data):
        assert data[i] == 0xFF, 'Invalid JPEG marker'
        while data[i] == 0xFF:
            i += 1
        marker = data[i]
        i += 1
        if marker in (0xD8, 0xD9):
            continue
        length = int.from_bytes(data[i:i + 2], 'big')
        if marker in (0xC0, 0xC1, 0xC2):
            height, width = struct.unpack('>HH', data[i + 3:i + 7])
            return width, height
        i += length
    raise AssertionError('No JPEG SOF size marker found')


def check_schema(catalog):
    site = catalog.get('site')
    assert isinstance(site, dict), 'games.json: missing site object'
    for key in ('name', 'title', 'tagline', 'url', 'repo', 'og_image'):
        assert isinstance(site.get(key), str) and site[key].strip(), f'games.json: missing site.{key}'
    assert (ROOT / site['og_image']).is_file(), f'games.json: missing site.og_image {site["og_image"]}'
    validate_site_url(site['url'])
    assert site['url'].startswith('https://'), 'games.json: site.url must use https://'

    series_ids = set()
    for series in catalog.get('series', []):
        sid = series.get('id')
        assert isinstance(sid, str) and SLUG_RE.match(sid), f'Invalid series id: {sid}'
        assert sid not in series_ids, f'Duplicate series id: {sid}'
        series_ids.add(sid)
        assert isinstance(series.get('title'), str) and series['title'].strip(), f'Missing title on series {sid}'
        link = series.get('link')
        if link is not None:
            assert isinstance(link.get('label'), str) and link['label'].strip(), f'Missing link.label on series {sid}'
            assert validate_site_url(link.get('url', '')).startswith('https://'), f'Series {sid} link must use https://'

    games = catalog.get('games')
    assert isinstance(games, list) and games, 'games.json: games must be a non-empty list'
    game_ids = set()
    for entry in games:
        gid = entry.get('id')
        assert isinstance(gid, str) and SLUG_RE.match(gid), f'Invalid game id: {gid}'
        assert gid not in game_ids, f'Duplicate game id: {gid}'
        game_ids.add(gid)
        for key in ('title', 'tagline', 'directory', 'cover', 'og_image'):
            assert isinstance(entry.get(key), str) and entry[key].strip(), f'games.json: {gid} missing {key}'
        if entry.get('series') is not None:
            assert entry['series'] in series_ids, f'games.json: {gid} references unknown series {entry["series"]}'
        if entry.get('accent') is not None:
            assert HEX_COLOR_RE.match(entry['accent']), f'games.json: {gid} invalid hex accent {entry["accent"]}'

        folder, config = load_game_config(entry)
        assert folder.is_dir(), f'Missing game directory: {entry["directory"]}'
        assert config.get('id') == gid, f'game.json id mismatch in {entry["directory"]}'
        assert (folder / config['template']).is_file(), f'Missing template in {entry["directory"]}'
        assert (folder / entry['cover']).is_file(), f'Missing cover {entry["cover"]} in {entry["directory"]}'
        assert (folder / entry['og_image']).is_file(), f'Missing og_image {entry["og_image"]} in {entry["directory"]}'
    print(f'OK schema ({len(series_ids)} series, {len(game_ids)} games)')


def check_js_syntax(catalog):
    node = shutil.which('node')
    if not node:
        raise SystemExit('Node.js is required for JavaScript syntax checks.')
    checked = 0
    for entry in catalog['games']:
        folder = ROOT / entry['directory']
        for subdir in ('src', 'tests'):
            root_sub = folder / subdir
            if not root_sub.is_dir():
                continue
            for script in sorted(root_sub.rglob('*')):
                if script.suffix in ('.js', '.cjs') and script.is_file():
                    subprocess.run([node, '--check', str(script)], check=True)
                    checked += 1
    print(f'OK JavaScript syntax ({checked} source/test scripts)')


def check_project_license(data, label):
    assert b'MIT License' in data and b'Copyright (c) 2026 Jochen Rieger' in data, (
        f'{label}: missing embedded project MIT license notice'
    )


def check_social_metadata(entry, html_text, site_cfg, dist_dir):
    head = html_text.split('</head>', 1)[0]
    parser = HeadParser()
    parser.feed(head)
    required = [
        'description', 'og:title', 'og:type', 'og:url', 'og:description',
        'og:locale', 'og:site_name', 'og:image', 'og:image:secure_url',
        'og:image:type', 'og:image:width', 'og:image:height', 'og:image:alt',
        'twitter:card', 'twitter:title', 'twitter:description', 'twitter:image', 'twitter:image:alt',
    ]
    for key in required:
        assert parser.meta.get(key), f"{entry['id']}: missing <meta> {key}"
    expected_url = f"{site_cfg['url']}/games/{entry['id']}/"
    assert parser.canonical == parser.meta['og:url'] == expected_url, (
        f"{entry['id']}: canonical/og:url mismatch ({parser.canonical} vs {expected_url})"
    )
    assert parser.meta['og:site_name'] == site_cfg['name']
    assert 'noindex' not in parser.meta.get('robots', '').lower(), f"{entry['id']}: unexpected noindex robots tag"

    image_url = parser.meta['og:image']
    assert image_url == parser.meta['twitter:image'] == parser.meta['og:image:secure_url']
    assert image_url.startswith(expected_url), f"{entry['id']}: og:image must live under {expected_url}"
    assert parser.meta['twitter:card'] == 'summary_large_image'
    assert parser.meta['og:image:type'] == 'image/jpeg'

    image_name = Path(urlsplit(image_url).path).name
    image_path = dist_dir / 'games' / entry['id'] / image_name
    assert image_path.is_file(), f"{entry['id']}: missing dist OG image {image_path}"
    image_bytes = image_path.read_bytes()
    dims = jpeg_size(image_bytes)
    assert dims == (int(parser.meta['og:image:width']), int(parser.meta['og:image:height'])) == (1200, 630), (
        f"{entry['id']}: OG JPEG dimensions {dims} != 1200x630"
    )
    assert len(image_bytes) < 300_000, f"{entry['id']}: OG JPEG exceeds 300 KB ({len(image_bytes)} bytes)"
    assert head.index('property="og:image"') < 8192, f"{entry['id']}: OG metadata must appear before embedded assets"


def check_dist_freshness(catalog):
    dist = ROOT / 'dist'
    manifest_path = dist / 'manifest.json'
    if not manifest_path.is_file():
        raise SystemExit('Missing dist/manifest.json. Run `python3 tools/build.py` first.')
    manifest = json.loads(manifest_path.read_text(encoding='utf-8'))
    site_cfg = resolve_site_config(
        catalog,
        site_url=manifest['site_url'],
        site_name=manifest['site_name'],
        hall_of_fame_api=manifest.get('hall_of_fame_api', ''),
    )

    assert (dist / '.nojekyll').is_file(), 'Missing dist/.nojekyll'

    # Lobby freshness, embedded project license, and OG card verification
    lobby_data = (dist / 'index.html').read_bytes()
    expected_lobby = render_lobby(catalog, site_cfg)
    assert lobby_data == expected_lobby, 'Stale dist/index.html (run python3 tools/build.py)'
    assert hashlib.sha256(lobby_data).hexdigest() == manifest['lobby']['sha256']
    check_project_license(lobby_data, 'dist/index.html')
    for token in UNEXPANDED_TOKENS:
        assert token not in lobby_data, f'Unexpanded token {token!r} in dist/index.html'
    lobby_head = lobby_data.decode('utf-8').split('</head>', 1)[0]
    lobby_parser = HeadParser()
    lobby_parser.feed(lobby_head)
    expected_site_og = f"{site_cfg['url']}/{Path(catalog['site']['og_image']).name}"
    assert lobby_parser.meta.get('og:image') == lobby_parser.meta.get('og:image:secure_url') == lobby_parser.meta.get('twitter:image') == expected_site_og, (
        f"Lobby OG image mismatch: {lobby_parser.meta.get('og:image')} vs {expected_site_og}"
    )
    site_og_bytes = (dist / Path(catalog['site']['og_image']).name).read_bytes()
    assert jpeg_size(site_og_bytes) == (1200, 630), 'Lobby OG JPEG dimensions must be 1200x630'
    assert len(site_og_bytes) < 300_000, f'Lobby OG JPEG exceeds 300 KB ({len(site_og_bytes)} bytes)'
    print('OK lobby dist/index.html')

    # Games freshness, embedded license, and social metadata
    game_hashes = {g['id']: g['sha256'] for g in manifest['games']}
    games_by_id = {}
    for entry in catalog['games']:
        gid = entry['id']
        folder, config = load_game_config(entry)
        games_by_id[gid] = (entry, folder, config)
        out_path = dist / 'games' / gid / 'index.html'
        data = out_path.read_bytes()
        expected = render_game(entry, site_cfg, standalone=False, folder=folder, config=config)
        assert data == expected, f'Stale build for {gid} (run python3 tools/build.py)'
        assert hashlib.sha256(data).hexdigest() == game_hashes[gid]
        check_project_license(data, f'dist/games/{gid}/index.html')
        for token in UNEXPANDED_TOKENS:
            assert token not in data, f'Unexpanded token {token!r} in {gid}'
        check_social_metadata(entry, data.decode('utf-8'), site_cfg, dist)
        print('OK game', gid)

    # Release assets and lobby covers
    for asset in manifest.get('assets', []):
        source = (ROOT / asset['source']).read_bytes()
        built = (dist / asset['path']).read_bytes()
        assert source == built, f"Stale dist asset: {asset['path']}"
        assert hashlib.sha256(built).hexdigest() == asset['sha256']
    print(f"OK assets ({len(manifest.get('assets', []))} covers & share cards)")

    # Optional itch.io zip bundles: verify no stale zips on disk and exact standalone render freshness
    itch_dir = dist / 'itch'
    manifest_itch = manifest.get('itch', [])
    expected_zips = {item['path'] for item in manifest_itch}
    actual_zips = (
        {str(p.relative_to(dist)) for p in itch_dir.rglob('*') if p.is_file()}
        if itch_dir.exists()
        else set()
    )
    assert actual_zips == expected_zips, (
        f'Stale or missing files in dist/itch/: expected {sorted(expected_zips)}, found {sorted(actual_zips)}'
    )
    for item in manifest_itch:
        gid = item['game']
        zip_path = dist / item['path']
        assert zip_path.is_file(), f"Missing itch package: {item['path']}"
        assert hashlib.sha256(zip_path.read_bytes()).hexdigest() == item['sha256']
        entry, folder, config = games_by_id[gid]
        expected_standalone = render_game(entry, site_cfg, standalone=True, folder=folder, config=config)
        with zipfile.ZipFile(zip_path, 'r') as zf:
            names = zf.namelist()
            assert names == ['index.html'], f"{item['path']}: expected ['index.html'], got {names}"
            zbytes = zf.read('index.html')
            assert zbytes == expected_standalone, f"Stale standalone HTML inside {item['path']}"
            check_project_license(zbytes, item['path'])
            for token in UNEXPANDED_TOKENS:
                assert token not in zbytes, f"Unexpanded token {token!r} in {item['path']}"
            assert b'href="../../index.html"' not in zbytes, f"{item['path']}: standalone zip must not link back to arcade"
        print('OK itch zip', gid)


def check_markdown_links():
    docs = [ROOT / 'README.md']
    docs += sorted(ROOT.glob('games/*/README.md'))
    docs += sorted(ROOT.glob('games/*/docs/*.md'))
    links = 0
    errors = []
    for doc in docs:
        fenced = False
        for line in doc.read_text(encoding='utf-8').splitlines():
            if re.match(r'^\s*(`{3,}|~{3,})', line):
                fenced = not fenced
                continue
            if fenced:
                continue
            for target in re.findall(r'\[[^\]]*\]\(([^)]+)\)', line):
                parsed = urlsplit(target)
                if parsed.scheme or not parsed.path:
                    continue
                links += 1
                dest = (doc.parent / unquote(parsed.path)).resolve()
                if parsed.path.startswith('/') or not dest.is_relative_to(ROOT.resolve()):
                    errors.append(f'{doc.relative_to(ROOT)}: escaping link {target}')
                elif not dest.exists():
                    errors.append(f'{doc.relative_to(ROOT)}: missing link {target}')
    if errors:
        raise AssertionError('Broken Markdown links:\n' + '\n'.join(errors))
    print(f'OK Markdown links ({len(docs)} files, {links} local links)')


def check_hygiene():
    text_exts = {'.html', '.css', '.js', '.cjs', '.json', '.md', '.py', '.yml', '.yaml', '.svg', '.txt'}
    skip_dirs = {'.git', '__pycache__', 'artifacts', 'private'}
    self_path = Path(__file__).resolve()
    violations = []

    for path in sorted(ROOT.rglob('*')):
        if not path.is_file() or path.resolve() == self_path:
            continue
        if any(part in skip_dirs for part in path.relative_to(ROOT).parts):
            continue
        if 'vendor' in path.parts:
            continue
        if path.suffix.lower() not in text_exts:
            continue
        text = path.read_text(encoding='utf-8', errors='ignore')
        for label, pattern in FORBIDDEN_PATTERNS:
            match = pattern.search(text)
            if match:
                violations.append(f'{path.relative_to(ROOT)}: contains {label} ({match.group(0)!r})')

    if violations:
        raise AssertionError('Hygiene check failed:\n' + '\n'.join(violations))
    print('OK hygiene (zero prototype deep links, VPS endpoints, or local paths)')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--skip-dist', action='store_true', help='Skip dist/ freshness checks')
    args = parser.parse_args()
    catalog = load_catalog()
    check_schema(catalog)
    check_js_syntax(catalog)
    if not args.skip_dist:
        check_dist_freshness(catalog)
    check_markdown_links()
    check_hygiene()
    print('All build, syntax, metadata, license, link, and hygiene checks passed.')


if __name__ == '__main__':
    main()
