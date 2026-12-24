import threading
from datetime import datetime, timezone
from http.server import BaseHTTPRequestHandler, HTTPServer

import pytest

from reentry.sources import SourceError
from reentry.spacetrack import FallReport, Session, fall_reports, newest_orbits

ROWS = ('"NORAD_CAT_ID","OBJECT_NAME","CREATION_DATE","EPOCH","MEAN_MOTION","ECCENTRICITY","INCLINATION",'
        '"RA_OF_ASC_NODE","ARG_OF_PERICENTER","MEAN_ANOMALY","MEAN_MOTION_DOT"\n'
        '"5118","SL-3 R/B","2026-12-22T18:00:00","2026-12-22T16:00:00.000000","16.22","0.0004","81.2","47","281","78","0.0091"\n')


@pytest.fixture
def site():
    """A stand-in for Space-Track that remembers what it was asked."""
    class Handler(BaseHTTPRequestHandler):
        def reply(self, status, body, cookie=None):
            self.send_response(status)
            if cookie:
                self.send_header("Set-Cookie", cookie)
            self.end_headers()
            self.wfile.write(body.encode())

        def do_POST(self):
            sent = self.rfile.read(int(self.headers["Content-Length"])).decode()
            self.server.logins.append((self.path, sent))
            self.reply(200, self.server.login_says, "pass=yes; Path=/")

        def do_GET(self):
            self.server.asked.append((self.path, self.headers.get("Cookie")))
            self.reply(self.server.status, self.server.body)

        def log_message(self, *args):
            pass

    s = HTTPServer(("127.0.0.1", 0), Handler)
    s.logins, s.asked, s.login_says, s.status, s.body = [], [], '""', 200, ROWS
    s.url = f"http://127.0.0.1:{s.server_port}"
    threading.Thread(target=s.serve_forever, daemon=True).start()
    yield s
    s.shutdown()
    s.server_close()


def test_signs_in_once_then_asks(site):
    session = Session("me@example.com", "p&ss", site.url)
    assert session.query("class/gp") == ROWS and session.query("class/tip") == ROWS
    assert site.logins == [("/ajaxauth/login", "identity=me%40example.com&password=p%26ss")]
    assert site.asked == [("/basicspacedata/query/class/gp", "pass=yes"), ("/basicspacedata/query/class/tip", "pass=yes")]


def test_newest_orbits_are_one_request(site):
    [orbit] = newest_orbits(Session("u", "p", site.url), [16719, 5118])
    assert (orbit.norad, orbit.mean_motion, orbit.epoch) == (5118, 16.22, datetime(2026, 12, 22, 16, tzinfo=timezone.utc))
    assert [path for path, _ in site.asked] == [
        "/basicspacedata/query/class/gp/NORAD_CAT_ID/5118,16719/orderby/NORAD_CAT_ID/format/csv"]


def test_a_refused_login_is_an_error_without_the_password(site):
    site.login_says = '{"Login":"Failed"}'
    with pytest.raises(SourceError, match="did not accept the login") as e:
        Session("me@example.com", "secret", site.url).query("class/gp")
    assert "secret" not in str(e.value) and "me@example.com" not in str(e.value)
    assert site.asked == []


@pytest.mark.parametrize("status, body", [(500, ""), (200, '{"error":"You have violated your query rate limit"}')])
def test_trouble_is_an_error(site, status, body):
    site.status, site.body = status, body
    with pytest.raises(SourceError):
        newest_orbits(Session("u", "p", site.url), [5118])
    assert len(site.asked) == 1  # never asked again


def test_a_site_that_cannot_be_reached_is_an_error():
    with pytest.raises(SourceError):
        Session("u", "p", "http://127.0.0.1:1").query("class/gp")


def messages(*rows):
    """Made-up re-entry messages: (object, sent, fell, window in minutes, latitude, longitude)."""
    return '"NORAD_CAT_ID","MSG_EPOCH","DECAY_EPOCH","WINDOW","LAT","LON"\n' + "".join(
        ",".join(f'"{v}"' for v in row) + "\n" for row in rows)


def reported(site, *rows):
    site.body = messages(*rows)
    return fall_reports(Session("u", "p", site.url), [16719, 5118])


FINAL = (5118, "2026-12-24 12:00:00", "2026-12-24 08:00:00", 1, "-12.5", "350.5")


def test_a_final_message_reports_a_fall(site):
    assert reported(site, FINAL) == [FallReport(
        5118, sent=datetime(2026, 12, 24, 12, tzinfo=timezone.utc), fell_at=datetime(2026, 12, 24, 8, tzinfo=timezone.utc),
        window_min=1, lon=-9.5, lat=-12.5)]
    assert [path for path, _ in site.asked] == [
        "/basicspacedata/query/class/tip/NORAD_CAT_ID/5118,16719/orderby/MSG_EPOCH/format/csv"]


@pytest.mark.parametrize("sent, window", [
    ("2026-12-24 12:00:00", 60),  # past, but still a rough guess: these have been hours out
    ("2026-12-24 07:00:00", 1),   # precise, but still to come
    ("2026-12-24 08:05:00", 10),  # the window is still open
])
def test_a_message_that_is_still_a_prediction_reports_nothing(site, sent, window):
    assert reported(site, (5118, sent, "2026-12-24 08:00:00", window, "1", "2")) == []


def test_only_the_last_message_counts(site):
    withdrawn = (5118, "2026-12-24 13:00:00", "2026-12-24 20:00:00", 120, "1", "2")
    assert reported(site, withdrawn, FINAL) == []
    better = (5118, "2026-12-24 13:00:00", "2026-12-24 08:03:00", 1, "-1", "20")
    [r] = reported(site, better, FINAL)
    assert (r.fell_at.minute, r.lon) == (3, 20)


def test_no_messages_is_no_reports(site):
    site.body = ""  # what Space-Track sends when it has none
    assert fall_reports(Session("u", "p", site.url), [5118]) == []


def test_a_message_that_cannot_be_read_is_left_out(site):
    assert [r.norad for r in reported(site, (16719, "2026-12-24 12:00:00", "", "", "", ""), FINAL)] == [5118]


def test_trouble_with_the_messages_is_an_error(site):
    site.body = '{"error":"You have violated your query rate limit"}'
    with pytest.raises(SourceError):
        fall_reports(Session("u", "p", site.url), [5118])
