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
