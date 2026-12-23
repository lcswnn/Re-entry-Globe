"""Signed-in downloads from Space-Track.

It allows under 30 requests a minute and 300 an hour, and each kind of file about once an hour.
Nothing here retries.
"""

import http.cookiejar
import urllib.error
import urllib.parse
import urllib.request
from collections.abc import Iterable

from .sources import Orbit, SourceError, parse_orbits

SITE = "https://www.space-track.org"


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
