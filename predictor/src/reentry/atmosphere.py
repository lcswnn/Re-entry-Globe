"""Air density by height, averaged around an orbit."""

from dataclasses import dataclass
from datetime import datetime, timezone

import numpy as np
import pymsis

from .sources import SpaceWeather

LOWEST_KM, HIGHEST_KM = 80.0, 1000.0
_HEIGHTS = np.concatenate([np.arange(LOWEST_KM, 400, 4.0), np.arange(400, HIGHEST_KM + 1, 25.0)])
_POINTS = 24  # places sampled around the orbit


@dataclass(frozen=True)
class DensityTable:
    log_density: np.ndarray

    def at(self, alt_km: np.ndarray) -> np.ndarray:
        """Density in kg/m3."""
        return np.exp(np.interp(alt_km, _HEIGHTS, self.log_density))


def density_table(inc: float, when: datetime, sw: SpaceWeather) -> DensityTable:
    around = np.linspace(0, 2 * np.pi, _POINTS, endpoint=False)
    lats = np.degrees(np.arcsin(np.sin(np.radians(inc)) * np.sin(around)))
    day = np.array([when.astimezone(timezone.utc).replace(tzinfo=None)], dtype="datetime64[s]")
    total = np.zeros(len(_HEIGHTS))
    for lon, lat in zip(np.degrees(around), lats):
        out = pymsis.calculate(day, [lon], [lat], _HEIGHTS, [sw.f107], [sw.f107a], [[sw.ap] * 7], version=2.1)
        total += out.reshape(len(_HEIGHTS), -1)[:, 0]  # column 0 is total mass density
    return DensityTable(np.log(total / _POINTS))
