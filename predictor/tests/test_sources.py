import gzip
import threading
from datetime import date, datetime, timezone
from http.server import BaseHTTPRequestHandler, HTTPServer

import pytest
from conftest import fixture_text

from reentry.sources import SourceError, fetch, parse_catalog, parse_orbits, parse_space_weather, weather_known_before

DECAYING = fixture_text("decaying.csv")
SW = fixture_text("sw.csv")


@pytest.fixture
def serve():
    servers = []

    def start(status, body=b"", headers=None):
        class Handler(BaseHTTPRequestHandler):
            def do_GET(self):
                self.server.hits += 1
                self.server.seen = dict(self.headers)
                self.send_response(status)
                for k, v in (headers or {}).items():
                    self.send_header(k, v)
                self.end_headers()
                self.wfile.write(body)

            def log_message(self, *args):
                pass

        s = HTTPServer(("127.0.0.1", 0), Handler)
        s.hits, s.url = 0, f"http://127.0.0.1:{s.server_port}/"
        threading.Thread(target=s.serve_forever, daemon=True).start()
        servers.append(s)
        return s

    yield start
    for s in servers:
        s.shutdown()
        s.server_close()


def test_parses_real_row():
    o = next(o for o in parse_orbits(DECAYING) if o.norad == 5118)
    assert (o.name, o.mean_motion, o.inc, o.ndot) == ("SL-3 R/B", 16.21888435, 81.2161, 0.00905089)
    assert o.epoch.tzinfo is timezone.utc


def test_unreadable_row_does_not_lose_the_others():
    lines = DECAYING.splitlines()
    broken = lines[1].replace("16.21888435", "n/a")
    assert broken != lines[1]
    got = parse_orbits("\n".join([lines[0], broken, *lines[2:]]))
    assert len(got) == len(lines) - 2


def test_a_page_that_is_not_the_file_is_an_error():
    for parse in (parse_orbits, parse_catalog):
        with pytest.raises(SourceError):
            parse("<html>Service notice</html>")


def test_parses_catalogue():
    c = parse_catalog(fixture_text("satcat.csv"))
    assert (c[5118].kind, c[5118].owner, c[5118].launched, c[5118].decayed, c[5118].rcs) == (
        "R/B", "CIS", date(1971, 4, 7), None, 6.3096)
    assert c[68319].decayed == date(2026, 9, 7)
    assert c[69793].rcs is None


def test_fetch_stops_on_error(serve):
    s = serve(503)
    with pytest.raises(SourceError):
        fetch(s.url)
    assert s.hits == 1


def test_fetch_does_not_follow_redirects(serve):
    target = serve(200, b"hello")
    s = serve(302, headers={"Location": target.url})
    with pytest.raises(SourceError):
        fetch(s.url)
    assert target.hits == 0


def test_fetch_asks_for_and_reads_compressed_data(serve):
    s = serve(200, gzip.compress(b"hello"), {"Content-Encoding": "gzip"})
    assert fetch(s.url) == "hello"
    assert "gzip" in s.seen["Accept-Encoding"]


def test_fetch_reports_a_dead_server():
    with pytest.raises(SourceError):
        fetch("http://127.0.0.1:9/")


def test_reads_the_day_asked_for():
    sw = parse_space_weather(SW, date(2026, 12, 20))
    assert (sw.f107, sw.f107a, sw.ap) == (82.1, 104.6, 5)


def test_missing_ap_uses_quiet_default():
    head, row = SW.splitlines()[0], SW.splitlines()[-1]
    no_ap = row.split(",")
    no_ap[head.split(",").index("AP_AVG")] = ""
    day = date.fromisoformat(no_ap[0])
    assert parse_space_weather("\n".join([head, ",".join(no_ap)]), day).ap == 10


def test_missing_day_uses_latest_earlier_one():
    text = "\n".join(l for l in SW.splitlines() if not l.startswith("2026-12-21"))
    assert parse_space_weather(text, date(2026, 12, 21)).f107 == 82.1


def test_no_usable_space_weather_is_an_error():
    with pytest.raises(SourceError):
        parse_space_weather(SW, date(2020, 1, 1))


def test_weather_known_before_a_moment_uses_no_hindsight():
    sw = weather_known_before(SW, datetime(2026, 12, 22, 9, tzinfo=timezone.utc))
    assert (sw.f107, sw.f107a, sw.ap) == (84.4, 109.0, 6)  # the 21st: its own flux, and the 81 days up to it


def test_publication_time_is_read_when_given():
    head, row = fixture_text("decaying.csv").splitlines()[:2]
    assert parse_orbits(f"{head}\n{row}")[0].published is None
    [o] = parse_orbits(f"{head},CREATION_DATE\n{row},2026-12-22T15:01:02")
    assert o.published == datetime(2026, 12, 22, 15, 1, 2, tzinfo=timezone.utc)
