"""The scheduled job: read the feeds, simulate each tracked object, save the results.

Run with: DATABASE_URL=... python -m reentry.run
"""

import os
import sys
from collections.abc import Callable
from dataclasses import dataclass, field
from datetime import datetime, timedelta, timezone
from pathlib import Path

from .airspace import Airspaces
from .atmosphere import density_table
from .classify import classify
from .decay import NotDue, Skipped, nominal_track, possible_path, simulate
from .sources import (CATALOG_URL, DECAYING_URL, ISS_URL, WEATHER_URL, CatalogEntry, Orbit, SourceError, SpaceWeather,
                      fetch, parse_catalog, parse_orbits, parse_space_weather)
from .store import Store

AIRSPACES = Path(__file__).parents[3] / "data" / "airspaces.geojson"
ISS = 25544
DUE_WITHIN = timedelta(days=30)
PLACEABLE_MARGIN_H = 12  # with a wider margin it is too early to say where
KEEP_ORBITS = timedelta(days=10)
SHORTEST_GAP = timedelta(hours=2)  # CelesTrak: each file at most once per 2 hours


@dataclass
class RunResult:
    status: str = "ok"  # ok, partial or failed
    saved: int = 0
    skipped: dict[int, str] = field(default_factory=dict)
    note: str = ""


def _predict(store: Store, run_id: int, orbit: Orbit, entry: CatalogEntry | None, kind: str,
             weather: SpaceWeather, air: Airspaces, now: datetime) -> str | None:
    """Save one object's prediction. Returns why not, "" if it is simply not due yet, or None when saved.

    The catalogue has not reported a fall, so the object is taken to be still up now.
    """
    table = density_table(orbit.inc, orbit.epoch, weather)
    store.save_orbit(orbit)
    earlier = store.recent_orbits(orbit.norad)
    falls = simulate(orbit, table, after_h=(now - orbit.epoch) / timedelta(hours=1), earlier=earlier)
    if isinstance(falls, NotDue):
        return ""
    if isinstance(falls, Skipped):
        return falls.reason
    if orbit.epoch + timedelta(hours=falls.nominal.hours) > now + DUE_WITHIN:
        return ""
    placeable = falls.margin_h <= PLACEABLE_MARGIN_H
    path = possible_path(orbit, table, falls, earlier) if placeable else []
    track = nominal_track(orbit, table, ends_at_h=falls.nominal.hours) if placeable else []
    with store.together():
        store.save_object(orbit, entry, kind)
        prediction = store.save_prediction(run_id, orbit, weather, falls, air.chances(falls))
        store.save_path(orbit.norad, orbit, prediction, path, track, air.moments(falls) if placeable else [])
    return None


def run_once(store: Store, fetch: Callable[[str], str], now: datetime) -> RunResult:
    run_id = store.start_run()
    result = RunResult()
    notes = []
    try:
        orbits = parse_orbits(fetch(DECAYING_URL))
        if not orbits:
            raise SourceError("the list of falling objects is empty")
        catalog = parse_catalog(fetch(CATALOG_URL))
        weather = parse_space_weather(fetch(WEATHER_URL), now.date())
    except SourceError as e:
        result.status, result.note = "failed", str(e)
        store.finish_run(run_id, result.status, result.note)
        return result

    try:  # last, because the predictions do not need it
        for orbit in parse_orbits(fetch(ISS_URL)):
            store.save_object(orbit, catalog.get(ISS), "iss")
    except SourceError as e:
        notes.append(f"space station: {e}")

    for norad in store.open_objects():
        entry = catalog.get(norad)
        if entry and entry.decayed:
            store.mark_decayed(norad, entry.decayed)

    air = Airspaces.load(AIRSPACES)
    not_due = 0
    for orbit in orbits:
        entry = catalog.get(orbit.norad)
        kind = classify(orbit, entry)
        if kind == "ignored" or (entry and entry.decayed):
            continue
        if kind == "burns_up":
            store.save_object(orbit, entry, kind)
            continue
        try:
            problem = _predict(store, run_id, orbit, entry, kind, weather, air, now)
        except Exception as e:  # one object must not stop the rest; the reason is recorded
            problem = f"{type(e).__name__}: {e}"
        if problem is None:
            result.saved += 1
        elif problem:
            result.skipped[orbit.norad] = problem
            store.mark_check(orbit.norad, "unusable")
        else:
            not_due += 1
            store.mark_check(orbit.norad, "not_due")

    store.forget_orbits(now - KEEP_ORBITS)
    notes += [f"{norad}: {reason}" for norad, reason in result.skipped.items()]
    nothing_worked = result.skipped and not result.saved and not not_due
    result.status = "failed" if nothing_worked else "partial" if notes else "ok"
    result.note = "; ".join(notes)
    store.finish_run(run_id, result.status, result.note, len(result.skipped))
    return result


def main(store: Store, fetch: Callable[[str], str], now: datetime) -> int:
    last = store.last_run_started()
    if last and now - last < SHORTEST_GAP:
        print(f"last run started {last:%Y-%m-%d %H:%M} UTC, less than 2 hours ago; nothing to do")
        return 0
    result = run_once(store, fetch, now)
    print(f"{result.status}: {result.saved} predictions saved" + (f"; {result.note}" if result.note else ""))
    return 1 if result.status == "failed" else 0


if __name__ == "__main__":
    with Store(os.environ["DATABASE_URL"]) as s:
        sys.exit(main(s, fetch, datetime.now(timezone.utc)))
