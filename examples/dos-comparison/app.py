#!/usr/bin/env python3
"""Small controlled availability fixture; no remote control endpoint."""
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path


class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        if self.path != '/health':
            self.send_error(404)
            return
        try:
            mode = Path('/control/mode').read_text().strip()
        except OSError:
            mode = '503'
        status = 200 if mode == 'normal' else 503
        body = b'available\n' if status == 200 else b'unavailable\n'
        self.send_response(status)
        self.send_header('Content-Type', 'text/plain')
        self.send_header('Cache-Control', 'no-store')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        try:
            self.wfile.write(body)
        except (BrokenPipeError, ConnectionResetError):
            pass


if __name__ == '__main__':
    ThreadingHTTPServer(('0.0.0.0', 18090), Handler).serve_forever()
