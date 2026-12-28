"""Write runs, objects and predictions to Postgres."""

import gzip
from dataclasses import asdict
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import urlsplit

import psycopg
from psycopg.conninfo import make_conninfo
from psycopg.types.json import Jsonb

from .airspace import Chance, Moment
from .decay import Falls, PathPoint, TrackPoint
from .gcat import Details
from .pieces import Verdict
from .sources import CatalogEntry, Orbit, Weather
from .spacetrack import FallReport

MODEL = "physics-5"
SUPABASE_CA = Path(__file__).parents[3] / "db" / "supabase-ca.crt"


def connection(address: str) -> str:
    """Supabase signs its own certificates, so its connections are checked against its root certificate."""
    if not (urlsplit(address).hostname or "").endswith(".supabase.com"):
        return address
    return make_conninfo(address, sslmode="verify-full", sslrootcert=str(SUPABASE_CA))


def _orbit_json(o: Orbit) -> Jsonb:
    """The shape the site reads; see OrbitData in web/lib/types.ts."""
    return Jsonb({"epoch": o.epoch.isoformat(), "meanMotion": o.mean_motion, "ndot": o.ndot, "ecc": o.ecc,
                  "inc": o.inc, "raan": o.raan, "argp": o.argp, "meanAnom": o.mean_anom})


def _orbit_from(norad: int, name: str, o: dict) -> Orbit:
    return Orbit(norad, name, datetime.fromisoformat(o["epoch"]), o["meanMotion"], o["ecc"], o["inc"], o["raan"],
                 o["argp"], o["meanAnom"], o["ndot"])


def _weather_json(weather: Weather, epoch: datetime, until: datetime) -> Jsonb:
    """Solar activity on the orbit's day and, under "days", on every day that shaped the prediction, from the first."""
    first = epoch.date() - timedelta(days=3)  # drag is measured over the 2 days before
    days = [weather.on(first + timedelta(days=i)) for i in range((until.date() - first).days + 2)]
    return Jsonb(asdict(weather.on(epoch.date())) | {"first": first.isoformat(), "days": [[d.f107, d.f107a, d.ap] for d in days]})


def _after(orbit: Orbit, hours: float) -> datetime:
    return orbit.epoch + timedelta(hours=hours)


def _iso(when: datetime) -> str:
    return when.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


class Store:
    def __init__(self, url: str):
        # No prepared statements: hosted Postgres often sits behind a pooler that drops them.
        self._db = psycopg.connect(connection(url), autocommit=True, prepare_threshold=None, connect_timeout=30)

    def __enter__(self) -> "Store":
        return self

    def __exit__(self, *_) -> None:
        self._db.close()

    def together(self):
        """Everything saved inside this block is kept, or none of it is."""
        return self._db.transaction()

    def start_run(self) -> int:
        return self._db.execute("insert into runs default values returning id").fetchone()[0]

    def finish_run(self, run_id: int, status: str, note: str, left_out: int = 0) -> None:
        self._db.execute("update runs set finished_at = now(), status = %s, note = %s, left_out = %s where id = %s",
                         (status, note, left_out, run_id))

    def save_object(self, orbit: Orbit, entry: CatalogEntry | None, kind: str) -> None:
        self._db.execute(
            """insert into objects (norad, name, kind, owner, launched, rcs, orbit)
               values (%s, %s, %s, %s, %s, %s, %s)
               on conflict (norad) do update set name = excluded.name, kind = excluded.kind, owner = excluded.owner,
                 launched = excluded.launched, rcs = excluded.rcs, orbit = excluded.orbit,
                 last_check = 'predicted'""",
            (orbit.norad, orbit.name, kind, entry and entry.owner, entry and entry.launched, entry and entry.rcs,
             _orbit_json(orbit)))

    def save_orbit(self, orbit: Orbit) -> None:
        """Keep an orbit, so that later runs can see how fast the object has been sinking."""
        self._db.execute("insert into recent_orbits (norad, epoch, name, orbit) values (%s, %s, %s, %s) on conflict do nothing",
                         (orbit.norad, orbit.epoch, orbit.name, _orbit_json(orbit)))

    def recent_orbits(self, norad: int) -> list[Orbit]:
        return [_orbit_from(norad, name, o) for name, o in self._db.execute(
            "select name, orbit from recent_orbits where norad = %s order by epoch", (norad,))]

    def forget_orbits(self, before: datetime) -> None:
        self._db.execute("delete from recent_orbits where epoch < %s", (before,))

    def mark_check(self, norad: int, outcome: str) -> None:
        """Record why the newest run gave a known object no new prediction: not_due or unusable."""
        self._db.execute("update objects set last_check = %s where norad = %s", (outcome, norad))

    def save_prediction(self, run_id: int, orbit: Orbit, weather: Weather, falls: Falls,
                        chances: list[Chance], seed: int = 1) -> int:
        spot = falls.nominal
        return self._db.execute(
            """insert into predictions (run_id, norad, orbit, weather, model, seed, nominal_at, low_at, high_at,
                                        margin_h, lon, lat, chances, drag)
               values (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s) returning id""",
            (run_id, orbit.norad, _orbit_json(orbit), _weather_json(weather, orbit.epoch, _after(orbit, falls.high_h)), MODEL, seed, _after(orbit, spot.hours),
             _after(orbit, falls.low_h), _after(orbit, falls.high_h), falls.margin_h, spot.lon, spot.lat,
             Jsonb([asdict(c) for c in chances]), falls.drag)).fetchone()[0]

    def save_path(self, norad: int, orbit: Orbit, prediction_id: int, path: list[PathPoint],
                  track: list[TrackPoint], moments: list[Moment] = []) -> None:
        self._db.execute(
            """insert into current_paths (norad, prediction_id, path, track, moments) values (%s, %s, %s, %s, %s)
               on conflict (norad) do update set prediction_id = excluded.prediction_id, path = excluded.path,
                 track = excluded.track, moments = excluded.moments""",
            (norad, prediction_id,
             Jsonb([[_iso(_after(orbit, p.hours)), round(p.lon, 3), round(p.lat, 3), p.weight] for p in path]),
             Jsonb([[_iso(_after(orbit, p.hours)), round(p.lon, 3), round(p.lat, 3), round(p.alt_km, 1)]
                    for p in track]),
             Jsonb([[_iso(_after(orbit, m.hours)), m.id, m.share] for m in moments])))

    def open_objects(self) -> set[int]:
        """Objects not yet known to have fallen."""
        return {n for (n,) in self._db.execute("select norad from objects where decayed_on is null")}

    def mark_decayed(self, norad: int, day: date) -> None:
        self._db.execute("update objects set decayed_on = %s where norad = %s", (day, norad))

    def tracked_objects(self) -> set[int]:
        """Objects that get predictions and are not yet known to the catalogue to have fallen."""
        return {n for (n,) in self._db.execute(
            "select norad from objects where decayed_on is null and kind in ('stage', 'satellite')")}

    def save_falls(self, asked: set[int], reports: list[FallReport], now: datetime) -> None:
        """Keep the fall reports about the objects asked about. One with no report now is taken to be up again."""
        with self.together():
            for r in reports:
                self._db.execute(
                    """insert into fall_reports (norad, sent_at, fell_at, window_min, lon, lat) values (%s, %s, %s, %s, %s, %s)
                       on conflict (norad) do update set sent_at = excluded.sent_at, fell_at = excluded.fell_at,
                         window_min = excluded.window_min, lon = excluded.lon, lat = excluded.lat""",
                    (r.norad, r.sent, r.fell_at, r.window_min, r.lon, r.lat))
                self._db.execute("update objects set reported_down_at = coalesce(reported_down_at, %s) where norad = %s",
                                 (now, r.norad))
            up = list(asked - {r.norad for r in reports})
            self._db.execute("delete from fall_reports where norad = any(%s)", (up,))
            self._db.execute("update objects set reported_down_at = null where norad = any(%s) and reported_down_at is not null", (up,))

    def reported_down(self) -> set[int]:
        return {n for (n,) in self._db.execute("select norad from fall_reports")}

    def lacking_details(self, now: datetime, look_back: timedelta) -> set[int]:
        """Objects that GCAT may still have news of: no weight yet, or fallen lately with no public word of where."""
        return {n for (n,) in self._db.execute(
            """select o.norad from objects o left join public_falls f on f.norad = o.norad
               cross join lateral (select coalesce(o.decayed_on::timestamp at time zone 'UTC', o.reported_down_at) as down_at) d
               where o.kind in ('stage', 'satellite') and (d.down_at is null or d.down_at > %s)
                 and (o.mass_kg is null or d.down_at is not null and f.lon is null)""", (now - look_back,))}

    def save_details(self, details: list[Details]) -> None:
        with self.together():
            for d in details:
                self._db.execute("update objects set mass_kg = coalesce(%s, mass_kg) where norad = %s", (d.mass_kg, d.norad))
                if d.fall:
                    self._db.execute(
                        """insert into public_falls (norad, fell_at, lon, lat) values (%s, %s, %s, %s) on conflict (norad)
                           do update set fell_at = excluded.fell_at, lon = excluded.lon, lat = excluded.lat""",
                        (d.norad, d.fall.at, d.fall.lon, d.fall.lat))

    def weights(self) -> list[tuple[int, str, float | None]]:
        return self._db.execute("select norad, name, mass_kg from objects where kind in ('stage', 'satellite')").fetchall()

    def save_verdict(self, norad: int, verdict: Verdict) -> None:
        """Whether pieces are likely to reach the ground."""
        find = verdict.find and Jsonb({"where": verdict.find.where, "year": verdict.find.year, "sure": verdict.find.sure})
        self._db.execute("update objects set pieces = %s, found = %s where norad = %s", (verdict.chance, find, norad))

    def last_run(self) -> tuple[datetime, str | None] | None:
        """When it started and how it ended. No ending means it broke off."""
        last = self._db.execute("select started_at, status from runs order by started_at desc limit 1").fetchone()
        return last and (last[0].astimezone(timezone.utc), last[1])

    def download(self, url: str) -> tuple[datetime, str | None] | None:
        """When a file was last asked for, and what came. No text means the download failed."""
        kept = self._db.execute("select asked_at, body from downloads where url = %s", (url,)).fetchone()
        return kept and (kept[0].astimezone(timezone.utc), None if kept[1] is None else gzip.decompress(kept[1]).decode())

    def save_download(self, url: str, asked_at: datetime, text: str | None) -> None:
        self._db.execute(
            """insert into downloads (url, asked_at, body) values (%s, %s, %s)
               on conflict (url) do update set asked_at = excluded.asked_at, body = excluded.body""",
            (url, asked_at, None if text is None else gzip.compress(text.encode())))
