"""Simulate when and where an object falls.

The orbit is treated as a circle that air drag shrinks. The object's drag factor
comes from how fast it is sinking now, and each run varies that factor.

Within this model, multiplying the drag factor by f makes everything happen f
times sooner: time, laps flown and orbit drift are all divided by f at every
height. So one descent is worked out in full, and every run is that descent
rescaled. This gives the same answer as stepping each run separately.
"""

import math
from dataclasses import dataclass
from datetime import datetime, timezone

import numpy as np

from .atmosphere import HIGHEST_KM, DensityTable
from .sources import Orbit

MU = 398600.4418  # km3/s2
EARTH_RADIUS = 6378.137  # km
J2 = 1.08263e-3
END_KM = 80.0  # the fall counts as re-entry here
MOST_ECCENTRIC = 0.01  # past falls show the circular-orbit assumption fails beyond this
LONGEST_DAYS = 40
SIGMA = 0.18  # spread of the drag factor between runs
HEIGHT_STEP_KM = 0.05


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
    """The most likely fall, from the starting height down to END_KM."""
    seconds: np.ndarray
    height: np.ndarray
    turned: np.ndarray  # radians travelled around the orbit
    drifted: np.ndarray  # radians the orbit's plane has swung


def _start_radius(orbit: Orbit) -> float:
    n = orbit.mean_motion * 2 * math.pi / 86400
    return (MU / n**2) ** (1 / 3)


def _measured_drag(orbit: Orbit, table: DensityTable) -> float:
    """Drag factor in m2/kg that explains the published rate of decay."""
    a = _start_radius(orbit)
    sinking = 2 / 3 * a * 2 * orbit.ndot / orbit.mean_motion / 86400  # km/s
    return sinking * 1e3 / (float(table.at(np.array(a - EARTH_RADIUS))) * math.sqrt(MU * a) * 1e6)


def _descend(orbit: Orbit, table: DensityTable, drag: float) -> _Descent:
    top = _start_radius(orbit)
    bottom = EARTH_RADIUS + END_KM
    a = np.linspace(top, bottom, max(2, math.ceil((top - bottom) / HEIGHT_STEP_KM) + 1))
    sinking = table.at(a - EARTH_RADIUS) * drag * np.sqrt(MU * a) * 1e3  # km/s
    n = np.sqrt(MU / a**3)
    swing = -1.5 * J2 * n * (EARTH_RADIUS / a) ** 2 * math.cos(math.radians(orbit.inc))

    def add_up(rate):  # total of rate over time, using dt = da / sinking
        y = rate / sinking
        return np.concatenate([[0.0], np.cumsum((y[1:] + y[:-1]) / 2 * -np.diff(a))])

    return _Descent(add_up(np.ones_like(a)), a - EARTH_RADIUS, add_up(n), add_up(swing))


def _sidereal(epoch: datetime, seconds: np.ndarray) -> np.ndarray:
    j2000 = datetime(2000, 1, 1, 12, tzinfo=timezone.utc)
    days = (epoch - j2000).total_seconds() / 86400 + seconds / 86400
    return np.radians(280.46061837 + 360.98564736629 * days)


def _place(orbit: Orbit, seconds, turned, drifted) -> tuple[np.ndarray, np.ndarray]:
    inc = math.radians(orbit.inc)
    u = math.radians(orbit.argp + orbit.mean_anom) + turned
    lat = np.arcsin(math.sin(inc) * np.sin(u))
    lon = (np.arctan2(math.cos(inc) * np.sin(u), np.cos(u))
           + math.radians(orbit.raan) + drifted - _sidereal(orbit.epoch, seconds))
    return (np.degrees(lon) + 180) % 360 - 180, np.degrees(lat)


def _problem(orbit: Orbit) -> str | None:
    if not (math.isfinite(orbit.mean_motion) and orbit.mean_motion > 0):
        return "orbit data has no usable speed"
    height = _start_radius(orbit) - EARTH_RADIUS
    if not END_KM < height <= HIGHEST_KM:
        return f"height of {height:.0f} km is outside the model"
    if not orbit.ecc <= MOST_ECCENTRIC:
        return "orbit is still too stretched for this model"
    if not (math.isfinite(orbit.ndot) and orbit.ndot > 0):
        return "orbit is not shrinking"
    return None


def simulate(orbit: Orbit, table: DensityTable, runs: int = 4000, seed: int = 1,
             sigma: float = SIGMA, drag: float | None = None, after_h: float = 0) -> Falls | Skipped:
    """Simulate many falls. With after_h, the object is taken to be still up that many hours after its
    orbit's epoch, so falls before then are replaced by later ones, and the middle one is the most likely.
    Once the whole window has passed, nothing is replaced: the object has most likely fallen.
    """
    if reason := _problem(orbit):
        return Skipped(reason)
    d = _descend(orbit, table, drag or _measured_drag(orbit, table))
    if d.seconds[-1] > LONGEST_DAYS * 86400:
        return NotDue(f"not due within {LONGEST_DAYS} days")
    rng = np.random.default_rng(seed)
    factor = np.exp(rng.normal(0, sigma, runs))
    factor[0] = 1
    nominal_h = d.seconds[-1] / 3600
    if after_h <= np.percentile(nominal_h / factor, 97.5):
        kept = factor[nominal_h / factor > after_h]
        if len(kept) < runs:
            while len(kept) < runs:
                more = np.exp(rng.normal(0, sigma, runs))
                kept = np.append(kept, more[nominal_h / more > after_h])
            factor = kept[:runs]
            factor[0] = np.median(factor)
    seconds = d.seconds[-1] / factor
    lon, lat = _place(orbit, seconds, d.turned[-1] / factor, d.drifted[-1] / factor)
    hours = seconds / 3600
    low, high = (float(x) for x in np.percentile(hours, [2.5, 97.5]))
    return Falls(hours, lon, lat, Spot(float(hours[0]), float(lon[0]), float(lat[0])),
                 low, high, (high - low) / 2, sigma)


def possible_path(orbit: Orbit, table: DensityTable, falls: Falls) -> list[PathPoint]:
    """Where it would fall for each minute of the window, weighted by how likely that minute is."""
    d = _descend(orbit, table, _measured_drag(orbit, table))
    hours = falls.low_h + np.arange(int((falls.high_h - falls.low_h) * 60) + 1) / 60
    factor = d.seconds[-1] / (hours * 3600)
    lon, lat = _place(orbit, hours * 3600, d.turned[-1] / factor, d.drifted[-1] / factor)
    weight = np.exp(-np.log(factor) ** 2 / (2 * falls.sigma**2)) / hours
    weight /= weight.sum()
    return [PathPoint(*map(float, p)) for p in zip(hours, lon, lat, weight)]


def nominal_track(orbit: Orbit, table: DensityTable, ends_at_h: float | None = None) -> list[TrackPoint]:
    """The most likely fall: a point every 2 minutes, then the end.

    For a past fall, ends_at_h gives the true time, and the drag is set to match it.
    """
    drag = _measured_drag(orbit, table)
    d = _descend(orbit, table, drag)
    if ends_at_h is not None:
        d = _descend(orbit, table, drag * d.seconds[-1] / (ends_at_h * 3600))
    seconds = np.append(np.arange(0, d.seconds[-1] - 1e-6, 120), d.seconds[-1])
    turned, drifted, height = (np.interp(seconds, d.seconds, y) for y in (d.turned, d.drifted, d.height))
    lon, lat = _place(orbit, seconds, turned, drifted)
    return [TrackPoint(*map(float, p)) for p in zip(seconds / 3600, lon, lat, height)]
