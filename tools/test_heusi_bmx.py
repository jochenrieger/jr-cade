#!/usr/bin/env python3
"""Check Heusi BMX: vendor hashes, Node physics suite, browser suites, and an offline single-file boot."""
from functools import partial
from http.server import ThreadingHTTPServer
import argparse
import hashlib
import json
import shutil
import subprocess
import threading

from browser_harness import QuietHandler
from build import ROOT, build

GAME = 'heusi-bmx'
FOLDER = ROOT / 'games' / GAME
BROWSER_SUITES = ['check-geometry.js', 'check-interface.js', 'check-session.js', 'check-audio.js']


def check_vendor():
    vendor = FOLDER / 'assets' / 'vendor'
    for entry in json.loads((vendor / 'manifest.json').read_text(encoding='utf-8'))['files']:
        data = (vendor / entry['file']).read_bytes()
        if len(data) != entry['bytes'] or hashlib.sha256(data).hexdigest() != entry['sha256']:
            raise AssertionError('Vendor manifest mismatch: ' + entry['file'])
    print('PASS vendor manifest')


def run_node_physics():
    node = shutil.which('node')
    if not node:
        raise SystemExit('Node.js is required for the isolated physics checks.')
    done = subprocess.run([node, str(FOLDER / 'tests' / 'check-physics-node.cjs')], text=True, capture_output=True, timeout=240)
    if done.returncode:
        raise RuntimeError(done.stderr or done.stdout)
    result = json.loads(done.stdout)
    if not result.get('ok'):
        raise AssertionError('Physics component checks failed')
    for name in result['passed']:
        print('physics PASS', name, flush=True)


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
        done = subprocess.run([browser, '--session', session, *args], input=input, text=True, capture_output=True, timeout=240)
        if done.returncode:
            raise RuntimeError(done.stderr or done.stdout)
        return done.stdout.strip()

    def decode(raw):
        data = json.loads(raw)
        return json.loads(data) if isinstance(data, str) else data

    try:
        call('--args', '--mute-audio,--autoplay-policy=no-user-gesture-required', 'open',
             f'http://127.0.0.1:{server.server_port}/games/{GAME}/index.html?test=1')
        call('wait', '--fn', 'Boolean(window.__bmx)')
        call('eval', 'window.__bmx.manual(true)')
        for suite in BROWSER_SUITES:
            result = decode(call('eval', '--stdin', input=(FOLDER / 'tests' / suite).read_text(encoding='utf-8')))
            failed = [k for k, v in result.items() if k not in ('allPass', 'metrics', 'provenance') and v is not True]
            if failed or not result.get('allPass'):
                raise AssertionError(f'{suite} failed: ' + json.dumps({k: result[k] for k in failed})[:1500])
            print('PASS', suite, flush=True)
        errors = call('errors')
        if errors:
            raise AssertionError('Browser errors: ' + errors)
        if server.error_requests:
            raise AssertionError(f'Unexpected HTTP errors while serving {GAME}: {server.error_requests}')

        # A file navigation with networking disabled exercises the embedded WASM, artwork and scripts.
        call('set', 'offline', 'on')
        call('open', (dist / 'games' / GAME / 'index.html').as_uri() + '?test=1')
        call('wait', '--fn', 'Boolean(window.__bmx)')
        boot = decode(call('eval', "JSON.stringify({ready:__bmx.ready,embedded:[...document.scripts].every(s=>!s.src),external:performance.getEntriesByType('resource').filter(r=>/^https?:/.test(r.name)).length})"))
        if boot != {'ready': True, 'embedded': True, 'external': 0}:
            raise AssertionError('Offline boot: ' + json.dumps(boot))
        if call('errors'):
            raise AssertionError('Offline browser errors')
        print('PASS offline single-file boot', flush=True)
    finally:
        try:
            subprocess.run([browser, '--session', session, 'close'], timeout=30, check=False,
                           stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        finally:
            server.shutdown()
            server.server_close()
    print('Heusi BMX browser checks passed; test browser closed.')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--node-only', action='store_true', help='Run only the vendor and Node physics checks (CI)')
    args = parser.parse_args()
    check_vendor()
    run_node_physics()
    if not args.node_only:
        run_browser_checks()


if __name__ == '__main__':
    main()
