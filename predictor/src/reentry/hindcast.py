"""Run the model on the Long March 5B core stage as it stood at 08:00 UTC on 4 November 2022.

Run with SPACETRACK_USER and SPACETRACK_PASSWORD set:
    python -m reentry.hindcast
Uses only orbits published, and solar activity measured or forecast, before then, and the fact that the
stage was still up. The model must not be tuned to this result.

Every result so far, on 23 December 2026 unless noted:
  physics-1: Spain 2.05%, France 0.525%. Wrongly counted falls before 08:00.
  physics-1, counting only falls after 08:00: Spain 1.8%, France 0.275%.
  physics-2, chosen on other falls (see docs/backtest-physics-2.md): Spain 1.55%, France 0.3%.
  physics-3, chosen on other falls (see docs/backtest-physics-3.md): Spain 1.6%, France 0.15%.
  physics-4 would give the same: it differs only in not taking an object to be still up, which here is known.
  physics-5, chosen on other falls (see docs/backtest-physics-5.md), 27 December: Spain 2.0%, France 0.175%.

Those all used 4,000 falls, too few for chances this small: Spain's moves by about 0.2 points from one set
of falls to another. With 200,000, physics-4 and physics-5 both give Spain 1.7% and France 0.2%.
  physics-5 with 200,000 falls, 27 December: the result in hindcast.json.
"""

import csv
import io
import json
import os
from dataclasses import replace
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

from .airspace import Airspaces, Chance
from .atmosphere import Air
from .backtest import SpaceTrack, _weather_file, known_by, past_outlooks
from .decay import Falls, nominal_track, simulate
from .outlooks import weather_known_at
from .run import AIRSPACES
from .sources import daily_weather, parse_orbits
from .store import MODEL

KNOWN_BY = datetime(2022, 11, 4, 8, tzinfo=timezone.utc)
FELL_AT = datetime(2022, 11, 4, 10, 1, tzinfo=timezone.utc)
CLOSED = (datetime(2022, 11, 4, 8, 38, tzinfo=timezone.utc), datetime(2022, 11, 4, 9, 18, tzinfo=timezone.utc))  # Spain's sky
RUNS = 200_000
OUT = Path(__file__).parents[3] / "web" / "demo" / "hindcast.json"
PREFIXES = {"spain": ("LE", "GC"), "france": ("LF",)}  # each country's airspaces share these letters


def country_chance(chances: list[Chance], country: str) -> float:
    return sum(c.p for c in chances if c.id.startswith(PREFIXES[country]))


def between(falls: Falls, low_h: float, high_h: float) -> tuple[Falls, float]:
    """The falls in a stretch of time, and the share of all falls that they are."""
    during = (falls.hours >= low_h) & (falls.hours <= high_h)
    return replace(falls, hours=falls.hours[during], lon=falls.lon[during], lat=falls.lat[during]), float(during.mean())


def main() -> None:
    track = SpaceTrack(os.environ["SPACETRACK_USER"], os.environ["SPACETRACK_PASSWORD"])
    found = list(csv.DictReader(io.StringIO(track.get(
        "cz5b-2022", "class/satcat/LAUNCH/2022-10-31/OBJECT_TYPE/ROCKET%20BODY/CURRENT/Y"))))
    [norad] = [r["NORAD_CAT_ID"] for r in found if r["SATNAME"].startswith("CZ-5B")]
    text = track.get("cz5b-2022-orbits", f"class/gp_history/NORAD_CAT_ID/{norad}/EPOCH/2022-11-01--2022-11-05/orderby/EPOCH")
    *earlier, orbit = known_by(parse_orbits(text), KNOWN_BY)
    outlooks = past_outlooks(KNOWN_BY.date(), KNOWN_BY.date())
    air = Air(orbit.inc, weather_known_at(daily_weather(_weather_file()), outlooks, KNOWN_BY))
    falls = simulate(orbit, air, runs=RUNS, after_h=(KNOWN_BY - orbit.epoch) / timedelta(hours=1), earlier=earlier)
    airspaces = Airspaces.load(AIRSPACES)
    chances = airspaces.chances(falls)
    closed, share = between(falls, *((t - orbit.epoch) / timedelta(hours=1) for t in CLOSED))
    drawn = nominal_track(orbit, air, ends_at_h=(FELL_AT - orbit.epoch) / timedelta(hours=1))

    def at(hours: float) -> datetime:
        return orbit.epoch + timedelta(hours=hours)

    result = {
        "orbitAt": orbit.epoch.isoformat(), "model": MODEL, "runOn": date.today().isoformat(),
        "nominalAt": at(falls.nominal.hours).isoformat(), "lowAt": at(falls.low_h).isoformat(),
        "highAt": at(falls.high_h).isoformat(),
        "spain": country_chance(chances, "spain"), "france": country_chance(chances, "france"),
        "spainWhileClosed": country_chance(airspaces.chances(closed), "spain") * share,
        "track": [[at(p.hours).strftime("%Y-%m-%dT%H:%M:%SZ"), round(p.lon, 2), round(p.lat, 2), round(p.alt_km)]
                  for p in drawn if at(p.hours) > FELL_AT - timedelta(hours=2)],
    }
    OUT.write_text(json.dumps(result) + "\n")
    print({k: v for k, v in result.items() if k != "track"})
    for when, lon, lat, _ in result["track"][::5] + result["track"][-1:]:
        print(when, lon, lat)


if __name__ == "__main__":
    main()
