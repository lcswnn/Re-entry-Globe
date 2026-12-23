"""Compare the model with past falls. Private: only summary figures may be published.

Run with SPACETRACK_USER and SPACETRACK_PASSWORD set:
    python -m reentry.backtest --since 2024-01-01
"""

import argparse
import csv
import http.cookiejar
import io
import os
import statistics
import time
import urllib.parse
import urllib.request
from collections.abc import Callable
from dataclasses import dataclass
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

from .atmosphere import density_table
from .decay import SIGMA, Skipped, simulate
from .sources import WEATHER_URL, Orbit, SourceError, SpaceWeather, fetch, parse_orbits, parse_space_weather

CACHE = Path(__file__).parents[2] / "cache"  # ignored by git
SITE = "https://www.space-track.org"
SECONDS_BETWEEN_REQUESTS = 13  # keeps under both 30 a minute and 300 an hour
TOGETHER = 10  # objects per request for orbits
PRECISE_MINUTES = 15  # a final fall time must be known at least this well
LEAD_DAYS = {10: 2.0, 3: 0.75, 1: 0.4}  # days before the fall, and how far off an orbit may be
WANTED_INSIDE = 0.90


@dataclass(frozen=True)
class Case:
    """One prediction of a fall that has happened. Hours count from the orbit used."""
    norad: int
    fell_at: datetime
    actual_h: float
    nominal_h: float
    low_h: float
    high_h: float


@dataclass(frozen=True)
class Score:
    n: int
    inside_window: float
    median_error_pct: float


def score(cases: list[Case]) -> Score:
    if not cases:
        raise ValueError("no cases to score")
    inside = sum(c.low_h <= c.actual_h <= c.high_h for c in cases)
    errors = [abs(c.nominal_h - c.actual_h) / c.actual_h * 100 for c in cases]
    return Score(len(cases), inside / len(cases), statistics.median(errors))


def _when(text: str) -> datetime:
    return datetime.fromisoformat(text).replace(tzinfo=timezone.utc)


def final_falls(messages: list[dict[str, str]]) -> dict[int, datetime]:
    """Fall time from each object's last message, where that time is precise."""
    last: dict[int, dict[str, str]] = {}
    for m in sorted(messages, key=lambda m: m["MSG_EPOCH"]):
        last[int(m["NORAD_CAT_ID"])] = m
    return {norad: _when(m["DECAY_EPOCH"]) for norad, m in last.items()
            if m["DECAY_EPOCH"] and m["WINDOW"] and float(m["WINDOW"]) <= PRECISE_MINUTES}


def pick_orbits(orbits: list[Orbit], fell_at: datetime) -> list[Orbit]:
    picked = []
    for lead, tolerance in LEAD_DAYS.items():
        def off(o: Orbit) -> float:
            return abs((fell_at - o.epoch) / timedelta(days=1) - lead)
        best = min(orbits, key=off, default=None)
        if best and off(best) <= tolerance:
            picked.append(best)
    return picked


def guess(orbit: Orbit, fell_at: datetime, weather: SpaceWeather, sigma: float) -> Case | None:
    falls = simulate(orbit, density_table(orbit.inc, orbit.epoch, weather), sigma=sigma)
    if isinstance(falls, Skipped):
        return None
    return Case(orbit.norad, fell_at, (fell_at - orbit.epoch) / timedelta(hours=1),
                falls.nominal.hours, falls.low_h, falls.high_h)


def split(cases: list[Case]) -> tuple[list[Case], list[Case]]:
    """Older and newer halves by fall date, never dividing one object between them."""
    fell = {c.norad: c.fell_at for c in cases}
    order = sorted(fell, key=fell.get)
    older = set(order[:len(order) // 2])
    return [c for c in cases if c.norad in older], [c for c in cases if c.norad not in older]


def choose_sigma(cases_for: Callable[[float], list[Case]]) -> float:
    """The smallest spread, from the current one up, that puts nine in ten falls inside the window."""
    for step in range(43):
        sigma = SIGMA + step * 0.01
        if score(cases_for(sigma)).inside_window >= WANTED_INSIDE:
            return sigma
    raise ValueError("no reasonable spread covers enough of the past falls")


class SpaceTrack:
    """Signed-in downloads, spaced out and cached so nothing is asked for twice."""

    def __init__(self, user: str, password: str):
        self._login = urllib.parse.urlencode({"identity": user, "password": password}).encode()
        self._opener = urllib.request.build_opener(
            urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))
        self._signed_in = False

    def _request(self, url: str, data: bytes | None = None) -> str:
        time.sleep(SECONDS_BETWEEN_REQUESTS)
        with self._opener.open(url, data, timeout=120) as r:
            return r.read().decode()

    def get(self, name: str, query: str) -> str:
        file = CACHE / f"{name}.csv"
        if not file.exists():
            if not self._signed_in:
                if "Failed" in self._request(f"{SITE}/ajaxauth/login", self._login):
                    raise SourceError("Space-Track did not accept the login")
                self._signed_in = True
            text = self._request(f"{SITE}/basicspacedata/query/{query}/format/csv")
            CACHE.mkdir(exist_ok=True)
            file.write_text(text)
        return file.read_text()


def _past_falls(track: SpaceTrack, since: date, most: int) -> list[tuple[Orbit, datetime]]:
    bodies = csv.DictReader(io.StringIO(track.get(
        f"bodies-{since}", f"class/satcat/OBJECT_TYPE/ROCKET%20BODY/DECAY/%3E{since}/CURRENT/Y/orderby/DECAY")))
    ids = {int(r["NORAD_CAT_ID"]) for r in bodies}
    messages = csv.DictReader(io.StringIO(track.get(
        f"messages-{since}", f"class/tip/DECAY_EPOCH/%3E{since}/orderby/MSG_EPOCH")))
    falls = {n: t for n, t in final_falls(list(messages)).items() if n in ids}
    newest = sorted(falls, key=falls.get, reverse=True)[:most]
    pairs = []
    for i in range(0, len(newest), TOGETHER):  # neighbours in time share a request
        group = newest[i:i + TOGETHER]
        first = (min(falls[n] for n in group) - timedelta(days=13)).date()
        last = (max(falls[n] for n in group) + timedelta(days=1)).date()
        text = track.get(f"orbits-{since}-{group[0]}-{len(group)}",
                         f"class/gp_history/NORAD_CAT_ID/{','.join(map(str, group))}/EPOCH/{first}--{last}/orderby/EPOCH")
        orbits = parse_orbits(text) if text.strip() else []
        for n in group:
            pairs += [(o, falls[n]) for o in pick_orbits([o for o in orbits if o.norad == n and o.epoch < falls[n]], falls[n])]
    return pairs


def _weather_file() -> str:
    file = CACHE / "space-weather.csv"
    if not file.exists():
        CACHE.mkdir(exist_ok=True)
        file.write_text(fetch(WEATHER_URL))
    return file.read_text()


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--since", type=date.fromisoformat, default=date(2024, 1, 1))
    parser.add_argument("--most", type=int, default=250, help="most objects to download")
    args = parser.parse_args()

    track = SpaceTrack(os.environ["SPACETRACK_USER"], os.environ["SPACETRACK_PASSWORD"])
    pairs = _past_falls(track, args.since, args.most)
    weather = _weather_file()

    def cases_for(sigma: float) -> list[Case]:
        made = (guess(o, t, parse_space_weather(weather, o.epoch.date()), sigma) for o, t in pairs)
        return [c for c in made if c]

    now = cases_for(SIGMA)
    older, newer = split(now)
    older_ids = {c.norad for c in older}
    sigma = choose_sigma(lambda s: [c for c in cases_for(s) if c.norad in older_ids])
    final = [c for c in cases_for(sigma) if c.norad not in older_ids]
    print(f"{len({c.norad for c in now})} rocket bodies, {len(now)} predictions, {len(pairs) - len(now)} not simulated")
    print(f"older half at spread {SIGMA:.2f}: {score(older)}")
    print(f"newer half at spread {SIGMA:.2f}: {score(newer)}")
    print(f"chosen spread {sigma:.2f}; newer half: {score(final)}")
    for lead, tolerance in LEAD_DAYS.items():
        group = [c for c in final if abs(c.actual_h / 24 - lead) <= tolerance]
        if group:
            print(f"  about {lead} days before: {score(group)}")


if __name__ == "__main__":
    main()
