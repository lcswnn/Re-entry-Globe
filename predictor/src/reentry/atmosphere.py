"""Air density by height, averaged around an orbit, day by day.

Heights elsewhere in the model are an orbit's size less Earth's radius at the equator. The air an object
really meets depends on its height above sea level, which differs for two reasons, both handled here:
sea level is 21 km nearer Earth's centre at the poles, and the bulge at the equator makes an orbit's true
size differ by a few km from what its laps per day suggest. Air thickens so fast low down that this
decides the last hours.
"""

from dataclasses import dataclass
from datetime import date, datetime, time, timedelta, timezone

import numpy as np
import pymsis

from .sources import SpaceWeather, Weather

EARTH_RADIUS = 6378.137  # km, at the equator
POLES_LOWER = 21.385  # km
J2 = 1.08263e-3  # strength of the bulge
_TYPICAL_RADIUS = 6560.0  # km; the bulge's effect barely changes over the heights that matter

LOWEST_KM, HIGHEST_KM = 80.0, 1000.0
_HEIGHTS = np.concatenate([np.arange(LOWEST_KM, 400, 4.0), np.arange(400, HIGHEST_KM + 1, 25.0)])
_POINTS = 24  # places sampled around the orbit


@dataclass(frozen=True)
class DensityTable:
    log_density: np.ndarray

    def at(self, alt_km: np.ndarray) -> np.ndarray:
        """Density in kg/m3."""
        return np.exp(np.interp(alt_km, _HEIGHTS, self.log_density))


def height_gain(inc: float, around: np.ndarray) -> np.ndarray:
    """Km to add for the height above sea level, at angles around the orbit from where it crosses the equator."""
    tilt = np.sin(np.radians(inc)) ** 2
    bulge = 0.5 * J2 * EARTH_RADIUS**2 / _TYPICAL_RADIUS
    true_size = 0.5 * bulge * (tilt * np.cos(2 * around) - (2 - 3 * tilt))
    return true_size + POLES_LOWER * tilt * np.sin(around) ** 2


def density_table(inc: float, when: datetime, sw: SpaceWeather) -> DensityTable:
    around = np.linspace(0, 2 * np.pi, _POINTS, endpoint=False)
    lats = np.degrees(np.arcsin(np.sin(np.radians(inc)) * np.sin(around)))
    day = np.array([when.astimezone(timezone.utc).replace(tzinfo=None)], dtype="datetime64[s]")
    total = np.zeros(len(_HEIGHTS))
    for lon, lat, gain in zip(np.degrees(around), lats, height_gain(inc, around)):
        out = pymsis.calculate(day, [lon], [lat], _HEIGHTS + gain, [sw.f107], [sw.f107a], [[sw.ap] * 7], version=2.1)
        total += out.reshape(len(_HEIGHTS), -1)[:, 0]  # column 0 is total mass density
    return DensityTable(np.log(total / _POINTS))


class Air:
    """The air one orbit meets. It swells and shrinks with the Sun's activity, so there is a table for each day's
    noon, worked out when first needed. In between, it changes evenly."""

    def __init__(self, inc: float, weather: Weather):
        self.weather = weather
        self._inc = inc
        self._tables: dict[date, DensityTable] = {}

    def on(self, day: date) -> DensityTable:
        day = self.weather.nearest(day)
        if day not in self._tables:
            noon = datetime.combine(day, time(12), timezone.utc)
            self._tables[day] = density_table(self._inc, noon, self.weather.on(day))
        return self._tables[day]

    def at(self, when: datetime) -> DensityTable:
        """The table for a moment."""
        since_noon = when - timedelta(hours=12)
        share = (since_noon - datetime.combine(since_noon.date(), time(), timezone.utc)) / timedelta(days=1)
        a, b = self.on(since_noon.date()), self.on(since_noon.date() + timedelta(days=1))
        return DensityTable((1 - share) * a.log_density + share * b.log_density)
