from datetime import date, datetime, timedelta, timezone
from pathlib import Path

import psycopg
import pytest
from conftest import fixture_text

from reentry.airspace import Chance
from reentry.atmosphere import Air
from reentry.decay import PathPoint, TrackPoint, simulate
from reentry.sources import SpaceWeather, Weather, parse_catalog, parse_orbits
from reentry.spacetrack import FallReport

SL3 = next(o for o in parse_orbits(fixture_text("decaying.csv")) if o.norad == 5118)
ENTRY = parse_catalog(fixture_text("satcat.csv"))[5118]
WEATHER = Weather(SL3.epoch.date(), (SpaceWeather(82.1, 104.6, 5),))
FALLS = simulate(SL3, Air(SL3.inc, WEATHER))
CHANCES = [Chance("LECM", "Madrid", 0.04), Chance("LECB", "Barcelona", 0.01)]


@pytest.fixture
def saved(store):
    run = store.start_run()
    store.save_object(SL3, ENTRY, "stage")
    return run, store.save_prediction(run, SL3, WEATHER, FALLS, CHANCES)


def test_saved_prediction_reads_back_unchanged(store, rows, saved):
    run, prediction = saved
    [p] = rows("select * from predictions")
    assert (p["id"], p["run_id"], p["norad"], p["model"], p["seed"]) == (prediction, run, 5118, "physics-5", 1)
    assert p["orbit"] == {"epoch": "2026-12-22T13:54:36.208800+00:00", "meanMotion": 16.21888435, "ndot": 0.00905089,
                          "ecc": 0.0004253, "inc": 81.2161, "raan": 47.4369, "argp": 281.8362, "meanAnom": 78.2446}
    days = p["weather"].pop("days")
    assert p["weather"] == {"f107": 82.1, "f107a": 104.6, "ap": 5, "first": (SL3.epoch - timedelta(days=3)).date().isoformat()}
    assert len(days) >= 3 + FALLS.high_h / 24 and days[0] == [82.1, 104.6, 5]
    assert p["chances"] == [{"id": "LECM", "name": "Madrid", "p": 0.04}, {"id": "LECB", "name": "Barcelona", "p": 0.01}]
    assert p["nominal_at"] == SL3.epoch + timedelta(hours=FALLS.nominal.hours)
    assert p["low_at"] == SL3.epoch + timedelta(hours=FALLS.low_h)
    assert p["high_at"] == SL3.epoch + timedelta(hours=FALLS.high_h)
    assert (p["margin_h"], p["lon"], p["lat"]) == (FALLS.margin_h, FALLS.nominal.lon, FALLS.nominal.lat)
    assert abs(p["made_at"] - datetime.now(timezone.utc)) < timedelta(minutes=1)


@pytest.mark.parametrize("change", ["update predictions set lat = 0", "delete from predictions", "truncate predictions cascade"])
def test_predictions_are_permanent(rows, saved, change):
    with pytest.raises(psycopg.errors.RaiseException, match="predictions are permanent"):
        rows(change)
    assert len(rows("select id from predictions")) == 1


def test_object_is_kept_up_to_date(store, rows):
    store.save_object(SL3, ENTRY, "stage")
    store.save_object(SL3, ENTRY, "stage")
    [o] = rows("select * from objects")
    assert (o["norad"], o["name"], o["kind"], o["owner"], o["launched"], o["rcs"], o["decayed_on"]) == (
        5118, "SL-3 R/B", "stage", "CIS", date(1971, 4, 7), 6.3096, None)
    assert o["orbit"]["meanMotion"] == 16.21888435


def test_object_missing_from_the_catalogue_has_unknowns(store, rows):
    store.save_object(SL3, None, "stage")
    [o] = rows("select owner, launched, rcs from objects")
    assert (o["owner"], o["launched"], o["rcs"]) == (None, None, None)


def test_saving_a_path_twice_leaves_one_row(store, rows, saved):
    run, first = saved
    store.save_path(5118, SL3, first, [PathPoint(1, 2, 3, 1)], [])
    second = store.save_prediction(run, SL3, WEATHER, FALLS, CHANCES)
    store.save_path(5118, SL3, second, [PathPoint(1, 4, 5, 1)], [TrackPoint(0, 6, 7, 214), TrackPoint(1, 4, 5, 80)])
    [r] = rows("select * from current_paths")
    assert r["prediction_id"] == second
    assert r["path"] == [["2026-12-22T14:54:36Z", 4, 5, 1]]
    assert r["track"] == [["2026-12-22T13:54:36Z", 6, 7, 214], ["2026-12-22T14:54:36Z", 4, 5, 80]]


def test_decayed_objects_stop_being_open(store, rows):
    store.save_object(SL3, ENTRY, "stage")
    assert store.open_objects() == {5118}
    store.mark_decayed(5118, date(2026, 12, 28))
    assert store.open_objects() == set()
    assert rows("select decayed_on from objects")[0]["decayed_on"] == date(2026, 12, 28)


def test_run_is_recorded(store, rows):
    run = store.start_run()
    store.finish_run(run, "partial", "one skipped")
    [r] = rows("select * from runs")
    assert (r["status"], r["note"]) == ("partial", "one skipped") and r["finished_at"] >= r["started_at"]


def test_failed_block_leaves_nothing_behind(store, rows):
    with pytest.raises(RuntimeError):
        with store.together():
            store.save_object(SL3, ENTRY, "stage")
            raise RuntimeError
    assert rows("select * from objects") == []


@pytest.mark.parametrize("table", ["objects", "runs", "predictions", "current_paths"])
def test_web_role_can_read_but_not_write(rows, table):
    rows("set role web")
    assert rows(f"select * from {table}") == []
    for change in (f"insert into {table} default values", f"delete from {table}"):
        with pytest.raises(psycopg.errors.InsufficientPrivilege):
            rows(change)


def test_predictor_role_can_do_its_job(store, rows):
    store._db.execute("set role predictor")
    run = store.start_run()
    store.save_object(SL3, ENTRY, "stage")
    p = store.save_prediction(run, SL3, WEATHER, FALLS, CHANCES)
    store.save_path(5118, SL3, p, [], [])
    store.save_path(5118, SL3, p, [], [])
    store.mark_decayed(5118, date(2026, 12, 28))
    store.save_orbit(SL3)
    store.forget_orbits(SL3.epoch + timedelta(days=1))
    report = FallReport(5118, SL3.epoch, SL3.epoch, 1, 2, 3)
    store.save_falls({5118}, [report], SL3.epoch)
    store.save_falls({5118}, [report], SL3.epoch)
    store.save_falls({5118}, [], SL3.epoch)
    store.finish_run(run, "ok", "")
    with pytest.raises(psycopg.errors.InsufficientPrivilege):
        store._db.execute("delete from predictions")


def test_schema_can_be_applied_again(rows, saved, schema_sql):
    rows(schema_sql)
    assert len(rows("select id from predictions")) == 1


def test_supabase_public_api_roles_get_nothing(rows, schema_sql):
    """Supabase can hand its anonymous web role every new table in public. The schema must undo that."""
    for role in ("anon", "authenticated"):
        rows(f"do $$ begin create role {role} nologin; exception when duplicate_object then null; end $$")
    rows("drop schema public cascade; create schema public; grant usage on schema public to anon, authenticated;"
         "alter default privileges in schema public grant all on tables to anon, authenticated")
    rows(schema_sql)
    for role in ("anon", "authenticated"):
        rows(f"set role {role}")
        for table in ("objects", "runs", "predictions", "current_paths", "recent_orbits", "downloads", "fall_reports"):
            for change in (f"select * from {table}", f"insert into {table} default values", f"truncate {table} cascade"):
                with pytest.raises(psycopg.errors.InsufficientPrivilege):
                    rows(change)
        rows("reset role")


def test_a_role_granted_access_by_mistake_still_sees_no_rows(rows, saved):
    rows("do $$ begin create role anon nologin; exception when duplicate_object then null; end $$")
    rows("grant usage on schema public to anon; grant select on objects, predictions to anon; set role anon")
    assert rows("select * from objects") == [] and rows("select * from predictions") == []
    rows("set role web")
    assert len(rows("select * from predictions")) == 1


def test_schema_upgrades_a_database_made_before_the_later_columns(rows, saved, schema_sql):
    rows("alter table objects drop column last_check; alter table runs drop column left_out;"
         "alter table objects drop column reported_down_at; drop table fall_reports;"
         "alter table current_paths drop column moments")
    rows(schema_sql)
    assert rows("select last_check from objects") == [{"last_check": "predicted"}]


def test_an_orbit_reads_back_the_same_and_is_kept_once(store):
    store.save_orbit(SL3)
    store.save_orbit(SL3)
    assert store.recent_orbits(5118) == [SL3]
    assert store.recent_orbits(1) == []


@pytest.mark.parametrize("table", ["recent_orbits", "downloads", "fall_reports"])
def test_the_site_cannot_read_the_predictors_notes(rows, table):
    rows("set role web")
    with pytest.raises(psycopg.errors.InsufficientPrivilege):
        rows(f"select * from {table}")


def test_supabase_is_checked_against_its_own_certificate():
    from reentry.store import SUPABASE_CA, connection
    secure = connection("postgresql://predictor.abc:pw@aws-1-us-east-2.pooler.supabase.com:5432/postgres?sslmode=require")
    assert "sslmode=verify-full" in secure and str(SUPABASE_CA) in secure and SUPABASE_CA.exists()
    assert connection("postgresql://postgres@127.0.0.1:54329/x") == "postgresql://postgres@127.0.0.1:54329/x"


def test_a_download_is_kept_until_the_next_one(store, rows):
    store._db.execute("set role predictor")
    first, second = (datetime(2026, 12, 23, h, tzinfo=timezone.utc) for h in (10, 12))
    assert store.download("https://a") is None
    store.save_download("https://a", first, "naïve,text\n" * 1000)
    assert store.download("https://a") == (first, "naïve,text\n" * 1000)
    assert rows("select length(body) as n from downloads")[0]["n"] < 500  # packed
    store.save_download("https://a", second, None)  # tried, and nothing came
    assert store.download("https://a") == (second, None)


def test_only_the_switch_lets_the_site_read_the_fall_reports(store, rows, schema_sql):
    show = (Path(__file__).parents[2] / "db" / "show-falls.sql").read_text()
    store.save_falls({5118}, [FallReport(5118, SL3.epoch, SL3.epoch, 1, 2, 3)], SL3.epoch)
    rows(schema_sql)  # applying the schema again does not turn it on
    rows("set role web")
    with pytest.raises(psycopg.errors.InsufficientPrivilege):
        rows("select * from fall_reports")
    rows("reset role")
    rows(show)
    rows("set role web")
    assert [r["norad"] for r in rows("select * from fall_reports")] == [5118]
