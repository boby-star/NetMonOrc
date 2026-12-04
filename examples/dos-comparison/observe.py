#!/usr/bin/env python3
"""Low-rate independent HTTP observations, not a load generator."""
import argparse
import csv
from datetime import datetime, timezone
import time
from urllib.error import HTTPError, URLError
from urllib.request import ProxyHandler, build_opener

p = argparse.ArgumentParser()
p.add_argument('--seconds', type=int, default=600)
p.add_argument('--output', required=True)
a = p.parse_args()
if not 1 <= a.seconds <= 3600:
    p.error('seconds must be in 1..3600')
# Match direct Agent/proxy paths; do not use an administrator's HTTP proxy.
client = build_opener(ProxyHandler({}))
end = time.monotonic() + a.seconds
with open(a.output, 'x', newline='') as output:
    writer = csv.writer(output)
    writer.writerow(['started_utc', 'finished_utc', 'duration_ms', 'http_status', 'result'])
    while time.monotonic() < end:
        start = time.monotonic()
        at = datetime.now(timezone.utc).isoformat()
        status = ''
        try:
            with client.open('http://188.137.224.35:18090/health', timeout=3) as response:
                response.read(1024)
                status = response.status
            result = 'success' if status == 200 else 'http_error'
        except HTTPError as error:
            status = error.code
            error.close()
            result = 'http_error'
        except (URLError, TimeoutError, OSError):
            result = 'connection_error'
        finished = datetime.now(timezone.utc).isoformat()
        writer.writerow([at, finished, round((time.monotonic() - start) * 1000, 2), status, result])
        output.flush()
        time.sleep(min(max(0, 1 - (time.monotonic() - start)), max(0, end - time.monotonic())))
