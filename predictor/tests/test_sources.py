import gzip
import threading
from datetime import date, datetime, timedelta, timezone
from http.server import BaseHTTPRequestHandler, HTTPServer

import pytest
from conftest import fixture_text

from reentry.sources import SourceError, SpaceWeather, fetch, parse_catalog, parse_orbits, parse_weather, weather_from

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


DAY = date(2026, 12, 21)


def changed(day, **columns):
    """The space weather file with some of a day's columns replaced."""
    head, *rows = SW.splitlines()
    names = head.split(",")
    out = [head]
    for row in rows:
        cells = row.split(",")
        if cells[0] == day.isoformat():
            for name, value in columns.items():
                cells[names.index(name)] = value
        out.append(",".join(cells))
    return "\n".join(out)


def test_reads_each_day():
    w = parse_weather(SW, DAY)
    # The flux is the day before's, which is what the atmosphere model wants; the storm level is the day's own.
    assert (w.on(DAY).f107, w.on(DAY).ap) == (82.1, 6)
    assert w.on(date(2026, 12, 20)).f107 == 83.9


def test_days_beyond_the_file_are_like_its_last():
    w = parse_weather(SW, DAY)
    assert w.on(w.last + timedelta(days=400)) == w.on(w.last) and w.on(date(2020, 1, 1)) == w.on(w.first)


def test_forecast_days_are_read_but_rough_monthly_ones_are_not():
    assert parse_weather(changed(DAY, **{"F10.7_DATA_TYPE": "PRD", "AP_AVG": "48"}), DAY).on(DAY).ap == 48
    last = parse_weather(SW, DAY).last
    assert parse_weather(changed(last, **{"F10.7_DATA_TYPE": "PRM"}), DAY).last == last - timedelta(days=1)


def test_missing_storm_level_uses_quiet_default():
    assert parse_weather(changed(DAY, AP_AVG=""), DAY).on(DAY).ap == 10


@pytest.mark.parametrize("flux", ["", "0.0", "18", "n/a"])
def test_a_day_with_no_possible_flux_repeats_the_day_before(flux):
    """NOAA's forecasts have had 0, and 18 for 180."""
    w = parse_weather(changed(DAY, **{"F10.7_OBS": flux}), DAY)
    assert (w.on(date(2026, 12, 22)).f107, w.on(DAY).ap) == (82.1, 5)


def test_the_average_is_over_the_81_days_around():
    first = date(2026, 1, 1)
    w = weather_from({first + timedelta(days=i): (100.0 + i, 5.0) for i in range(200)})
    assert w.on(first + timedelta(days=100)) == SpaceWeather(199, 200, 5)
    assert w.on(first).f107a == 120  # only the day itself and the 40 after it are known


def test_no_usable_space_weather_is_an_error():
    with pytest.raises(SourceError):
        parse_weather(SW, date(2020, 1, 1))


def test_publication_time_is_read_when_given():
    head, row = fixture_text("decaying.csv").splitlines()[:2]
    assert parse_orbits(f"{head}\n{row}")[0].published is None
    [o] = parse_orbits(f"{head},CREATION_DATE\n{row},2026-12-22T15:01:02")
    assert o.published == datetime(2026, 12, 22, 15, 1, 2, tzinfo=timezone.utc)
