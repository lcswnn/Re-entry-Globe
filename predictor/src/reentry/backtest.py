"""Compare the model with past falls. Private: only summary figures may be published.

Run with SPACETRACK_USER and SPACETRACK_PASSWORD set:
    python -m reentry.backtest --since 2024-01-01
"""

import argparse
import csv
import io
import json
import math
import os
import re
import statistics
import time
from collections import Counter
from collections.abc import Callable
from dataclasses import dataclass
from datetime import date, datetime, timedelta, timezone
from multiprocessing import Pool
from pathlib import Path

from .atmosphere import Air
from .decay import SIGMA, NotDue, Skipped, simulate
from .outlooks import Outlook, download, weather_known_at
from .sources import WEATHER_URL, Orbit, Weather, daily_weather, fetch, parse_orbits
from .spacetrack import PRECISE_MINUTES, Session

CACHE = Path(__file__).parents[2] / "cache"  # ignored by git
SECONDS_BETWEEN_REQUESTS = 13  # keeps under both 30 a minute and 300 an hour
TOGETHER = 10  # objects per request for orbits
LEAD_DAYS = (10, 3, 1, 0.5, 0.25, 0.125)  # when each fall is predicted, in days before it
OLDEST_ORBIT = timedelta(days=3)  # older than this, there is nothing to base a prediction on
WANTED_INSIDE = 0.95
RULE_PCT = 20  # the usual rule of thumb: a guess is good to 20% of the time left
# The middle of the falls first tested. Fixed, so later changes cannot move a fall across it.
TEST_FROM = datetime(2025, 2, 20, tzinfo=timezone.utc)


@dataclass(frozen=True)
class Case:
    """One prediction of a fall that has happened. Hours count from the moment of prediction.

    A fall the model called "not due" has an infinite estimate, so it counts as a miss.
    """
    norad: int
    fell_at: datetime
    lead_days: float
    actual_h: float
    nominal_h: float
    low_h: float
    high_h: float


@dataclass(frozen=True)
class Score:
    n: int
    inside_window: float
    median_error_pct: float
    median_error_h: float
    within_rule: float  # share of guesses as good as the rule of thumb


def score(cases: list[Case]) -> Score:
    if not cases:
        raise ValueError("no cases to score")
    inside = sum(c.low_h <= c.actual_h <= c.high_h for c in cases)
    missed_h = [abs(c.nominal_h - c.actual_h) for c in cases]
    errors = [h / c.actual_h * 100 for h, c in zip(missed_h, cases, strict=True)]
    return Score(len(cases), inside / len(cases), statistics.median(errors), statistics.median(missed_h),
                 sum(e <= RULE_PCT for e in errors) / len(cases))


def _when(text: str) -> datetime:
    return datetime.fromisoformat(text).replace(tzinfo=timezone.utc)


def final_falls(messages: list[dict[str, str]]) -> dict[int, datetime]:
    """Fall time from each object's last message, where that time is precise."""
    last: dict[int, dict[str, str]] = {}
    for m in sorted(messages, key=lambda m: m["MSG_EPOCH"]):
        last[int(m["NORAD_CAT_ID"])] = m
    return {norad: _when(m["DECAY_EPOCH"]) for norad, m in last.items()
            if m["DECAY_EPOCH"] and m["WINDOW"] and float(m["WINDOW"]) <= PRECISE_MINUTES}


def known_by(orbits: list[Orbit], when: datetime) -> list[Orbit]:
    """The orbits published by then, oldest first; none if even the newest is out of date."""
    known = sorted((o for o in orbits if o.published and o.published <= when and o.epoch <= when), key=lambda o: o.epoch)
    return known if known and when - known[-1].epoch <= OLDEST_ORBIT else []


def guess(known: list[Orbit], made: datetime, fell_at: datetime, lead_days: float, weather: Weather,
          sigma: float) -> Case | str:
    """The prediction the live site would have made at that moment, or why it would have made none.

    Like the site, it does not take the object to be still up.
    """
    *earlier, orbit = known
    age_h = (made - orbit.epoch) / timedelta(hours=1)
    falls = simulate(orbit, Air(orbit.inc, weather), sigma=sigma, earlier=earlier)
    actual_h = (fell_at - made) / timedelta(hours=1)
    if isinstance(falls, NotDue):
        return Case(orbit.norad, fell_at, lead_days, actual_h, math.inf, math.inf, math.inf)
    if isinstance(falls, Skipped):
        return falls.reason
    return Case(orbit.norad, fell_at, lead_days, actual_h,
                falls.nominal.hours - age_h, falls.low_h - age_h, falls.high_h - age_h)


def split(cases: list[Case]) -> tuple[list[Case], list[Case]]:
    """Falls before TEST_FROM, for making choices, and falls after it, for judging them."""
    return [c for c in cases if c.fell_at < TEST_FROM], [c for c in cases if c.fell_at >= TEST_FROM]


def choose_sigma(cases_for: Callable[[float], list[Case]]) -> float:
    """The smallest spread that puts 95 in 100 falls inside the window."""
    for step in range(31):
        sigma = 0.10 + step * 0.01
        if score(cases_for(sigma)).inside_window >= WANTED_INSIDE:
            return sigma
    raise ValueError("no reasonable spread covers enough of the past falls")


class SpaceTrack:
    """Signed-in downloads, spaced out and cached so nothing is asked for twice."""

    def __init__(self, user: str, password: str):
        self._session = Session(user, password)

    def get(self, name: str, query: str) -> str:
        file = CACHE / f"{name}.csv"
        if not file.exists():
            time.sleep(SECONDS_BETWEEN_REQUESTS)
            text = self._session.query(f"{query}/format/csv")
            CACHE.mkdir(exist_ok=True)
            file.write_text(text)
        return file.read_text()


def _past_falls(track: SpaceTrack, since: date, most: int) -> list[tuple[list[Orbit], datetime]]:
    """Each fall's orbits and its time."""
    bodies = csv.DictReader(io.StringIO(track.get(
        f"bodies-{since}", f"class/satcat/OBJECT_TYPE/ROCKET%20BODY/DECAY/%3E{since}/CURRENT/Y/orderby/DECAY")))
    ids = {int(r["NORAD_CAT_ID"]) for r in bodies}
    messages = csv.DictReader(io.StringIO(track.get(
        f"messages-{since}", f"class/tip/DECAY_EPOCH/%3E{since}/orderby/MSG_EPOCH")))
    falls = {n: t for n, t in final_falls(list(messages)).items() if n in ids}
    newest = sorted(falls, key=falls.get, reverse=True)[:most]
    found = []
    for i in range(0, len(newest), TOGETHER):  # neighbours in time share a request
        group = newest[i:i + TOGETHER]
        first = (min(falls[n] for n in group) - timedelta(days=13)).date()
        last = (max(falls[n] for n in group) + timedelta(days=1)).date()
        text = track.get(f"orbits-{since}-{group[0]}-{len(group)}",
                         f"class/gp_history/NORAD_CAT_ID/{','.join(map(str, group))}/EPOCH/{first}--{last}/orderby/EPOCH")
        orbits = parse_orbits(text) if text.strip() else []
        found += [([o for o in orbits if o.norad == n], falls[n]) for n in group]
    return found


def past_outlooks(since: date, until: date) -> list[Outlook]:
    """NOAA's forecasts from a month before one date to another, each month downloaded once."""
    found = []
    month = (since.replace(day=1) - timedelta(days=1)).replace(day=1)
    while month <= until:
        file = CACHE / f"outlooks-{month:%Y-%m}.json"
        if not file.exists():
            CACHE.mkdir(exist_ok=True)
            file.write_text(json.dumps([[o.issued.isoformat(), {d.isoformat(): v for d, v in o.days.items()}]
                                        for o in download(month)]))
        found += [Outlook(datetime.fromisoformat(issued), {date.fromisoformat(d): tuple(v) for d, v in days.items()})
                  for issued, days in json.loads(file.read_text())]
        month = (month + timedelta(days=31)).replace(day=1)
    return found


def _weather_file() -> str:
    file = CACHE / "space-weather.csv"
    if not file.exists():
        CACHE.mkdir(exist_ok=True)
        file.write_text(fetch(WEATHER_URL))
    return file.read_text()


def _try_all(job: tuple[list[Orbit], datetime, list[Weather], float]) -> list[Case | str]:
    """One fall, predicted from each lead time."""
    orbits, fell_at, weathers, sigma = job
    results = []
    for lead, weather in zip(LEAD_DAYS, weathers, strict=True):
        made = fell_at - timedelta(days=lead)
        known = known_by(orbits, made)
        results.append(guess(known, made, fell_at, lead, weather, sigma) if known else "no recent orbit")
    return results


def report(name: str, cases: list[Case]) -> None:
    print(f"{name}: {score(cases)}, {len({c.norad for c in cases})} rocket bodies, "
          f"{sum(math.isinf(c.nominal_h) for c in cases)} called not due")
    for lead in LEAD_DAYS:
        if group := [c for c in cases if c.lead_days == lead]:
            print(f"  {lead} days before: {score(group)}")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--since", type=date.fromisoformat, default=date(2024, 1, 1))
    parser.add_argument("--most", type=int, default=250, help="most objects to download")
    parser.add_argument("--judge", action="store_true", help="also score the newer falls; only once the model is settled")
    args = parser.parse_args()

    track = SpaceTrack(os.environ["SPACETRACK_USER"], os.environ["SPACETRACK_PASSWORD"])
    past = _past_falls(track, args.since, args.most)
    measured = daily_weather(_weather_file())
    outlooks = past_outlooks(args.since, date.today())
    older = [p for p in past if p[1] < TEST_FROM]

    with Pool() as pool:
        def tried(falls, sigma: float) -> list[Case | str]:
            jobs = [(orbits, fell_at, [weather_known_at(measured, outlooks, fell_at - timedelta(days=lead)) for lead in LEAD_DAYS],
                     sigma) for orbits, fell_at in falls]
            return [r for results in pool.map(_try_all, jobs, chunksize=2) for r in results]

        def cases_for(sigma: float) -> list[Case]:
            return [c for c in tried(older, sigma) if isinstance(c, Case)]

        print(f"smallest spread that holds 95% of the older falls: {choose_sigma(cases_for):.2f}; in use: {SIGMA:.2f}")
        report("older falls", cases_for(SIGMA))
        if args.judge:
            results = tried([p for p in past if p[1] >= TEST_FROM], SIGMA)
            report("newer falls", [c for c in results if isinstance(c, Case)])
            reasons = (re.sub(r"[\d-]+", "N", r) for r in results if isinstance(r, str))
            print("  not predicted:", dict(Counter(reasons)))


if __name__ == "__main__":
    main()
