#!/usr/bin/env python3
"""Check Heusi Königssturz: Node simulation suite, then menus, controls and a piloted run in a muted test browser."""
from functools import partial
from http.server import ThreadingHTTPServer
import argparse
import json
import shutil
import subprocess
import threading

from browser_harness import QuietHandler
from build import ROOT, build

GAME = 'heusi-koenigssturz'


def run_node_sim():
    node = shutil.which('node')
    if not node:
        raise SystemExit('Node.js is required for the simulation checks.')
    subprocess.run([node, str(ROOT / 'games' / GAME / 'tests' / 'sim.test.cjs')], check=True)


def run_browser_checks():
    browser = shutil.which('agent-browser')
    if not browser:
        raise SystemExit('Install/configure agent-browser and its Chromium before browser checks.')
    build(GAME)
    dist = ROOT / 'dist'
    server = ThreadingHTTPServer(('127.0.0.1', 0), partial(QuietHandler, directory=str(dist)))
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
        assert call('eval', 'typeof window.__sturz').strip('"') == 'undefined', 'The test hook is exposed without ?test=1'
        print('PASS plain load (menu shown, no failed requests)')

        # 2. Menu, keys, sheets and one piloted run on a desktop, an upright phone and a phone on its side
        script = (ROOT / 'games' / GAME / 'tests' / 'check-browser.js').read_text(encoding='utf-8')
        for width, height, query in ((1728, 995, ''), (390, 844, '&touch'), (844, 390, '&touch')):
            call('set', 'viewport', str(width), str(height))
            call('open', f'{url}?test=1{query}')
            call('wait', '--fn', "Boolean(window.__sturz && document.body.classList.contains('ready'))")
            result = json.loads(call('eval', '--stdin', input=script))
            if isinstance(result, str):
                result = json.loads(result)
            failed = [name for name, ok in result['allPass'].items() if ok is not True]
            if failed:
                raise AssertionError(f'check-browser.js failed at {width}x{height}: {failed} in {result}')
            print(f"PASS check-browser.js at {width}x{height} ({len(result['allPass'])} checks, {result['kos']} kings in {result['seconds']:.0f} s)")
            errors = call('errors')
            if errors:
                raise AssertionError('Browser errors: ' + errors)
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
    print('Heusi Königssturz checks passed; test browser closed.')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--sim-only', action='store_true', help='Run only the Node.js simulation tests')
    args = parser.parse_args()
    run_node_sim()
    if not args.sim_only:
        run_browser_checks()


if __name__ == '__main__':
    main()
