"""Run the model on the Long March 5B core stage as it stood at 08:00 UTC on 4 November 2022.

Run with SPACETRACK_USER and SPACETRACK_PASSWORD set:
    python -m reentry.hindcast
Uses only orbits published and solar activity measured before then, and the fact that the
stage was still up. The model must not be tuned to this result.

First run, 23 December 2026: Spain 2.05%, France 0.525%. That counted falls before 08:00, which
could no longer happen. The live predictor had the same fault, so both were changed by the same rule.
"""

import csv
import io
import json
import os
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

from .airspace import Airspaces, Chance
from .atmosphere import density_table
from .backtest import SpaceTrack, _weather_file
from .decay import nominal_track, simulate
from .run import AIRSPACES
from .sources import Orbit, SourceError, parse_orbits, weather_known_before
from .store import MODEL

KNOWN_BY = datetime(2022, 11, 4, 8, tzinfo=timezone.utc)
FELL_AT = datetime(2022, 11, 4, 10, 1, tzinfo=timezone.utc)
OUT = Path(__file__).parents[3] / "web" / "demo" / "hindcast.json"
PREFIXES = {"spain": ("LE", "GC"), "france": ("LF",)}  # each country's airspaces share these letters


def last_published(text: str, before: datetime) -> Orbit:
    """The newest orbit that had been published by then."""
    lines = text.splitlines()
    published = csv.DictReader(io.StringIO(text))
    kept = [line for line, r in zip(lines[1:], published)
            if datetime.fromisoformat(r["CREATION_DATE"]).replace(tzinfo=timezone.utc) < before]
    orbits = parse_orbits("\n".join([lines[0], *kept]))
    if not orbits:
        raise SourceError("no orbit had been published by then")
    return max(orbits, key=lambda o: o.epoch)


def country_chance(chances: list[Chance], country: str) -> float:
    return sum(c.p for c in chances if c.id.startswith(PREFIXES[country]))


def main() -> None:
    track = SpaceTrack(os.environ["SPACETRACK_USER"], os.environ["SPACETRACK_PASSWORD"])
    found = list(csv.DictReader(io.StringIO(track.get(
        "cz5b-2022", "class/satcat/LAUNCH/2022-10-31/OBJECT_TYPE/ROCKET%20BODY/CURRENT/Y"))))
    [norad] = [r["NORAD_CAT_ID"] for r in found if r["SATNAME"].startswith("CZ-5B")]
    text = track.get("cz5b-2022-orbits", f"class/gp_history/NORAD_CAT_ID/{norad}/EPOCH/2022-11-01--2022-11-05/orderby/EPOCH")
    orbit = last_published(text, KNOWN_BY)
    table = density_table(orbit.inc, orbit.epoch, weather_known_before(_weather_file(), KNOWN_BY))
    falls = simulate(orbit, table, after_h=(KNOWN_BY - orbit.epoch) / timedelta(hours=1))
    chances = Airspaces.load(AIRSPACES).chances(falls)
    drawn = nominal_track(orbit, table, ends_at_h=(FELL_AT - orbit.epoch) / timedelta(hours=1))

    def at(hours: float) -> datetime:
        return orbit.epoch + timedelta(hours=hours)

    result = {
        "orbitAt": orbit.epoch.isoformat(), "model": MODEL, "runOn": date.today().isoformat(),
        "nominalAt": at(falls.nominal.hours).isoformat(), "lowAt": at(falls.low_h).isoformat(),
        "highAt": at(falls.high_h).isoformat(),
        "spain": country_chance(chances, "spain"), "france": country_chance(chances, "france"),
        "track": [[at(p.hours).strftime("%Y-%m-%dT%H:%M:%SZ"), round(p.lon, 2), round(p.lat, 2), round(p.alt_km)]
                  for p in drawn if at(p.hours) > FELL_AT - timedelta(hours=2)],
    }
    OUT.write_text(json.dumps(result) + "\n")
    print({k: v for k, v in result.items() if k != "track"})
    for when, lon, lat, _ in result["track"][::5] + result["track"][-1:]:
        print(when, lon, lat)


if __name__ == "__main__":
    main()
