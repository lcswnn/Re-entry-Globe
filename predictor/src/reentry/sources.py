"""Download and read CelesTrak files."""

import csv
import gzip
import io
import math
import urllib.error
import urllib.request
from dataclasses import dataclass
from datetime import date, datetime, timezone

DECAYING_URL = "https://celestrak.org/NORAD/elements/gp.php?SPECIAL=DECAYING&FORMAT=csv"
ISS_URL = "https://celestrak.org/NORAD/elements/gp.php?CATNR=25544&FORMAT=csv"
CATALOG_URL = "https://celestrak.org/pub/satcat.csv"
WEATHER_URL = "https://celestrak.org/SpaceData/SW-Last5Years.csv"

QUIET_AP = 10.0


class SourceError(Exception):
    """A data provider did not give us a usable file."""


@dataclass(frozen=True)
class Orbit:
    norad: int
    name: str
    epoch: datetime
    mean_motion: float  # laps per day
    ecc: float
    inc: float  # degrees, as are the angles below
    raan: float
    argp: float
    mean_anom: float
    ndot: float  # as published: half the true rate, laps per day squared
    published: datetime | None = None  # only past orbits say


@dataclass(frozen=True)
class CatalogEntry:
    norad: int
    kind: str
    owner: str
    launched: date | None
    decayed: date | None
    rcs: float | None  # radar size, square metres


@dataclass(frozen=True)
class SpaceWeather:
    f107: float
    f107a: float
    ap: float


class _NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


_opener = urllib.request.build_opener(_NoRedirect)


def fetch(url: str) -> str:
    """One request, no retries: CelesTrak asks clients to stop on any error."""
    request = urllib.request.Request(
        url, headers={"User-Agent": "orbit-data-client/1.0", "Accept-Encoding": "gzip"})
    try:
        with _opener.open(request, timeout=60) as response:
            if response.status != 200:
                raise SourceError(f"{url} answered {response.status}")
            body = response.read()
            if response.headers.get("Content-Encoding") == "gzip":
                body = gzip.decompress(body)
            return body.decode("utf-8")
    except urllib.error.HTTPError as e:
        e.close()
        raise SourceError(f"{url} answered {e.code}") from e
    except (OSError, EOFError, UnicodeDecodeError) as e:
        raise SourceError(f"{url} could not be read: {e}") from e


def _rows(text: str, *required: str) -> list[dict[str, str]]:
    reader = csv.DictReader(io.StringIO(text))
    if not set(required) <= set(reader.fieldnames or []):
        raise SourceError(f"file has no {required[0]} column")
    return list(reader)


def _number(text: str) -> float:
    value = float(text)
    if not math.isfinite(value):
        raise ValueError(text)
    return value


def _utc(text: str) -> datetime:
    return datetime.fromisoformat(text).replace(tzinfo=timezone.utc)


def parse_orbits(text: str) -> list[Orbit]:
    """Rows that cannot be read are left out."""
    orbits = []
    for r in _rows(text, "NORAD_CAT_ID", "EPOCH", "MEAN_MOTION", "MEAN_MOTION_DOT"):
        try:
            orbits.append(Orbit(
                norad=int(r["NORAD_CAT_ID"]),
                name=r["OBJECT_NAME"].strip(),
                epoch=_utc(r["EPOCH"]),
                mean_motion=_number(r["MEAN_MOTION"]),
                ecc=_number(r["ECCENTRICITY"]),
                inc=_number(r["INCLINATION"]),
                raan=_number(r["RA_OF_ASC_NODE"]),
                argp=_number(r["ARG_OF_PERICENTER"]),
                mean_anom=_number(r["MEAN_ANOMALY"]),
                ndot=_number(r["MEAN_MOTION_DOT"]),
                published=_utc(r["CREATION_DATE"]) if r.get("CREATION_DATE") else None))
        except (KeyError, TypeError, ValueError):
            continue
    return orbits


def _day(text: str) -> date | None:
    return date.fromisoformat(text) if text else None


def parse_catalog(text: str) -> dict[int, CatalogEntry]:
    entries = {}
    for r in _rows(text, "NORAD_CAT_ID", "OBJECT_TYPE", "DECAY_DATE", "RCS"):
        try:
            norad = int(r["NORAD_CAT_ID"])
            entries[norad] = CatalogEntry(
                norad, r["OBJECT_TYPE"], r["OWNER"], _day(r["LAUNCH_DATE"]), _day(r["DECAY_DATE"]),
                _number(r["RCS"]) if r["RCS"] else None)
        except (KeyError, TypeError, ValueError):
            continue
    return entries


def weather_known_before(text: str, when: datetime) -> SpaceWeather:
    """For past events: the day before's values, and the average of the 81 days up to it."""
    rows = [r for r in _rows(text, "DATE", "F10.7_OBS", "F10.7_OBS_LAST81", "AP_AVG")
            if r["DATE"] < when.date().isoformat() and r["F10.7_OBS"] and r["F10.7_OBS_LAST81"]]
    if not rows:
        raise SourceError(f"no space weather before {when:%Y-%m-%d}")
    r = max(rows, key=lambda r: r["DATE"])
    return SpaceWeather(_number(r["F10.7_OBS"]), _number(r["F10.7_OBS_LAST81"]),
                        _number(r["AP_AVG"]) if r["AP_AVG"] else QUIET_AP)


def parse_space_weather(text: str, day: date) -> SpaceWeather:
    """Values for the day, or for the latest earlier day that has them."""
    rows = [r for r in _rows(text, "DATE", "F10.7_OBS", "F10.7_OBS_CENTER81", "AP_AVG")
            if r["DATE"] <= day.isoformat() and r["F10.7_OBS"] and r["F10.7_OBS_CENTER81"]]
    if not rows:
        raise SourceError(f"no space weather on or before {day}")
    r = max(rows, key=lambda r: r["DATE"])
    return SpaceWeather(_number(r["F10.7_OBS"]), _number(r["F10.7_OBS_CENTER81"]),
                        _number(r["AP_AVG"]) if r["AP_AVG"] else QUIET_AP)
