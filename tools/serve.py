#!/usr/bin/env python3
"""Clean localhost preview server for the built dist/ arcade site."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import argparse

from build import ROOT, build


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--host', default='127.0.0.1', help='Bind host (default: 127.0.0.1)')
    parser.add_argument('--port', type=int, default=8091, help='Bind port (default: 8091)')
    parser.add_argument('--build', action='store_true', dest='run_build', help='Run tools/build.py before serving')
    args = parser.parse_args()

    dist = ROOT / 'dist'
    if args.run_build or not (dist / 'index.html').is_file():
        build()

    handler = partial(SimpleHTTPRequestHandler, directory=str(dist))
    with ThreadingHTTPServer((args.host, args.port), handler) as server:
        print(f'jr-cade preview: http://{args.host}:{server.server_port}/', flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == '__main__':
    main()
