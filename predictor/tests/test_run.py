from dataclasses import replace
from datetime import date, datetime, timedelta, timezone
from http.client import IncompleteRead

import pytest
from conftest import fixture_text

from reentry import run
from reentry.gcat import files_for
from reentry.run import main, run_once
from reentry.sources import CATALOG_URL, DECAYING_URL, ISS_URL, WEATHER_URL, SourceError, parse_orbits
from reentry.spacetrack import FallReport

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
    monkeypatch.setattr(run, "simulate", lambda orbit, table, **k: 1 / 0 if orbit.norad == 5118 else real(orbit, table, **k))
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


def test_runs_hourly_but_asks_celestrak_every_two_hours(store, rows):
    now = datetime.now(timezone.utc)
    assert main(store, feed(), now) == 0
    f = feed()
    assert main(store, f, now + timedelta(minutes=59)) == 0
    assert f.asked == [] and len(rows("select * from runs")) == 1
    assert main(store, f, now + timedelta(minutes=61)) == 0
    assert f.asked == [] and rows("select status from runs") == [{"status": "ok"}] * 2
    assert len(rows("select * from predictions where norad = 5118")) == 2
    assert main(store, f, now + timedelta(minutes=122)) == 0
    assert sorted(f.asked) == sorted(FILES)


def test_after_a_failed_run_everyone_is_left_alone_for_two_hours(store, rows):
    now = datetime.now(timezone.utc)
    main(store, feed({DECAYING_URL: SourceError("answered 403")}), now)
    f = feed()
    assert main(store, f, now + timedelta(minutes=119)) == 0
    assert f.asked == [] and len(rows("select * from runs")) == 1
    assert main(store, f, now + timedelta(minutes=121)) == 0 and rows("select * from predictions") != []


def test_a_file_that_failed_is_not_asked_for_again_within_two_hours(store, rows):
    now = datetime.now(timezone.utc)
    main(store, feed({ISS_URL: SourceError("answered 500")}), now)
    f = feed()
    assert main(store, f, now + timedelta(minutes=61)) == 0
    assert f.asked == []
    assert "less than 2 hours ago" in rows("select note from runs order by id")[-1]["note"]


SL3 = next(o for o in parse_orbits(fixture_text("decaying.csv")) if o.norad == 5118)


def test_a_newer_orbit_replaces_the_listed_one(store, rows):
    newer = replace(SL3, name="TBA", epoch=SL3.epoch + timedelta(hours=2), mean_motion=16.2205)
    asked = []
    result = run_once(store, feed(), NOW, lambda norads: asked.append(sorted(norads)) or [newer])
    assert (result.status, result.saved) == ("ok", 3)
    assert asked == [[5118, 16719, 69793]]  # tracked objects only, in one request
    [p] = rows("select orbit from predictions where norad = 5118")
    assert p["orbit"]["meanMotion"] == 16.2205
    assert rows("select name from objects where norad = 5118") == [{"name": "SL-3 R/B"}]
    assert len(rows("select * from recent_orbits where norad = 5118")) == 2  # both help to measure drag


def test_an_older_orbit_changes_nothing(store, rows):
    older = replace(SL3, epoch=SL3.epoch - timedelta(hours=2), mean_motion=16.21)
    run_once(store, feed(), NOW, lambda norads: [older])
    assert rows("select orbit from predictions where norad = 5118")[0]["orbit"]["meanMotion"] == SL3.mean_motion


def test_without_the_newer_orbits_the_listed_ones_are_used(store, rows):
    def down(norads):
        raise SourceError("Space-Track answered 500")
    result = run_once(store, feed(), NOW, down)
    assert (result.status, result.saved) == ("partial", 3) and "Space-Track answered 500" in result.note


def slower(rate):
    """The SL-3 rocket body with a new, slower rate of decay."""
    return {DECAYING_URL: feed().files[DECAYING_URL].replace(".905089E-2", rate)}


@pytest.mark.parametrize("rate", [".13E-2", ".1E-4"])  # 38 days, and beyond what is simulated
def test_an_object_no_longer_due_is_withdrawn(store, rows, rate):
    run_once(store, feed(), NOW)
    assert run_once(store, feed(slower(rate)), NOW + timedelta(hours=3)).status == "ok"
    assert rows("select last_check from objects where norad = 5118") == [{"last_check": "not_due"}]
    assert len(rows("select * from predictions where norad = 5118")) == 1  # kept for the record
    run_once(store, feed(), NOW + timedelta(hours=6))
    assert rows("select last_check from objects where norad = 5118") == [{"last_check": "predicted"}]


def test_an_object_that_can_no_longer_be_predicted_is_marked(store, rows):
    run_once(store, feed(), NOW)
    run_once(store, feed(slower("-.905089E-2")), NOW + timedelta(hours=3))
    assert rows("select last_check from objects where norad = 5118") == [{"last_check": "unusable"}]
    assert rows("select left_out from runs order by id") == [{"left_out": 0}, {"left_out": 1}]


def test_a_run_that_could_predict_nothing_is_a_failure(store, rows, monkeypatch):
    monkeypatch.setattr(run, "simulate", lambda *a, **k: 1 / 0)
    result = run_once(store, feed(), NOW)
    assert (result.status, result.saved, len(result.skipped)) == ("failed", 0, 3)
    assert rows("select status from runs") == [{"status": "failed"}]


def test_the_guess_holds_until_a_newer_orbit_arrives(store, rows):
    """No report of a fall is not a sign that it is still up: reports come hours late."""
    fast = feed({DECAYING_URL: feed().files[DECAYING_URL].replace(".905089E-2", ".5E-1")})
    run_once(store, fast, NOW)
    [early] = rows("select nominal_at from predictions where norad = 5118")
    later = early["nominal_at"] + timedelta(hours=1)  # after the most likely moment
    run_once(store, fast, later)
    first = rows("select * from predictions where norad = 5118 order by id")[-1]
    run_once(store, fast, later + timedelta(hours=1))  # the same orbit and the same day's solar activity
    p = rows("select * from predictions where norad = 5118 order by id")[-1]
    assert p["id"] != first["id"]
    for same in ("nominal_at", "low_at", "high_at", "lon", "lat", "chances"):
        assert p[same] == first[same]
    [c] = rows("select path, track, moments from current_paths where norad = 5118")
    end = lambda row: datetime.fromisoformat(row[0])
    assert abs(end(c["path"][0]) - p["low_at"]) < timedelta(seconds=2)
    assert abs(end(c["track"][-1]) - p["nominal_at"]) < timedelta(seconds=2)
    assert sum(m[2] for m in c["moments"]) == pytest.approx(1, abs=1e-3)
    by_id = {}
    for _, airspace, share in c["moments"]:
        by_id[airspace] = by_id.get(airspace, 0) + share
    for chance in p["chances"]:
        assert by_id[chance["id"]] == pytest.approx(chance["p"], abs=1e-3)


def test_orbits_are_kept_and_used_to_measure_drag(store, rows):
    f = feed()
    run_once(store, f, NOW)
    [first] = rows("select drag, model from predictions where norad = 5118")
    assert first["model"] == "physics-5" and first["drag"] > 0
    # A day later the orbit has shrunk further than its published rate explains.
    line = next(l for l in f.files[DECAYING_URL].splitlines() if ",5118," in l)
    moved = line.replace("2026-12-22T", "2026-12-23T").replace("16.21888435", "16.30")
    run_once(store, feed({DECAYING_URL: f.files[DECAYING_URL].replace(line, moved)}), NOW + timedelta(days=1))
    assert len(rows("select * from recent_orbits where norad = 5118")) == 2
    second = rows("select drag from predictions where norad = 5118 order by id")[-1]
    assert second["drag"] > first["drag"] * 1.1


def test_orbits_of_objects_not_due_yet_are_kept_too(store, rows):
    run_once(store, feed(slower(".13E-2")), NOW)
    assert len(rows("select * from recent_orbits where norad = 5118")) == 1
    assert rows("select * from recent_orbits where norad = 44748") == []  # Starlinks are not predicted


def test_old_orbits_are_cleared_out(store, rows):
    run_once(store, feed(), NOW)
    run_once(store, feed(), NOW + timedelta(days=11))
    assert rows("select * from recent_orbits") == []


FELL = FallReport(5118, sent=NOW, fell_at=NOW - timedelta(hours=4), window_min=1, lon=-9.5, lat=-12.5)


def no_newer(norads):
    return []


def test_an_object_reported_down_gets_no_new_prediction(store, rows):
    run_once(store, feed(), NOW - timedelta(hours=5))
    asked = []
    result = run_once(store, feed(), NOW, no_newer, lambda norads: asked.append(sorted(norads)) or [FELL])
    assert (result.status, result.saved) == ("ok", 2)
    assert asked == [[5118, 16719, 69793]]  # tracked objects only, in one request
    assert len(rows("select * from predictions where norad = 5118")) == 1
    assert rows("select norad, reported_down_at from objects where reported_down_at is not null") == [
        {"norad": 5118, "reported_down_at": NOW}]
    assert rows("select norad, fell_at, window_min, lon, lat from fall_reports") == [
        {"norad": 5118, "fell_at": FELL.fell_at, "window_min": 1, "lon": -9.5, "lat": -12.5}]


def test_a_later_message_corrects_the_first_without_changing_when_we_heard(store, rows):
    run_once(store, feed(), NOW - timedelta(hours=5))
    run_once(store, feed(), NOW, no_newer, lambda norads: [FELL])
    run_once(store, feed(), NOW + timedelta(hours=1), no_newer, lambda norads: [replace(FELL, lon=20)])
    assert rows("select reported_down_at from objects where norad = 5118") == [{"reported_down_at": NOW}]
    assert rows("select lon from fall_reports") == [{"lon": 20}]


def test_a_withdrawn_report_brings_the_object_back(store, rows):
    run_once(store, feed(), NOW - timedelta(hours=5))
    run_once(store, feed(), NOW, no_newer, lambda norads: [FELL])
    assert run_once(store, feed(), NOW + timedelta(hours=1), no_newer, lambda norads: []).saved == 3
    assert rows("select * from objects where reported_down_at is not null") == [] == rows("select * from fall_reports")


def without(norad):
    head, *lines = feed().files[DECAYING_URL].splitlines()
    return "\n".join([head, *(l for l in lines if f",{norad}," not in l)])


def test_falls_are_looked_for_after_an_object_leaves_the_list(store, rows):
    run_once(store, feed(), NOW - timedelta(hours=5))
    f = feed({DECAYING_URL: without(5118)})
    f.files[CATALOG_URL] = f.files[CATALOG_URL].replace("1971-04-07,PLMSC,,", "1971-04-07,PLMSC,2026-12-22,")
    asked = []
    run_once(store, f, NOW, no_newer, lambda norads: asked.append(sorted(norads)) or [FELL])
    assert asked == [[5118, 16719, 69793]]
    assert len(rows("select * from fall_reports")) == 1
    asked.clear()
    run_once(store, f, NOW + timedelta(hours=1), no_newer, lambda norads: asked.append(sorted(norads)) or [])
    assert asked == [[16719, 69793]]  # the catalogue agrees it fell, so there is nothing more to ask
    assert len(rows("select * from fall_reports")) == 1


def test_when_the_messages_fail_nothing_more_is_asked_of_space_track(store, rows):
    run_once(store, feed(), NOW - timedelta(hours=5))
    run_once(store, feed(), NOW, no_newer, lambda norads: [FELL])
    def down(norads):
        raise SourceError("Space-Track answered 500")
    asked = []
    result = run_once(store, feed(), NOW + timedelta(hours=1), lambda norads: asked.append(norads) or [], down)
    assert (result.status, result.saved, asked) == ("partial", 2, []) and "Space-Track answered 500" in result.note
    assert rows("select reported_down_at from objects where norad = 5118") == [{"reported_down_at": NOW}]  # still down


[FIRST] = files_for([5118])


class Gcat(Feed):
    """GCAT's file of the older objects."""
    def __init__(self, text=None):
        self.asked = []
        self.files = {FIRST: text or fixture_text("gcat.tsv")}

    def says_fell(self, when, where):
        """Change SL-3's row."""
        row = next(l for l in fixture_text("gcat.tsv").splitlines() if l.startswith("S05118"))
        cells = row.split("\t")
        cells[11:14] = when, "R", where
        self.files[FIRST] = fixture_text("gcat.tsv").replace(row, "\t".join(cells))


def verdicts(rows):
    return {r["norad"]: (r["mass_kg"], r["pieces"]) for r in rows("select norad, mass_kg, pieces from objects where pieces is not null")}


def test_gcat_gives_weights_and_the_verdict_follows(store, rows):
    gcat = Gcat()
    assert run_once(store, feed(), NOW, gcat=gcat).status == "ok"
    assert verdicts(rows) == {5118: (1440, "likely"), 16719: (1750, "likely"), 69793: (202, "possible")}  # no Starlinks, no ISS
    assert gcat.asked == [FIRST]
    run_once(store, feed(), NOW + timedelta(days=2), gcat=gcat)
    assert gcat.asked == [FIRST]  # nothing left to learn


def test_without_gcat_the_verdict_stays_open(store, rows):
    run_once(store, feed(), NOW)
    assert verdicts(rows) == {5118: (None, "possible"), 16719: (None, "possible"), 69793: (None, "possible")}


def test_gcat_is_asked_once_a_day_whether_or_not_it_answers(store, rows):
    gcat = Gcat(SourceError("answered 503"))
    result = run_once(store, feed(), NOW, gcat=gcat)
    assert (result.status, result.saved, result.note) == ("partial", 3, "GCAT: answered 503")
    assert run_once(store, feed(), NOW + timedelta(hours=23), gcat=gcat).status == "ok"
    assert gcat.asked == [FIRST]
    run_once(store, feed(), NOW + timedelta(hours=25), gcat=gcat)
    assert gcat.asked == [FIRST] * 2


@pytest.mark.parametrize("trouble", [IncompleteRead(b"half"), "<html>busy</html>", "x" * 200_000])
def test_trouble_with_gcat_never_costs_the_predictions(store, rows, trouble):
    result = run_once(store, feed(), NOW, gcat=Gcat(trouble))
    assert (result.status, result.saved) == ("partial", 3) and result.note.startswith("GCAT: ")
    assert rows("select status from runs") == [{"status": "partial"}]


def falls(f, day):
    """The feeds once the catalogue says that SL-3 fell that day."""
    f.files[CATALOG_URL] = f.files[CATALOG_URL].replace("1971-04-07,PLMSC,,", f"1971-04-07,PLMSC,{day},")
    f.files[DECAYING_URL] = "\n".join(l for l in f.files[DECAYING_URL].splitlines() if ",5118," not in l)


def test_a_fall_is_looked_up_until_its_place_is_known(store, rows):
    f, gcat = feed(), Gcat()
    run_once(store, f, NOW, gcat=gcat)
    falls(f, "2026-12-23")
    gcat.says_fell("2026 Dec 23 0512", "-")
    run_once(store, f, NOW + timedelta(days=2), gcat=gcat)
    assert rows("select * from public_falls") == [
        {"norad": 5118, "fell_at": datetime(2026, 12, 23, 5, 12, tzinfo=timezone.utc), "lon": None, "lat": None}]
    gcat.says_fell("2026 Dec 23 0514", "8W 31N")
    run_once(store, f, NOW + timedelta(days=4), gcat=gcat)
    assert rows("select * from public_falls") == [
        {"norad": 5118, "fell_at": datetime(2026, 12, 23, 5, 14, tzinfo=timezone.utc), "lon": -8, "lat": 31}]
    run_once(store, f, NOW + timedelta(days=6), gcat=gcat)
    assert len(gcat.asked) == 3


def test_an_old_fall_is_no_longer_looked_up(store):
    f, gcat = feed(), Gcat()
    run_once(store, f, NOW, gcat=gcat)
    falls(f, "2026-12-23")
    run_once(store, f, NOW + timedelta(days=70), gcat=gcat)
    assert len(gcat.asked) == 1


def test_gcat_alone_never_says_that_something_is_down(store, rows):
    gcat = Gcat()
    gcat.says_fell("2026 Dec 22 1700", "8W 31N")
    run_once(store, feed(), NOW, gcat=gcat)
    assert run_once(store, feed(), NOW + timedelta(hours=3), gcat=gcat).saved == 3
    assert rows("select decayed_on, reported_down_at from objects where norad = 5118") == [{"decayed_on": None, "reported_down_at": None}]
