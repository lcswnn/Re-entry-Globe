"""Simulate when and where an object falls.

Air drag shrinks the orbit and makes it rounder. The object's drag factor comes from
how fast it has been sinking, and each run varies that factor.

Within this model, multiplying the drag factor by f makes everything happen f
times sooner: time, laps flown and orbit drift are all divided by f at every
height. So one descent is worked out in full, and every run is that descent
rescaled. This gives the same answer as stepping each run separately.
"""

import math
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone

import numpy as np

from .atmosphere import EARTH_RADIUS, J2, DensityTable
from .sources import Orbit

MU = 398600.4418  # km3/s2
END_KM = 80.0  # the fall counts as re-entry here
MOST_ECCENTRIC = 0.03  # past falls show the model fails beyond this
HISTORY = timedelta(days=2)  # how far back earlier orbits help to measure drag
SHORTEST_GAP = timedelta(hours=6)
LONGEST_DAYS = 40
PUBLISHED_LAG = 1.14  # published decay rates trail a fall that is speeding up; measured on the older past falls
HIGHEST_START_KM = 400.0  # anything higher is not falling soon
SIGMA = 0.17  # spread of the drag factor between runs; chosen by backtest.py


@dataclass(frozen=True)
class Spot:
    hours: float
    lon: float
    lat: float


@dataclass(frozen=True)
class Falls:
    """Every run's fall. Hours count from the orbit's epoch; run 0 is the most likely one."""
    hours: np.ndarray
    lon: np.ndarray
    lat: np.ndarray
    nominal: Spot
    low_h: float
    high_h: float
    margin_h: float
    drag: float  # m2/kg, of the most likely fall
    sigma: float = SIGMA


@dataclass(frozen=True)
class Skipped:
    reason: str


class NotDue(Skipped):
    """Nothing is wrong; the object is just not falling soon."""


@dataclass(frozen=True)
class PathPoint:
    hours: float
    lon: float
    lat: float
    weight: float


@dataclass(frozen=True)
class TrackPoint:
    hours: float
    lon: float
    lat: float
    alt_km: float


@dataclass(frozen=True)
class _Descent:
    """The fall from the starting orbit until its low point is at END_KM, for a drag factor of 1 m2/kg.

    Times and angles for another drag factor are these divided by it.
    """
    seconds: np.ndarray
    a: np.ndarray  # half the orbit's long axis, km
    ecc: np.ndarray
    turned: np.ndarray  # radians travelled around the orbit (mean anomaly)
    swung: np.ndarray  # radians the low point has moved round within the orbit's plane
    drifted: np.ndarray  # radians the plane itself has swung


def _start_radius(orbit: Orbit) -> float:
    n = orbit.mean_motion * 2 * math.pi / 86400
    return (MU / n**2) ** (1 / 3)


_COS_E = np.cos((np.arange(64) + 0.5) * math.pi / 64)  # points around half the orbit; the other half mirrors it


def _shrinking(a: float, ecc: float, table: DensityTable) -> tuple[float, float]:
    """How fast drag shrinks and rounds the orbit, averaged over a lap: km/s and 1/s, for a drag factor of 1."""
    w = 1 - ecc * _COS_E
    speed = np.sqrt(MU * (2 / (a * w) - 1 / a))
    push = w * table.at(a * w - EARTH_RADIUS) * speed * 1e3
    return float((push * speed**2).mean()) * a * a / MU, float((push * (ecc + (_COS_E - ecc) / w)).mean())


def _descend(orbit: Orbit, table: DensityTable) -> _Descent:
    a, ecc = _start_radius(orbit), orbit.ecc
    end = EARTH_RADIUS + END_KM
    cos_i = math.cos(math.radians(orbit.inc))
    rows = [(0.0, a, ecc, 0.0, 0.0, 0.0)]
    while a * (1 - ecc) > end:
        step = max(0.2, 0.02 * a * ecc)  # km; a stretched orbit's low point changes far more slowly than its size
        down, rounder = _shrinking(a, ecc, table)
        mid, mid_ecc = a - step / 2, max(0.0, ecc - step / 2 * rounder / down)
        down, rounder = _shrinking(mid, mid_ecc, table)
        dt = step / down
        n = math.sqrt(MU / mid**3)
        bulge = 0.75 * J2 * n * (EARTH_RADIUS / (mid * (1 - mid_ecc**2))) ** 2
        t, _, _, turned, swung, drifted = rows[-1]
        a, ecc = a - step, max(0.0, ecc - step * rounder / down)
        rows.append((t + dt, a, ecc, turned + n * dt, swung + bulge * (5 * cos_i**2 - 1) * dt,
                     drifted - 2 * bulge * cos_i * dt))
    table_of = np.array(rows)
    low = table_of[:, 1] * (1 - table_of[:, 2])
    if len(rows) > 1:  # stop exactly at the end height
        k = (low[-2] - end) / (low[-2] - low[-1])
        table_of[-1] = table_of[-2] + k * (table_of[-1] - table_of[-2])
    return _Descent(*table_of.T)


def _measured_drag(orbit: Orbit, table: DensityTable, earlier: Sequence[Orbit]) -> float:
    """Drag factor in m2/kg. The published rate of decay, corrected for its lag, gives one estimate,
    and how far the orbit really shrank over the last two days gives another. On past falls their average beat either alone.
    """
    a = _start_radius(orbit)
    published = PUBLISHED_LAG * 2 / 3 * a * 2 * orbit.ndot / orbit.mean_motion / 86400 / _shrinking(a, orbit.ecc, table)[0]
    recent = [o for o in earlier if timedelta(0) < orbit.epoch - o.epoch <= HISTORY] + [orbit]
    highest = max(recent, key=_start_radius)
    d = _descend(highest, table)
    when = np.array([(o.epoch - orbit.epoch).total_seconds() for o in recent])
    reached = np.interp([-_start_radius(o) for o in recent], -d.a, d.seconds)  # time to get there at drag 1
    i, j = np.triu_indices(len(recent), 1)
    gap = when[j] - when[i]
    far = np.abs(gap) >= SHORTEST_GAP.total_seconds()  # closer pairs are mostly noise
    if not far.any():
        return published
    seen = float(np.median((reached[j] - reached[i])[far] / gap[far]))  # the median ignores a few bad orbits
    return math.sqrt(published * seen) if seen > 0 else published


def _sidereal(epoch: datetime, seconds: np.ndarray) -> np.ndarray:
    j2000 = datetime(2000, 1, 1, 12, tzinfo=timezone.utc)
    days = (epoch - j2000).total_seconds() / 86400 + seconds / 86400
    return np.radians(280.46061837 + 360.98564736629 * days)


def _around(mean: np.ndarray, ecc) -> tuple[np.ndarray, np.ndarray]:
    """For a mean anomaly: the true angle from the low point, and the distance as a share of a."""
    e = mean
    for _ in range(5):
        e = mean + ecc * np.sin(e)
    return e + 2 * np.arctan2(ecc * np.sin(e), 1 + np.sqrt(1 - ecc**2) - ecc * np.cos(e)), 1 - ecc * np.cos(e)


def _place(orbit: Orbit, seconds, turned, swung, drifted, ecc) -> tuple[np.ndarray, np.ndarray]:
    inc = math.radians(orbit.inc)
    u = math.radians(orbit.argp) + swung + _around(math.radians(orbit.mean_anom) + turned, ecc)[0]
    lat = np.arcsin(math.sin(inc) * np.sin(u))
    lon = (np.arctan2(math.cos(inc) * np.sin(u), np.cos(u))
           + math.radians(orbit.raan) + drifted - _sidereal(orbit.epoch, seconds))
    return (np.degrees(lon) + 180) % 360 - 180, np.degrees(lat)


def _problem(orbit: Orbit) -> str | None:
    if not (math.isfinite(orbit.mean_motion) and orbit.mean_motion > 0):
        return "orbit data has no usable speed"
    if not 0 <= orbit.ecc <= MOST_ECCENTRIC:
        return "orbit is still too stretched for this model"
    height = _start_radius(orbit) * (1 - orbit.ecc) - EARTH_RADIUS
    if not END_KM < height <= HIGHEST_START_KM:
        return f"lowest height of {height:.0f} km is outside the model"
    if not (math.isfinite(orbit.ndot) and orbit.ndot > 0):
        return "orbit is not shrinking"
    return None


def _end_places(orbit: Orbit, d: _Descent, drags: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    return _place(orbit, *(x[-1] / drags for x in (d.seconds, d.turned, d.swung, d.drifted)), d.ecc[-1])


def simulate(orbit: Orbit, table: DensityTable, runs: int = 4000, seed: int = 1,
             sigma: float = SIGMA, drag: float | None = None, after_h: float = 0,
             earlier: Sequence[Orbit] = ()) -> Falls | Skipped:
    """Simulate many falls. With after_h, the object is taken to be still up that many hours after its
    orbit's epoch, so falls before then are replaced by later ones, and the middle one is the most likely.
    Once the whole window has passed, nothing is replaced: the object has most likely fallen.
    """
    if reason := _problem(orbit):
        return Skipped(reason)
    d = _descend(orbit, table)
    drag = drag or _measured_drag(orbit, table, earlier)
    nominal_h = d.seconds[-1] / drag / 3600
    if nominal_h > LONGEST_DAYS * 24:
        return NotDue(f"not due within {LONGEST_DAYS} days")
    rng = np.random.default_rng(seed)
    factor = np.exp(rng.normal(0, sigma, runs))
    factor[0] = 1
    if after_h <= np.percentile(nominal_h / factor, 97.5):
        kept = factor[nominal_h / factor > after_h]
        if len(kept) < runs:
            while len(kept) < runs:
                more = np.exp(rng.normal(0, sigma, runs))
                kept = np.append(kept, more[nominal_h / more > after_h])
            factor = kept[:runs]
            factor[0] = np.median(factor)
    drags = drag * factor
    seconds = d.seconds[-1] / drags
    lon, lat = _end_places(orbit, d, drags)
    hours = seconds / 3600
    low, high = (float(x) for x in np.percentile(hours, [2.5, 97.5]))
    return Falls(hours, lon, lat, Spot(float(hours[0]), float(lon[0]), float(lat[0])),
                 low, high, (high - low) / 2, float(drags[0]), sigma)


def possible_path(orbit: Orbit, table: DensityTable, falls: Falls, earlier: Sequence[Orbit] = ()) -> list[PathPoint]:
    """Where it would fall for each minute of the window, weighted by how likely that minute is."""
    d = _descend(orbit, table)
    hours = falls.low_h + np.arange(int((falls.high_h - falls.low_h) * 60) + 1) / 60
    drags = d.seconds[-1] / (hours * 3600)
    lon, lat = _end_places(orbit, d, drags)
    factor = drags / _measured_drag(orbit, table, earlier)
    weight = np.exp(-np.log(factor) ** 2 / (2 * falls.sigma**2)) / hours
    weight /= weight.sum()
    return [PathPoint(*map(float, p)) for p in zip(hours, lon, lat, weight)]


def nominal_track(orbit: Orbit, table: DensityTable, ends_at_h: float | None = None,
                  earlier: Sequence[Orbit] = ()) -> list[TrackPoint]:
    """The most likely fall: a point every 2 minutes, then the end.

    For a past fall, ends_at_h gives the true time, and the drag is set to match it.
    """
    d = _descend(orbit, table)
    drag = d.seconds[-1] / (ends_at_h * 3600) if ends_at_h else _measured_drag(orbit, table, earlier)
    last = d.seconds[-1] / drag
    seconds = np.append(np.arange(0, last - 1e-6, 120), last)
    turned, swung, drifted = (np.interp(seconds * drag, d.seconds, y) / drag for y in (d.turned, d.swung, d.drifted))
    a, ecc = (np.interp(seconds * drag, d.seconds, y) for y in (d.a, d.ecc))
    lon, lat = _place(orbit, seconds, turned, swung, drifted, ecc)
    height = a * _around(math.radians(orbit.mean_anom) + turned, ecc)[1] - EARTH_RADIUS
    return [TrackPoint(*map(float, p)) for p in zip(seconds / 3600, lon, lat, height)]
