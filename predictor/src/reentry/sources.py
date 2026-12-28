"""Download and read CelesTrak files."""

import csv
import gzip
import io
import math
import urllib.error
import urllib.request
from dataclasses import dataclass
from datetime import date, datetime, timedelta, timezone
from statistics import fmean

DECAYING_URL = "https://celestrak.org/NORAD/elements/gp.php?SPECIAL=DECAYING&FORMAT=csv"
ISS_URL = "https://celestrak.org/NORAD/elements/gp.php?CATNR=25544&FORMAT=csv"
CATALOG_URL = "https://celestrak.org/pub/satcat.csv"
WEATHER_URL = "https://celestrak.org/SpaceData/SW-Last5Years.csv"

QUIET_AP = 10.0
FLUX_RANGE = 50.0, 500.0  # the Sun's radio flux stays within this; NOAA's forecasts have had 0, and 18 for 180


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


@dataclass(frozen=True)
class Weather:
    """Solar activity day by day. Days before the first or after the last are taken to be like it."""
    first: date
    days: tuple[SpaceWeather, ...]

    @property
    def last(self) -> date:
        return self.first + timedelta(days=len(self.days) - 1)

    def nearest(self, day: date) -> date:
        return min(max(day, self.first), self.last)

    def on(self, day: date) -> SpaceWeather:
        return self.days[(self.nearest(day) - self.first).days]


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


def possible_flux(flux: float) -> bool:
    return FLUX_RANGE[0] <= flux <= FLUX_RANGE[1]


def weather_from(daily: dict[date, tuple[float, float]]) -> Weather:
    """From each day's radio flux and storm level. The atmosphere model wants the flux of the day before, and an average
    of the 81 days around, of which the last ones known may be fewer. A missing day repeats the one before it."""
    first, last = min(daily), max(daily)
    flux, ap = [], []
    for i in range((last - first).days + 1):
        f, a = daily.get(first + timedelta(days=i)) or (flux[-1], ap[-1])
        flux.append(f)
        ap.append(a)
    return Weather(first, tuple(
        SpaceWeather(flux[max(0, i - 1)], round(fmean(flux[max(0, i - 40):i + 41]), 1), ap[i]) for i in range(len(flux))))


def daily_weather(text: str) -> dict[date, tuple[float, float]]:
    """Each day's flux and storm level: measured up to about yesterday, then forecast for 45 days.
    The file ends with rough monthly figures, which have no storm level and are left out."""
    daily = {}
    for r in _rows(text, "DATE", "F10.7_OBS", "AP_AVG", "F10.7_DATA_TYPE"):
        if r["F10.7_DATA_TYPE"] == "PRM" or not r["F10.7_OBS"]:
            continue
        try:
            day, flux = date.fromisoformat(r["DATE"]), _number(r["F10.7_OBS"])
            ap = _number(r["AP_AVG"]) if r["AP_AVG"] else QUIET_AP
        except ValueError:
            continue
        if possible_flux(flux):
            daily[day] = flux, ap
    return daily


def parse_weather(text: str, day: date) -> Weather:
    """Every day in the file. It must reach back to the day asked about."""
    daily = daily_weather(text)
    if not daily or min(daily) > day:
        raise SourceError(f"no space weather on or before {day}")
    return weather_from(daily)
