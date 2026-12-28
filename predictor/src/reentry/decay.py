"""Simulate when and where an object falls.

Air drag shrinks the orbit and makes it rounder. The object's drag factor comes from
how fast it has been sinking, and each run varies that factor.

Every run passes through the same shrinking orbits, one after the other. What
differs is how long each takes, which depends on the run's drag factor and on
the air at that moment: storms on the Sun thicken it for a day or two. So the
orbits are worked out once, and all runs step through them together.
"""

import math
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import date, datetime, time, timedelta, timezone

import numpy as np

from .atmosphere import EARTH_RADIUS, J2, Air, DensityTable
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
class _Flight:
    """When each run reached the end or, with every step kept, each step (rows) of each run (columns)."""
    seconds: np.ndarray
    turned: np.ndarray  # radians travelled around the orbit (mean anomaly)
    swung: np.ndarray  # radians the low point has moved round within the orbit's plane
    drifted: np.ndarray  # radians the plane itself has swung


def _start_radius(orbit: Orbit) -> float:
    n = orbit.mean_motion * 2 * math.pi / 86400
    return (MU / n**2) ** (1 / 3)


_COS_E = np.cos((np.arange(64) + 0.5) * math.pi / 64)  # points around half the orbit; the other half mirrors it


def _shrinking(a, ecc, table: DensityTable):
    """How fast drag shrinks and rounds the orbit, averaged over a lap: km/s and 1/s, for a drag factor of 1 m2/kg.
    Takes one orbit or many.
    """
    a, ecc = np.asarray(a, dtype=float)[..., None], np.asarray(ecc, dtype=float)[..., None]
    w = 1 - ecc * _COS_E
    speed = np.sqrt(MU * (2 / (a * w) - 1 / a))
    push = w * table.at(a * w - EARTH_RADIUS) * speed * 1e3
    return (push * speed**2).mean(-1) * a[..., 0]**2 / MU, (push * (ecc + (_COS_E - ecc) / w)).mean(-1)


class _Descent:
    """The orbits passed through from the starting one until the low point is at END_KM.

    How the orbit rounds out on the way depends on the air only through how it thins with height, which
    changes little from day to day, so the starting day's air decides it.
    """

    def __init__(self, orbit: Orbit, air: Air):
        self._air = air
        noon = datetime.combine(orbit.epoch.date(), time(12), timezone.utc)
        self._day0 = orbit.epoch.date()
        self._start = (orbit.epoch - noon) / timedelta(days=1)  # days from day0's noon to the orbit's epoch
        table = air.at(orbit.epoch)
        a, ecc = _start_radius(orbit), orbit.ecc
        end = EARTH_RADIUS + END_KM
        rows, middles = [(a, ecc)], []
        while a * (1 - ecc) > end:
            step = max(0.2, 0.02 * a * ecc)  # km; a stretched orbit's low point changes far more slowly than its size
            down, rounder = _shrinking(a, ecc, table)
            mid, mid_ecc = a - step / 2, max(0.0, ecc - step / 2 * rounder / down)
            down, rounder = _shrinking(mid, mid_ecc, table)
            a, ecc = a - step, max(0.0, ecc - step * rounder / down)
            rows.append((a, ecc))
            middles.append((mid, mid_ecc, step))
        rows, middles = np.array(rows, dtype=float), np.array(middles, dtype=float).reshape(-1, 3)
        if len(middles):  # stop exactly at the end height
            low = rows[:, 0] * (1 - rows[:, 1])
            k = (low[-2] - end) / (low[-2] - low[-1])
            rows[-1] = rows[-2] + k * (rows[-1] - rows[-2])
            middles[-1, 2] *= k
        self.a, self.ecc = rows.T  # half the orbit's long axis in km, and how stretched it is
        self._mid, self._mid_ecc, self._km = middles.T
        cos_i = math.cos(math.radians(orbit.inc))
        self._turning = np.sqrt(MU / self._mid**3)
        bulge = 0.75 * J2 * self._turning * (EARTH_RADIUS / (self._mid * (1 - self._mid_ecc**2))) ** 2
        self._swinging, self._drifting = bulge * (5 * cos_i**2 - 1), -2 * bulge * cos_i
        self._paces: dict[date, np.ndarray] = {}

    def _pace_on(self, day: date) -> np.ndarray:
        """Steps per second for a drag factor of 1, in the air of that day's noon."""
        day = self._air.weather.nearest(day)
        if day not in self._paces:
            self._paces[day] = _shrinking(self._mid, self._mid_ecc, self._air.on(day))[0] / self._km
        return self._paces[day]

    def _pace_at(self, step: int, seconds: np.ndarray) -> np.ndarray:
        """The same for one step, that many seconds after the orbit's epoch."""
        days = np.clip(seconds / 86400 + self._start, -LONGEST_DAYS, 3 * LONGEST_DAYS)
        whole = np.floor(days).astype(int)
        first, last = int(whole.min()), int(whole.max())
        pace = np.array([self._pace_on(self._day0 + timedelta(days=n))[step] for n in range(first, last + 2)])
        share = days - whole
        return (1 - share) * pace[whole - first] + share * pace[whole - first + 1]

    def fly(self, drags, every_step: bool = False) -> _Flight:
        """Step through the orbits with each of these drag factors, in m2/kg."""
        drags = np.atleast_1d(np.asarray(drags, dtype=float))
        now = np.zeros((4, len(drags)))
        kept = [now]
        for k in range(len(self._mid)):
            half = 0.5 / (drags * self._pace_at(k, now[0]))
            dt = 1 / (drags * self._pace_at(k, now[0] + half))  # the air halfway through the step
            now = now + dt * np.array([1, self._turning[k], self._swinging[k], self._drifting[k]])[:, None]
            if every_step:
                kept.append(now)
        return _Flight(*(np.array(kept).transpose(1, 0, 2) if every_step else now))

    def drag_for(self, hours, near: float) -> np.ndarray:
        """The drag factors that end the fall after these many hours. `near` is a rough guess at them."""
        hours = np.atleast_1d(np.asarray(hours, dtype=float))
        spread = np.exp(np.linspace(-1, 1, 41))
        for _ in range(8):
            tried = near * spread
            took = self.fly(tried).seconds / 3600
            if took[-1] <= hours.min() and hours.max() <= took[0]:
                break
            near *= took[20] / math.sqrt(hours.min() * hours.max())
            spread = np.exp(np.linspace(-1, 1, 41) * (1 + abs(math.log(hours.max() / hours.min()))))
        drags = np.exp(np.interp(-np.log(hours), -np.log(took), np.log(tried)))
        for _ in range(3):  # then close in: the time is nearly inverse to the drag
            drags *= self.fly(drags).seconds / 3600 / hours
        return drags

    def drag_shown(self, when: np.ndarray, sizes: np.ndarray) -> float | None:
        """The drag factor that shrank the orbit as seen: `sizes` (a, in km) at `when` (seconds from the orbit's epoch)."""
        order = np.argsort(when)
        when, sizes = when[order], sizes[order]
        shrunk = np.minimum.accumulate(sizes)
        passed = np.interp(-self._mid, -shrunk, when)  # when it went through each step, by those sightings
        took = np.array([1 / self._pace_at(k, np.array([t]))[0] for k, t in enumerate(passed)])
        reached = np.interp(-sizes, -self.a, np.append(0, np.cumsum(took)))  # time to get there at drag 1
        i, j = np.triu_indices(len(when), 1)
        gap = when[j] - when[i]
        far = gap >= SHORTEST_GAP.total_seconds()  # closer pairs are mostly noise
        if not far.any():
            return None
        return float(np.median((reached[j] - reached[i])[far] / gap[far]))  # the median ignores a few bad orbits


def _measured_drag(orbit: Orbit, air: Air, earlier: Sequence[Orbit]) -> float:
    """Drag factor in m2/kg. The published rate of decay, corrected for its lag, gives one estimate,
    and how far the orbit really shrank over the last two days gives another. On past falls their average beat either alone.
    """
    a = _start_radius(orbit)
    published = float(PUBLISHED_LAG * 2 / 3 * a * 2 * orbit.ndot / orbit.mean_motion / 86400
                      / _shrinking(a, orbit.ecc, air.at(orbit.epoch))[0])
    recent = [o for o in earlier if timedelta(0) < orbit.epoch - o.epoch <= HISTORY] + [orbit]
    highest = max(recent, key=_start_radius)
    d = _Descent(highest, air)
    seen = d.drag_shown(np.array([(o.epoch - highest.epoch).total_seconds() for o in recent]),
                        np.array([_start_radius(o) for o in recent]))
    return math.sqrt(published * seen) if seen and seen > 0 else published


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


def _end_places(orbit: Orbit, d: _Descent, f: _Flight) -> tuple[np.ndarray, np.ndarray]:
    return _place(orbit, f.seconds, f.turned, f.swung, f.drifted, d.ecc[-1])


def simulate(orbit: Orbit, air: Air, runs: int = 4000, seed: int = 1,
             sigma: float = SIGMA, drag: float | None = None, after_h: float = 0,
             earlier: Sequence[Orbit] = ()) -> Falls | Skipped:
    """Simulate many falls. With after_h, the object is known to be still up that many hours after its
    orbit's epoch, so falls before then are replaced by later ones, and the middle one is the most likely.
    Once the whole window has passed, nothing is replaced: the object has most likely fallen.
    """
    if reason := _problem(orbit):
        return Skipped(reason)
    d = _Descent(orbit, air)
    drag = drag or _measured_drag(orbit, air, earlier)
    if d.fly(drag).seconds[0] > LONGEST_DAYS * 86400:
        return NotDue(f"not due within {LONGEST_DAYS} days")
    rng = np.random.default_rng(seed)
    factor = np.exp(rng.normal(0, sigma, runs))
    factor[0] = 1
    flight = d.fly(drag * factor)
    if after_h and flight.seconds.min() <= after_h * 3600 <= np.percentile(flight.seconds, 97.5):
        most = d.drag_for(after_h, drag)[0] / drag  # any more drag, and it would be down already
        kept = factor[factor < most]
        while len(kept) < runs:
            more = np.exp(rng.normal(0, sigma, runs))
            kept = np.append(kept, more[more < most])
        factor = kept[:runs]
        factor[0] = np.median(factor)
        flight = d.fly(drag * factor)
    lon, lat = _end_places(orbit, d, flight)
    hours = flight.seconds / 3600
    low, high = (float(x) for x in np.percentile(hours, [2.5, 97.5]))
    return Falls(hours, lon, lat, Spot(float(hours[0]), float(lon[0]), float(lat[0])),
                 low, high, (high - low) / 2, float(drag * factor[0]), sigma)


def possible_path(orbit: Orbit, air: Air, falls: Falls, earlier: Sequence[Orbit] = ()) -> list[PathPoint]:
    """Where it would fall for each minute of the window, weighted by how likely that minute is."""
    d = _Descent(orbit, air)
    hours = falls.low_h + np.arange(int((falls.high_h - falls.low_h) * 60) + 1) / 60
    drags = d.drag_for(hours, falls.drag)
    lon, lat = _end_places(orbit, d, d.fly(drags))
    factor = np.log(drags / _measured_drag(orbit, air, earlier))
    weight = np.exp(-factor ** 2 / (2 * falls.sigma**2)) * np.abs(np.gradient(factor, hours) if len(hours) > 1 else 1)
    weight /= weight.sum()
    return [PathPoint(*map(float, p)) for p in zip(hours, lon, lat, weight)]


def nominal_track(orbit: Orbit, air: Air, ends_at_h: float | None = None,
                  earlier: Sequence[Orbit] = ()) -> list[TrackPoint]:
    """The most likely fall: a point every 2 minutes, then the end.

    For a past fall, ends_at_h gives the true time, and the drag is set to match it.
    """
    d = _Descent(orbit, air)
    drag = _measured_drag(orbit, air, earlier)
    if ends_at_h:
        drag = d.drag_for(ends_at_h, drag)[0]
    f = d.fly(drag, every_step=True)
    passed = f.seconds[:, 0]
    seconds = np.append(np.arange(0, passed[-1] - 1e-6, 120), passed[-1])
    turned, swung, drifted = (np.interp(seconds, passed, y[:, 0]) for y in (f.turned, f.swung, f.drifted))
    a, ecc = (np.interp(seconds, passed, y) for y in (d.a, d.ecc))
    lon, lat = _place(orbit, seconds, turned, swung, drifted, ecc)
    height = a * _around(math.radians(orbit.mean_anom) + turned, ecc)[1] - EARTH_RADIUS
    return [TrackPoint(*map(float, p)) for p in zip(seconds / 3600, lon, lat, height)]
