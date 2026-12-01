#!/usr/bin/env python3
"""Check Acorn Overdrive · Neon Trails: Node simulation suite, browser bot run, and static offline fallback."""
from functools import partial
from http.server import ThreadingHTTPServer
import argparse
import json
import shutil
import subprocess
import threading

from browser_harness import QuietHandler
from build import ROOT, build

GAME = 'acorn-neon'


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
            timeout=120,
        ).stdout.strip()

    try:
        # 1. Verify default static build (no ?test=1) degrades gracefully without 404 leaderboard requests
        normal_url = f'http://127.0.0.1:{server.server_port}/games/{GAME}/index.html'
        call('--args', '--mute-audio', 'open', normal_url)
        call('wait', '--fn', "Boolean(document.getElementById('menu') && !document.getElementById('menu').hidden)")
        static_state = json.loads(call(
            'eval',
            "JSON.stringify({api: (document.querySelector('meta[name=\"hall-of-fame-api\"]')||{}).content || '', btnTopHidden: document.getElementById('btnTop').hidden, hofFormHidden: document.getElementById('hofForm').hidden})",
        ))
        if isinstance(static_state, str):
            static_state = json.loads(static_state)
        assert static_state['api'] == '' and static_state['btnTopHidden'] and static_state['hofFormHidden'], (
            f'Static offline leaderboard fallback failed: {static_state}'
        )
        assert not server.error_requests, f'Unexpected HTTP errors on static load: {server.error_requests}'
        print('PASS static offline leaderboard fallback (zero 404s, Top Ten hidden)')

        # 2. Run full ?test=1 bot session & print verification
        call('open', f'{normal_url}?test=1')
        call('wait', '--fn', 'Boolean(window.__neon)')
        raw = call('eval', '--stdin', input=(ROOT / 'games' / GAME / 'tests' / 'check-browser.js').read_text(encoding='utf-8'))
        result = json.loads(raw)
        if isinstance(result, str):
            result = json.loads(result)
        failed = [name for name, ok in result['allPass'].items() if ok is not True]
        if failed:
            raise AssertionError(f'check-browser.js failed: {failed} in {result}')
        print('PASS check-browser.js', f"({len(result['allPass'])} checks, bot session {result['score']} Lux)")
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
    print('Neon Trails checks passed; test browser closed.')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--sim-only', action='store_true', help='Run only the Node.js simulation tests')
    args = parser.parse_args()
    run_node_sim()
    if not args.sim_only:
        run_browser_checks()


if __name__ == '__main__':
    main()
