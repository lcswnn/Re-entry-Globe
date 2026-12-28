"""Weights, and when and where things fell, from GCAT: Jonathan McDowell's General Catalog of Artificial Space Objects.

https://planet4589.org/space/gcat, CC BY 4.0. It is large and changes every few days, so each file is asked for at most once a day.
"""

import csv
import io
import math
import re
from collections.abc import Iterable
from dataclasses import dataclass
from datetime import datetime, timezone

from .sources import SourceError

FILES = "https://planet4589.org/space/gcat/tsv/cat/"
# Each file holds the catalogue numbers below its limit that the one before it does not.
LIMITS = ((70_000, "satcat.tsv"), (100_000, "satcat070k.tsv"), (270_000, "satcat100k.tsv"), (math.inf, "satcat270k.tsv"))

_TIMED = re.compile(r"(\d{4} [A-Z][a-z]{2} \d{1,2} \d{4})(:\d\d)?$")  # a "?" at the end marks a guess, which is not used
_COORDINATE = re.compile(r"(\d+(?:\.\d+)?)([NSEW])$")


@dataclass(frozen=True)
class PublicFall:
    at: datetime
    lon: float | None  # it often gives no place, and otherwise one to about a degree
    lat: float | None


@dataclass(frozen=True)
class Details:
    norad: int
    mass_kg: float | None  # without fuel; often the catalogue's own estimate, good to about 20%
    fall: PublicFall | None


def files_for(norads: Iterable[int]) -> list[str]:
    """The addresses of the files that hold these objects."""
    needed = {next(name for limit, name in LIMITS if n < limit) for n in norads}
    return [FILES + name for _, name in LIMITS if name in needed]


def _place(text: str) -> tuple[float, float] | None:
    """Longitude and latitude from "95E 78N", in either order. None for a name, or for a place marked as a guess."""
    found = {}
    for part in text.split():
        if not (m := _COORDINATE.match(part)):
            return None
        value, side = float(m[1]), m[2]
        found["lat" if side in "NS" else "lon"] = -value if side in "SW" else value
    if found.keys() != {"lon", "lat"} or abs(found["lon"]) > 180 or abs(found["lat"]) > 90:
        return None
    return found["lon"], found["lat"]


def _fall(row: dict[str, str]) -> PublicFall | None:
    """Only falls it gives a time for, and is sure of."""
    if row["Status"] != "R" or not (m := _TIMED.match(" ".join(row["DDate"].split()))):
        return None
    try:
        at = datetime.strptime(m[1] + (m[2] or ":00"), "%Y %b %d %H%M:%S").replace(tzinfo=timezone.utc)
    except ValueError:
        return None
    return PublicFall(at, *(_place(row["Dest"]) or (None, None)))


def parse_details(text: str, wanted: Iterable[int]) -> list[Details]:
    """What the file says about the wanted objects. Rows that cannot be read are left out."""
    rows = csv.reader(io.StringIO(text), delimiter="\t", quoting=csv.QUOTE_NONE)
    columns = [c.lstrip("#").strip() for c in next(rows, [])]
    if not {"Satcat", "DDate", "Status", "Dest", "DryMass"} <= set(columns):
        raise SourceError("GCAT's columns could not be read")
    wanted = set(wanted)
    details = []
    for values in rows:
        row = dict(zip(columns, (v.strip() for v in values)))
        try:
            norad = int(row["Satcat"])
            if norad not in wanted:
                continue
            mass = float(row["DryMass"]) if row["DryMass"] not in ("", "-") else 0
            details.append(Details(norad, mass if 0 < mass < math.inf else None, _fall(row)))
        except (KeyError, ValueError):
            continue
    return details
