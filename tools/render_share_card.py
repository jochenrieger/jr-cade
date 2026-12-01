#!/usr/bin/env python3
"""Render a game's 1200x630 OpenGraph JPEG card from its local assets/share/card.html; requires agent-browser + sips."""
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
import argparse
import shutil
import subprocess
import threading

from browser_harness import QuietHandler
from build import ROOT, load_catalog


def main():
    catalog = load_catalog()
    games = {g['id']: g for g in catalog['games']}
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('game', choices=sorted(games))
    args = parser.parse_args()

    entry = games[args.game]
    folder = ROOT / entry['directory']
    output = folder / entry['og_image']
    card = folder / 'assets' / 'share' / 'card.html'
    if not card.is_file():
        raise SystemExit(f'Missing share card template: {card.relative_to(ROOT)}')

    browser = shutil.which('agent-browser')
    if not browser:
        raise SystemExit('agent-browser with Chromium is required.')
    converter = shutil.which('sips')
    if not converter:
        raise SystemExit('macOS sips is required for JPEG export; normal builds use the checked-in JPEG.')

    scratch = ROOT / 'artifacts' / f'{args.game}-share-render.png'
    scratch.parent.mkdir(exist_ok=True)
    server = ThreadingHTTPServer(('127.0.0.1', 0), partial(QuietHandler, directory=str(ROOT)))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    session = f'{args.game}-share-{server.server_port}'

    def call(*cmd):
        subprocess.run([browser, '--session', session, *cmd], check=True, timeout=60, stdout=subprocess.DEVNULL)

    try:
        call('set', 'viewport', '1200', '630')
        call('open', f'http://127.0.0.1:{server.server_port}/{entry["directory"]}/assets/share/card.html')
        call('eval', '(async()=>{await document.fonts.ready;await Promise.all([...document.images].map(i=>i.decode()));})()')
        call('screenshot', str(scratch))
        for quality in ('85', '76'):
            subprocess.run(
                [converter, '-s', 'format', 'jpeg', '-s', 'formatOptions', quality, str(scratch), '--out', str(output)],
                check=True,
                stdout=subprocess.DEVNULL,
            )
            if output.stat().st_size < 300_000:
                break
        else:
            raise SystemExit('Share JPEG exceeds 300 KB.')
        print('Rendered', output.relative_to(ROOT))
    finally:
        subprocess.run(
            [browser, '--session', session, 'close'],
            timeout=30,
            check=False,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
        server.shutdown()
        server.server_close()


if __name__ == '__main__':
    main()
