from datetime import date, datetime, timedelta, timezone

import pytest
from conftest import fixture_text

from reentry import run
from reentry.run import main, run_once
from reentry.sources import CATALOG_URL, DECAYING_URL, ISS_URL, WEATHER_URL, SourceError

NOW = datetime(2026, 12, 22, 18, tzinfo=timezone.utc)
FILES = {DECAYING_URL: "decaying.csv", CATALOG_URL: "satcat.csv", WEATHER_URL: "sw.csv", ISS_URL: "iss.csv"}


class Feed:
    def __init__(self):
        self.files = {url: fixture_text(name) for url, name in FILES.items()}
        self.asked = []

    def __call__(self, url):
        self.asked.append(url)
        if isinstance(self.files[url], Exception):
            raise self.files[url]
        return self.files[url]


def feed(change=None):
    f = Feed()
    # The real COSMOS 1743 row is 32 days out. Double its rate so the large satellite is due too.
    f.files[DECAYING_URL] = f.files[DECAYING_URL].replace(".171462E-2", ".342924E-2")
    if change:
        f.files.update(change)
    return f


def test_simulates_tracked_objects_only(store, rows):
    result = run_once(store, feed(), NOW)
    assert result.status == "ok" and result.saved == 3
    kinds = {o["norad"]: o["kind"] for o in rows("select norad, kind, orbit from objects")}
    assert kinds == {5118: "stage", 16719: "satellite", 69793: "stage", 44748: "burns_up", 45376: "burns_up", 25544: "iss"}
    assert {p["norad"] for p in rows("select norad from predictions")} == {5118, 16719, 69793}
    assert rows("select orbit from objects where norad = 25544")[0]["orbit"]["meanMotion"] > 15


def test_each_file_is_fetched_once(store):
    f = feed()
    run_once(store, f, NOW)
    assert sorted(f.asked) == sorted(FILES)


def test_chances_are_saved_with_the_prediction(store, rows):
    run_once(store, feed(), NOW)
    [p] = rows("select chances from predictions where norad = 5118")
    assert 0.9 < sum(c["p"] for c in p["chances"]) <= 1


def test_feed_down_keeps_old_data(store, rows):
    now = datetime.now(timezone.utc)
    assert main(store, feed(), now) == 0
    before = rows("select * from predictions order by id"), rows("select * from objects order by norad")
    f = feed({DECAYING_URL: SourceError("answered 403")})
    assert main(store, f, now + timedelta(hours=3)) == 1
    assert (rows("select * from predictions order by id"), rows("select * from objects order by norad")) == before
    last = rows("select status, note from runs order by id")[-1]
    assert last["status"] == "failed" and "403" in last["note"]
    assert f.asked == [DECAYING_URL]  # nothing more is asked of a provider that refused


def test_losing_the_space_station_file_does_not_lose_the_predictions(store, rows):
    run_once(store, feed(), NOW)
    result = run_once(store, feed({ISS_URL: SourceError("answered 500")}), NOW + timedelta(hours=3))
    assert (result.status, result.saved) == ("partial", 3)
    assert "500" in rows("select note from runs order by id")[-1]["note"]
    assert len(rows("select * from objects where norad = 25544")) == 1


def test_empty_feed_is_a_failure(store, rows):
    header_only = fixture_text("decaying.csv").splitlines()[0]
    assert run_once(store, feed({DECAYING_URL: header_only}), NOW).status == "failed"


def test_one_bad_object_does_not_stop_the_rest(store, rows):
    rising = feed().files[DECAYING_URL].replace(".905089E-2", "-.905089E-2")
    result = run_once(store, feed({DECAYING_URL: rising}), NOW)
    assert (result.status, result.saved, result.skipped) == ("partial", 2, {5118: "orbit is not shrinking"})
    assert "5118: orbit is not shrinking" in rows("select note from runs")[0]["note"]


def test_unexpected_trouble_with_one_object_is_contained(store, rows, monkeypatch):
    real = run.simulate
    monkeypatch.setattr(run, "simulate", lambda orbit, table: 1 / 0 if orbit.norad == 5118 else real(orbit, table))
    result = run_once(store, feed(), NOW)
    assert result.status == "partial" and result.saved == 2 and "division" in result.skipped[5118]
    assert rows("select * from objects where norad = 5118") == []


def test_catalogue_decay_date_marks_object_fallen(store, rows):
    run_once(store, feed(), NOW)
    f = feed()
    head, *lines = f.files[DECAYING_URL].splitlines()
    f.files[DECAYING_URL] = "\n".join([head, *(l for l in lines if ",5118," not in l)])
    f.files[CATALOG_URL] = f.files[CATALOG_URL].replace("1971-04-07,PLMSC,,", "1971-04-07,PLMSC,2026-12-28,")
    run_once(store, f, NOW + timedelta(days=6))
    assert rows("select decayed_on from objects where norad = 5118")[0]["decayed_on"] == date(2026, 12, 28)
    assert rows("select count(*) as n from objects where decayed_on is not null")[0]["n"] == 1


def test_fallen_object_still_in_the_feed_gets_no_new_prediction(store, rows):
    f = feed()
    f.files[CATALOG_URL] = f.files[CATALOG_URL].replace("1971-04-07,PLMSC,,", "1971-04-07,PLMSC,2026-12-28,")
    assert run_once(store, f, NOW).status == "ok"
    assert rows("select * from predictions where norad = 5118") == []


def test_only_objects_due_within_30_days_are_saved(store, rows):
    slow = fixture_text("decaying.csv").replace(".905089E-2", ".13E-2")  # about 38 days
    slower = slow.replace(".171462E-2", ".1E-4")  # beyond what is simulated
    result = run_once(store, feed({DECAYING_URL: slower}), NOW)
    assert result.status == "ok" and result.skipped == {}
    assert {p["norad"] for p in rows("select norad from predictions")} == {69793}
    assert rows("select * from objects where norad in (5118, 16719)") == []


def test_path_is_saved_only_when_the_margin_is_small_enough(store, rows):
    fast = feed().files[DECAYING_URL].replace(".905089E-2", ".5E-1")
    run_once(store, feed({DECAYING_URL: fast}), NOW)
    got = {r["norad"]: r for r in rows("select norad, path, track from current_paths")}
    assert len(got[5118]["path"]) > 60 and len(got[5118]["track"]) > 60
    assert got[16719]["path"] == [] and got[16719]["track"] == []


def test_does_not_run_again_within_two_hours(store, rows):
    now = datetime.now(timezone.utc)
    assert main(store, feed(), now) == 0
    f = feed()
    assert main(store, f, now + timedelta(minutes=119)) == 0
    assert f.asked == [] and len(rows("select * from runs")) == 1
