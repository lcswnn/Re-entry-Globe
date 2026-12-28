"""The scheduled job: read the feeds, simulate each tracked object, save the results.

Run with: DATABASE_URL=... python -m reentry.run
With SPACETRACK_USER and SPACETRACK_PASSWORD set too, it uses the newest orbits from Space-Track, and stops
predicting an object once Space-Track reports that it has fallen.
"""

import os
import sys
from collections.abc import Callable, Iterable
from dataclasses import dataclass, field, replace
from datetime import datetime, timedelta, timezone
from functools import partial
from pathlib import Path

from .airspace import Airspaces
from .atmosphere import Air
from .classify import classify
from .decay import NotDue, Skipped, nominal_track, possible_path, simulate
from .gcat import files_for, parse_details
from .pieces import judge
from .sources import (CATALOG_URL, DECAYING_URL, ISS_URL, WEATHER_URL, CatalogEntry, Orbit, SourceError, Weather,
                      fetch, parse_catalog, parse_orbits, parse_weather)
from .spacetrack import FallReport, Session, fall_reports, newest_orbits
from .store import Store

AIRSPACES = Path(__file__).parents[3] / "data" / "airspaces.geojson"
ISS = 25544
DUE_WITHIN = timedelta(days=30)
PLACEABLE_MARGIN_H = 12  # with a wider margin it is too early to say where
KEEP_ORBITS = timedelta(days=10)
BETWEEN_RUNS = timedelta(hours=1)  # Space-Track: newest orbits at most once per hour
BETWEEN_DOWNLOADS = timedelta(hours=2)  # CelesTrak: each file at most once per 2 hours
BETWEEN_GCAT = timedelta(days=1)  # it changes every few days
GCAT_LOOK_BACK = timedelta(days=60)  # how long after a fall it may still add where

Fetch = Callable[[str], str]
Newest = Callable[[Iterable[int]], list[Orbit]]
Reports = Callable[[Iterable[int]], list[FallReport]]


@dataclass
class RunResult:
    status: str = "ok"  # ok, partial or failed
    saved: int = 0
    skipped: dict[int, str] = field(default_factory=dict)
    note: str = ""


def _predict(store: Store, run_id: int, orbit: Orbit, entry: CatalogEntry | None, kind: str,
             weather: Weather, airspaces: Airspaces, now: datetime) -> str | None:
    """Save one object's prediction. Returns why not, "" if it is simply not due yet, or None when saved.

    The object is not taken to be still up just because no fall has been reported: reports come hours late. So the
    guess holds, but for small changes in measured or forecast solar activity, until a newer orbit arrives, and the site says how likely it is to be down already.
    """
    air = Air(orbit.inc, weather)
    store.save_orbit(orbit)
    earlier = store.recent_orbits(orbit.norad)
    falls = simulate(orbit, air, earlier=earlier)
    if isinstance(falls, NotDue):
        return ""
    if isinstance(falls, Skipped):
        return falls.reason
    if orbit.epoch + timedelta(hours=falls.nominal.hours) > now + DUE_WITHIN:
        return ""
    placeable = falls.margin_h <= PLACEABLE_MARGIN_H
    path = possible_path(orbit, air, falls, earlier) if placeable else []
    track = nominal_track(orbit, air, ends_at_h=falls.nominal.hours) if placeable else []
    with store.together():
        store.save_object(orbit, entry, kind)
        prediction = store.save_prediction(run_id, orbit, weather, falls, airspaces.chances(falls))
        store.save_path(orbit.norad, orbit, prediction, path, track, airspaces.moments(falls) if placeable else [])
    return None


def sparing(store: Store, fetch: Fetch, now: datetime) -> Fetch:
    """Fetch that asks for each file at most once per 2 hours, whether or not it came, and otherwise uses the kept copy."""
    def get(url: str) -> str:
        kept = store.download(url)
        if kept and now - kept[0] < BETWEEN_DOWNLOADS:
            if kept[1] is None:
                raise SourceError(f"{url} failed less than 2 hours ago")
            return kept[1]
        store.save_download(url, now, None)
        text = fetch(url)
        store.save_download(url, now, text)
        return text
    return get


def _learn_details(store: Store, fetch: Fetch, now: datetime) -> None:
    """Look up weights, and where things fell, in GCAT, asking for each of its files at most once a day."""
    lacking = store.lacking_details(now, GCAT_LOOK_BACK)
    for url in files_for(lacking):
        asked = store.download(url)
        if asked and now - asked[0] < BETWEEN_GCAT:
            continue
        store.save_download(url, now, None)
        store.save_details(parse_details(fetch(url), lacking))


def _refresh(orbits: list[Orbit], newest: Newest) -> list[Orbit]:
    """Each orbit, or a newer one if there is one. The listed name stays."""
    newer = {o.norad: o for o in newest([o.norad for o in orbits])}
    return [replace(newer[o.norad], name=o.name) if o.norad in newer and newer[o.norad].epoch > o.epoch else o
            for o in orbits]


def run_once(store: Store, fetch: Fetch, now: datetime, newest: Newest | None = None,
             reports: Reports | None = None, gcat: Fetch | None = None) -> RunResult:
    run_id = store.start_run()
    result = RunResult()
    notes = []
    try:
        orbits = parse_orbits(fetch(DECAYING_URL))
        if not orbits:
            raise SourceError("the list of falling objects is empty")
        catalog = parse_catalog(fetch(CATALOG_URL))
        weather = parse_weather(fetch(WEATHER_URL), now.date())
    except SourceError as e:
        result.status, result.note = "failed", str(e)
        store.finish_run(run_id, result.status, result.note)
        return result

    try:  # last, because the predictions do not need it
        for orbit in parse_orbits(fetch(ISS_URL)):
            store.save_object(orbit, catalog.get(ISS), "iss")
    except SourceError as e:
        notes.append(f"space station: {e}")

    watched = store.tracked_objects()  # before the catalogue has its say, so that no fall report is missed
    for norad in store.open_objects():
        entry = catalog.get(norad)
        if entry and entry.decayed:
            store.mark_decayed(norad, entry.decayed)

    airspaces = Airspaces.load(AIRSPACES)
    not_due = 0
    tracked = []
    for orbit in orbits:
        entry = catalog.get(orbit.norad)
        kind = classify(orbit, entry)
        if kind == "ignored" or (entry and entry.decayed):
            continue
        if kind == "burns_up":
            store.save_object(orbit, entry, kind)
            continue
        tracked.append(orbit)

    try:  # if Space-Track refuses one request, it is not sent the next
        watched |= {o.norad for o in tracked}
        if reports and watched:
            store.save_falls(watched, reports(watched), now)
        if newest and tracked:
            for orbit in tracked:
                store.save_orbit(orbit)  # still helps to measure drag, once a newer one takes its place
            tracked = _refresh(tracked, newest)
    except SourceError as e:
        notes.append(str(e))
    down = store.reported_down()  # including falls reported to earlier runs

    for orbit in tracked:
        if orbit.norad in down:
            continue
        entry = catalog.get(orbit.norad)
        kind = classify(orbit, entry)
        try:
            problem = _predict(store, run_id, orbit, entry, kind, weather, airspaces, now)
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

    try:  # after the predictions, which do not need it
        if gcat:
            _learn_details(store, gcat, now)
    except Exception as e:  # the predictions are saved by now, and the run must still be marked as finished
        notes.append(f"GCAT: {e}")
    for norad, name, mass_kg in store.weights():
        store.save_verdict(norad, judge(name, mass_kg))

    store.forget_orbits(now - KEEP_ORBITS)
    notes += [f"{norad}: {reason}" for norad, reason in result.skipped.items()]
    nothing_worked = result.skipped and not result.saved and not not_due
    result.status = "failed" if nothing_worked else "partial" if notes else "ok"
    result.note = "; ".join(notes)
    store.finish_run(run_id, result.status, result.note, len(result.skipped))
    return result


def main(store: Store, fetch: Fetch, now: datetime, newest: Newest | None = None,
         reports: Reports | None = None, gcat: Fetch | None = None) -> int:
    if last := store.last_run():
        started, status = last
        gap = BETWEEN_RUNS if status in ("ok", "partial") else BETWEEN_DOWNLOADS  # after trouble, wait longer
        if now - started < gap:
            print(f"last run started {started:%Y-%m-%d %H:%M} UTC, less than {gap} ago; nothing to do")
            return 0
    result = run_once(store, sparing(store, fetch, now), now, newest, reports, gcat)
    print(f"{result.status}: {result.saved} predictions saved" + (f"; {result.note}" if result.note else ""))
    return 1 if result.status == "failed" else 0


if __name__ == "__main__":
    user, password = os.environ.get("SPACETRACK_USER"), os.environ.get("SPACETRACK_PASSWORD")
    session = Session(user, password) if user and password else None
    with Store(os.environ["DATABASE_URL"]) as s:
        now = datetime.now(timezone.utc)
        if session:
            sys.exit(main(s, fetch, now, partial(newest_orbits, session), partial(fall_reports, session), fetch))
        sys.exit(main(s, fetch, now, gcat=fetch))
