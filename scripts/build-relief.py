"""Makes data/relief.json: lines of equal height on land and depth at sea, for the globe's faint contours.

Heights: NOAA's ETOPO1 (public, free to reuse), thinned to one point every quarter of a degree:
  curl -g -o etopo.csv "https://coastwatch.pfeg.noaa.gov/erddap/griddap/etopo180.csv?altitude[(-90):15:(90)][(-180):15:(180)]"
Needs: pip install numpy scipy contourpy shapely
Run:   python scripts/build-relief.py etopo.csv data/relief.json
"""
import json
import sys

import numpy as np
from contourpy import contour_generator
from scipy.ndimage import gaussian_filter1d
from shapely import LineString

STEP = 0.25  # degrees between points
SOFT = 0.6  # degrees of blur, so the lines are broad shapes rather than every ridge
LAND = [400, 1000, 1800, 2800, 4200]  # metres
SEA = [-1500, -3200, -4500, -5500]

lat, lon = np.linspace(-90, 90, 721), np.linspace(-180, 180, 1441)


def blur(z):
    """The same width on the ground at every latitude, and joined across the date line."""
    z = gaussian_filter1d(z, SOFT / STEP, axis=0, mode="nearest")
    rows = [gaussian_filter1d(row[:-1], min(200, SOFT / STEP / max(0.03, np.cos(np.radians(a)))), mode="wrap") for row, a in zip(z, lat)]
    return np.array([[*row, row[0]] for row in rows])


def lines(z, levels, shortest):
    """Each line as whole hundredths of a degree: the first point, then the step to each next one."""
    found = []
    for level in levels:
        for whole in contour_generator(lon, lat, z).lines(level):
            crowded = np.flatnonzero(np.abs(whole[:, 1]) >= 86)  # near the poles: cut the line there
            for line in np.split(whole, np.unique([*crowded, *(crowded + 1)])):
                if len(line) < 4:
                    continue
                d = np.diff(line, axis=0)
                if np.hypot(d[:, 0] * np.cos(np.radians(line[1:, 1])), d[:, 1]).sum() < shortest:
                    continue
                p = np.rint(np.array(LineString(line).simplify(0.025).coords) * 100).astype(int)
                found.append([int(n) for n in np.concatenate([p[:1], np.diff(p, axis=0)]).ravel()])
    return found


heights = blur(np.loadtxt(sys.argv[1], delimiter=",", skiprows=2, usecols=2).reshape(721, 1441))
relief = {"land": lines(heights, LAND, 5), "sea": lines(heights, SEA, 10)}
with open(sys.argv[2], "w") as f:
    json.dump(relief, f, separators=(",", ":"))
print({k: (len(v), sum(map(len, v)) // 2) for k, v in relief.items()})
