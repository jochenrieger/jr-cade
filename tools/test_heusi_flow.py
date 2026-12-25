#!/usr/bin/env python3
"""Check Heusi Flow: Node simulation suite, then menus, controls and a piloted run in a muted test browser."""
from functools import partial
from http.server import ThreadingHTTPServer
import argparse
import json
import os
import shutil
import subprocess
import threading

from browser_harness import QuietHandler
from build import ROOT, build, load_catalog, render_game, resolve_site_config

GAME = 'heusi-flow'


class FlowHandler(QuietHandler):
    def do_GET(self):
        if self.path == '/online?test=1':
            catalog = load_catalog()
            game = next(g for g in catalog['games'] if g['id'] == GAME)
            data = render_game(game, resolve_site_config(catalog, hall_of_fame_api='/scores'))
            self.send_response(200)
            self.send_header('Content-Type', 'text/html; charset=utf-8')
            self.end_headers()
            self.wfile.write(data)
        elif self.path == '/scores':
            self.send_response(200)
            self.send_header('Content-Type', 'application/json')
            self.end_headers()
            self.wfile.write(b'{"entries":[{"name":"Mira","score":750,"riderRank":1}]}')
        else:
            super().do_GET()


def run_node_sim():
    node = shutil.which('node')
    if not node:
        raise SystemExit('Node.js is required for the simulation checks.')
    subprocess.run([node, str(ROOT / 'games' / GAME / 'tests' / 'sim.test.cjs')], check=True)


def run_browser_checks():
    browser = shutil.which('agent-browser')
    if not browser:
        raise SystemExit('Install/configure agent-browser and its Chromium before browser checks.')
    # Keep both test pages on the local server even in a campaign build shell.
    os.environ.pop('HALL_OF_FAME_API_HEUSI_FLOW', None)
    build(GAME, hall_of_fame_api='')
    dist = ROOT / 'dist'
    server = ThreadingHTTPServer(('127.0.0.1', 0), partial(FlowHandler, directory=str(dist)))
    server.error_requests = []
    session = f'{GAME}-check-{server.server_port}'
    threading.Thread(target=server.serve_forever, daemon=True).start()

    def call(*args, input=None):
        return subprocess.run(
            [browser, '--session', session, *args],
            input=input,
            text=True,
            capture_output=True,
            check=True,
            timeout=180,
        ).stdout.strip()

    try:
        # 1. The plain page loads into the menu and asks the server for nothing else
        url = f'http://127.0.0.1:{server.server_port}/games/{GAME}/index.html'
        call('--args', '--mute-audio', 'open', url)
        call('wait', '--fn', "document.body.classList.contains('ready')")
        assert not server.error_requests, f'Unexpected HTTP errors on plain load: {server.error_requests}'
        assert call('eval', 'typeof window.__flow').strip('"') == 'undefined', 'The test hook is exposed without ?test=1'
        print('PASS plain load (menu shown, no failed requests)')

        # 2. Menu, keys, sheets and one piloted run on a desktop, an upright phone and a phone on its side
        script = (ROOT / 'games' / GAME / 'tests' / 'check-browser.js').read_text(encoding='utf-8')
        for width, height, query in ((1728, 995, ''), (390, 844, '&touch'), (844, 390, '&touch')):
            call('set', 'viewport', str(width), str(height))
            call('open', f'{url}?test=1{query}')
            call('wait', '--fn', "Boolean(window.__flow && document.body.classList.contains('ready'))")
            result = json.loads(call('eval', '--stdin', input=script))
            if isinstance(result, str):
                result = json.loads(result)
            failed = [name for name, ok in result['allPass'].items() if ok is not True]
            if failed:
                raise AssertionError(f'check-browser.js failed at {width}x{height}: {failed} in {result}')
            print(f"PASS check-browser.js at {width}x{height} ({len(result['allPass'])} checks, rank {result['rank']} in {result['seconds']:.0f} s)")
            errors = call('errors')
            if errors:
                raise AssertionError('Browser errors: ' + errors)
        call('eval', '''localStorage.setItem("heusi-flow-hall", '[{"name":"Alt","score":1,"rank":0}]')''')
        call('open', f'http://127.0.0.1:{server.server_port}/online?test=1')
        call('wait', '--fn', "window.__flow?.hall[0]?.name === 'Mira'")
        online = (ROOT / 'games' / GAME / 'tests' / 'check-online.js').read_text(encoding='utf-8')
        checks = json.loads(call('eval', '--stdin', input=online))
        assert all(value is True for value in checks.values()), checks
        print(f'PASS shared leaderboard ({len(checks)} checks)')
        if server.error_requests:
            raise AssertionError(f'Unexpected HTTP errors: {server.error_requests}')
    finally:
        try:
            subprocess.run(
                [browser, '--session', session, 'close'],
                timeout=30,
                check=False,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
            )
        finally:
            server.shutdown()
            server.server_close()
    print('Heusi Flow checks passed; test browser closed.')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--sim-only', action='store_true', help='Run only the Node.js simulation tests')
    args = parser.parse_args()
    run_node_sim()
    if not args.sim_only:
        run_browser_checks()


if __name__ == '__main__':
    main()
