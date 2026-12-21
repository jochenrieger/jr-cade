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


def run_shop_autoplay_checks(game, tracks=None):
    """Check shop-music autoplay for a built Heusi skate game under an allowing and a gesture-gated policy."""
    browser = shutil.which('agent-browser')
    if not browser:
        raise SystemExit('Install/configure agent-browser and its Chromium before browser checks.')
    server = ThreadingHTTPServer(('127.0.0.1', 0), partial(QuietHandler, directory=str(ROOT / 'dist')))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    url = f'http://127.0.0.1:{server.server_port}/games/{game}/index.html?test=1'
    routing_script = """JSON.stringify((()=>{
      const g=__skate,select=document.querySelector('#trackSelect'),out={};
      const isTrack=n=>g.musicState.track===n&&select.value===String(n)&&document.querySelector('#trackName').textContent===g.tracks[n].name;
      g.start();out.run=isTrack(0)&&!g.musicState.preview;
      g.setState('paused');g.setState('playing');out.resume=isTrack(0);
      select.value='1';select.dispatchEvent(new Event('change'));
      g.setState('paused');g.setState('playing');out.manualChoice=isTrack(1);
      document.querySelector('#soundButton').click();
      g.setState('menu');out.shop=isTrack(2)&&g.musicState.muted;
      g.start();out.mutedRun=isTrack(0)&&g.musicState.muted;
      document.querySelector('#soundButton').click();
      g.setState('menu');out.shopPreview=isTrack(2)&&g.musicState.preview&&!g.musicState.muted;
      return out;
    })())"""
    try:
        for policy, expected in (('no-user-gesture-required', 'running'), ('document-user-activation-required', 'suspended')):
            session = f'{game}-autoplay-{server.server_port}-{expected}'

            def call(*args):
                return subprocess.check_output([browser, '--session', session, *args], text=True, timeout=60).strip()

            def read(script):
                value = json.loads(call('eval', script))
                return json.loads(value) if isinstance(value, str) else value

            try:
                call('--args', f'--mute-audio,--autoplay-policy={policy}', 'open', url)
                call('wait', '--fn', 'Boolean(window.__skate?.audio)')
                state = read('JSON.stringify({state:__skate.audio.ctx.state,track:__skate.musicState.track})')
                assert state == {'state': expected, 'track': 2}, state
                if tracks:
                    names = read('JSON.stringify(__skate.tracks.map(t=>[t.name,t.bpm]))')
                    assert names == tracks, names
                if expected == 'suspended':
                    call('click', '#soundButton')
                    call('wait', '--fn', '__skate.audio.ctx.state === "running" && !__skate.musicState.muted')
                call('wait', '--fn', '__skate.audio.step > 0')
                call('eval', "Object.defineProperty(document,'hidden',{configurable:true,value:true});__skate.syncAudioVisibility()")
                call('wait', '--fn', '__skate.audio.ctx.state === "suspended"')
                call('eval', 'delete document.hidden;__skate.syncAudioVisibility()')
                call('wait', '--fn', '__skate.audio.ctx.state === "running"')
                routing = read(routing_script)
                assert all(routing.values()), routing
                assert not call('errors')
                print('PASS autoplay', policy)
            finally:
                subprocess.run([browser, '--session', session, 'close'], timeout=30, check=False,
                               stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    finally:
        server.shutdown()
        server.server_close()
