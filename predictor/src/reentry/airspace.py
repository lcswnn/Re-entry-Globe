"""Which airspace a place is in, and the chance of a fall over each one."""

import json
from collections import Counter
from dataclasses import dataclass
from pathlib import Path

import numpy as np
import shapely

from .decay import Falls


@dataclass(frozen=True)
class Chance:
    id: str
    name: str
    p: float


@dataclass(frozen=True)
class Moment:
    """The share of falls over one airspace (None for none) in the 10 minutes ending at `hours`."""
    hours: float
    id: str | None
    share: float


class Airspaces:
    """Regions are kept smallest first, so where they overlap the first match is the smallest."""

    def __init__(self, ids: list[str], names: list[str], shapes: list[shapely.Geometry]):
        self._ids, self._names = ids, names
        self._tree = shapely.STRtree(shapes)

    @classmethod
    def load(cls, path: Path | str) -> "Airspaces":
        features = json.loads(Path(path).read_text())["features"]
        features.sort(key=lambda f: f["properties"]["area_km2"])
        shapes = [shapely.make_valid(shapely.geometry.shape(f["geometry"])) for f in features]
        return cls([f["properties"]["id"] for f in features], [f["properties"]["name"] for f in features], shapes)

    def _regions(self, lon: np.ndarray, lat: np.ndarray) -> np.ndarray:
        """Index of each place's region, or -1."""
        place, region = self._tree.query(shapely.points(lon, lat), predicate="intersects")
        nowhere = len(self._ids)
        smallest = np.full(len(lon), nowhere)
        np.minimum.at(smallest, place, region)
        return np.where(smallest == nowhere, -1, smallest)

    def find(self, lon: float, lat: float) -> str | None:
        i = self._regions(np.array([lon], dtype=float), np.array([lat], dtype=float))[0]
        return None if i < 0 else self._ids[i]

    def chances(self, falls: Falls) -> list[Chance]:
        found = Counter(self._regions(falls.lon, falls.lat).tolist())
        found.pop(-1, None)
        return [Chance(self._ids[i], self._names[i], n / len(falls.lon)) for i, n in found.most_common()]

    def moments(self, falls: Falls) -> list[Moment]:
        """The same chances split by time, so that falls can be ruled out as their time passes."""
        ends = np.ceil(falls.hours * 6).astype(int)
        found = Counter(zip(ends.tolist(), self._regions(falls.lon, falls.lat).tolist()))
        return [Moment(end / 6, None if i < 0 else self._ids[i], n / len(falls.lon))
                for (end, i), n in sorted(found.items(), key=lambda f: (f[0][0], self._ids[f[0][1]] if f[0][1] >= 0 else ""))]
