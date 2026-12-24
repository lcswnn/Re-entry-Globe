"""Signed-in downloads from Space-Track.

It allows under 30 requests a minute and 300 an hour, and each kind of file about once an hour.
Nothing here retries.
"""

import csv
import http.cookiejar
import io
import urllib.error
import urllib.parse
import urllib.request
from collections.abc import Iterable
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone

from .sources import Orbit, SourceError, parse_orbits

SITE = "https://www.space-track.org"
PRECISE_MINUTES = 15  # a final fall time must be known at least this well


@dataclass(frozen=True)
class FallReport:
    """Space-Track's last word on a fall that has happened. Private until it agrees to these being shown."""
    norad: int
    sent: datetime
    fell_at: datetime
    window_min: float
    lon: float
    lat: float


class Session:
    """Signs in with the first question."""

    def __init__(self, user: str, password: str, site: str = SITE):
        self._site = site
        self._login = urllib.parse.urlencode({"identity": user, "password": password}).encode()
        self._opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))
        self._signed_in = False

    def _request(self, path: str, data: bytes | None = None) -> str:
        request = urllib.request.Request(self._site + path, data, {"User-Agent": "orbit-data-client/1.0"})
        try:
            with self._opener.open(request, timeout=120) as r:
                return r.read().decode()
        except urllib.error.HTTPError as e:
            e.close()
            raise SourceError(f"Space-Track answered {e.code}") from e
        except (OSError, EOFError, UnicodeDecodeError) as e:
            raise SourceError(f"Space-Track could not be read: {e}") from e

    def query(self, query: str) -> str:
        if not self._signed_in:
            if "Failed" in self._request("/ajaxauth/login", self._login):
                raise SourceError("Space-Track did not accept the login")
            self._signed_in = True
        return self._request(f"/basicspacedata/query/{query}")


def newest_orbits(session: Session, norads: Iterable[int]) -> list[Orbit]:
    """The latest published orbit of each object, in one request."""
    ids = ",".join(map(str, sorted(norads)))
    return parse_orbits(session.query(f"class/gp/NORAD_CAT_ID/{ids}/orderby/NORAD_CAT_ID/format/csv"))


def _utc(text: str) -> datetime:
    return datetime.fromisoformat(text).replace(tzinfo=timezone.utc)


def fall_reports(session: Session, norads: Iterable[int]) -> list[FallReport]:
    """The objects Space-Track says have fallen, in one request.

    Its re-entry messages start as predictions. An object is down once its last message is precise and was sent
    after the time it gives. A rough one is not enough, even about the past: some have been hours out.
    """
    ids = ",".join(map(str, sorted(norads)))
    text = session.query(f"class/tip/NORAD_CAT_ID/{ids}/orderby/MSG_EPOCH/format/csv")
    if not text.strip():
        return []  # no messages about any of them
    messages = csv.DictReader(io.StringIO(text))
    if not {"NORAD_CAT_ID", "MSG_EPOCH", "DECAY_EPOCH", "WINDOW", "LAT", "LON"} <= set(messages.fieldnames or []):
        raise SourceError("Space-Track's re-entry messages could not be read")
    last: dict[int, FallReport] = {}
    for m in messages:
        try:
            report = FallReport(int(m["NORAD_CAT_ID"]), _utc(m["MSG_EPOCH"]), _utc(m["DECAY_EPOCH"]), float(m["WINDOW"]),
                                (float(m["LON"]) + 180) % 360 - 180, float(m["LAT"]))
        except (TypeError, ValueError):
            continue
        if report.norad not in last or report.sent >= last[report.norad].sent:
            last[report.norad] = report
    return [r for r in last.values()
            if r.window_min <= PRECISE_MINUTES and r.fell_at + timedelta(minutes=r.window_min) <= r.sent]
