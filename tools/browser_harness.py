#!/usr/bin/env python3
"""Shared headless browser harness for jr-cade games; serves dist/ on an ephemeral port."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
import shutil
import subprocess
import threading

from build import ROOT, build


class QuietHandler(SimpleHTTPRequestHandler):
    """Silent static handler that records any HTTP error responses (>= 400)."""

    def log_message(self, *args):
        pass

    def send_response(self, code, message=None):
        if code >= 400 and hasattr(self.server, 'error_requests'):
            self.server.error_requests.append((code, self.path))
        super().send_response(code, message)


def run_skate_suites(game, label, suites):
    """Build one Three.js halfpipe game into dist/, open ?test=1 silently, and run all suites."""
    browser = shutil.which('agent-browser')
    if not browser:
        raise SystemExit('Install/configure agent-browser and its Chromium before browser checks.')
    build(game)
    dist = ROOT / 'dist'
    server = ThreadingHTTPServer(('127.0.0.1', 0), partial(QuietHandler, directory=str(dist)))
    server.error_requests = []
    session = f'{game}-check-{server.server_port}'
    threading.Thread(target=server.serve_forever, daemon=True).start()

    def call(*args, input=None):
        return subprocess.run(
            [browser, '--session', session, *args],
            input=input,
            text=True,
            capture_output=True,
            check=True,
            timeout=90,
        ).stdout.strip()

    try:
        url = f'http://127.0.0.1:{server.server_port}/games/{game}/index.html?test=1'
        call('--args', '--mute-audio', 'open', url)
        call('wait', '--fn', 'Boolean(window.__skate)')
        # Keep browser tests silent even when a harness case calls start().
        call(
            'eval',
            "(async()=>{const g=__skate;g.start();if(g.audio){await g.audio.ctx.suspend();g.audio.ctx.resume=async()=>{};}g.setState('menu');})()",
        )
        tests_dir = ROOT / 'games' / game / 'tests'
        for name, field in suites:
            raw = call('eval', '--stdin', input=(tests_dir / name).read_text(encoding='utf-8'))
            result = json.loads(raw)
            if isinstance(result, str):
                result = json.loads(result)
            value = result[field]
            passed = all(v is True for v in value.values()) if isinstance(value, dict) else value is True
            if not passed:
                raise AssertionError(f'{name}: {result}')
            print('PASS', name)
        errors = call('errors')
        if errors:
            raise AssertionError('Browser errors: ' + errors)
        if server.error_requests:
            raise AssertionError(f'Unexpected HTTP errors while serving {game}: {server.error_requests}')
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
    print(f'{label} gameplay checks passed; test browser closed.')
