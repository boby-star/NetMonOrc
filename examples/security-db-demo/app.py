#!/usr/bin/env python3
"""Teaching fixture: a changed table marker models an account integrity event."""
import json
import os
from contextlib import closing
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import psycopg2


def health():
    try:
        with closing(psycopg2.connect(connect_timeout=2)) as connection:
            with connection.cursor() as cursor:
                cursor.execute("SELECT password_marker <> 'baseline' FROM users WHERE username = 'admin'")
                row = cursor.fetchone()
                if row is None:
                    raise ValueError('Missing demo account')
        changed = bool(row[0])
        return {'db_available': True, 'alert_db': changed,
                'message': 'Admin password marker was changed' if changed else 'No integrity violation'}
    except Exception:
        # Do not expose DSN, passwords, exception text or the marker.
        return {'db_available': False, 'alert_db': None, 'message': 'Database is unavailable'}


class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        if self.path != '/health-db':
            self.send_error(404)
            return
        body = json.dumps(health()).encode()
        self.send_response(200)
        self.send_header('Content-Type', 'application/json')
        self.send_header('Cache-Control', 'no-store')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)


if __name__ == '__main__':
    ThreadingHTTPServer((os.getenv('DEMO_BIND', '0.0.0.0'), 18089), Handler).serve_forever()
