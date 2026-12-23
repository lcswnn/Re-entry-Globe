from pathlib import Path

import numpy as np
import pytest

from reentry.airspace import Airspaces
from reentry.decay import Falls, Spot

AIR = Airspaces.load(Path(__file__).parents[2] / "data" / "airspaces.geojson")


def falls_at(places):
    lon, lat = np.array(places, dtype=float).T
    hours = np.ones(len(places))
    return Falls(hours, lon, lat, Spot(1, lon[0], lat[0]), 1, 1, 0, 0.01)


@pytest.mark.parametrize("lon,lat,want", [
    (-3.7, 40.4, "LECM"), (2.2, 41.4, "LECB"), (5.4, 43.3, "LFMM"), (-105, 39.7, "KZDV"),
    (179.5, -18, "NFFJ"), (-179.5, -18, "NFFJ"), (-121, -13, "NTTT")])
def test_find(lon, lat, want):
    assert AIR.find(lon, lat) == want


def test_chances_count_runs_once():
    c = AIR.chances(falls_at([(-3.7, 40.4)] * 30 + [(2.2, 41.4)] * 10))
    assert [(x.id, x.p) for x in c] == [("LECM", .75), ("LECB", .25)]
    assert c[0].name == "Madrid"


def test_overlaps_never_exceed_one():
    rng = np.random.default_rng(3)
    places = np.column_stack([rng.uniform(-180, 180, 4000), np.degrees(np.arcsin(rng.uniform(-1, 1, 4000)))])
    c = AIR.chances(falls_at(places))
    assert 0.9 < sum(x.p for x in c) <= 1
    assert [x.p for x in c] == sorted((x.p for x in c), reverse=True)


def test_counting_agrees_with_looking_up_one_by_one():
    rng = np.random.default_rng(4)
    places = np.column_stack([rng.uniform(-180, 180, 300), rng.uniform(-60, 60, 300)])
    ids = [AIR.find(*p) for p in places]
    for x in AIR.chances(falls_at(places)):
        assert x.p == pytest.approx(ids.count(x.id) / 300)


def test_places_in_no_region_count_for_none():
    nowhere = next((x, y) for y in range(-89, 90) for x in range(-180, 180, 5) if AIR.find(x, y) is None)
    c = AIR.chances(falls_at([nowhere, (-3.7, 40.4)]))
    assert [(x.id, x.p) for x in c] == [("LECM", .5)]


def test_moments_say_when_each_airspace_could_be_hit():
    lon, lat = np.array([(-3.7, 40.4)] * 3 + [(2.2, 41.4)]).T
    falls = Falls(np.array([1.01, 1.02, 1.3, 1.3]), lon, lat, Spot(1.01, -3.7, 40.4), 1, 1.3, 0.15, 0.01)
    got = AIR.moments(falls)
    assert [(round(m.hours, 3), m.id, m.share) for m in got] == [
        (1.167, "LECM", .5), (1.333, "LECB", .25), (1.333, "LECM", .25)]


def test_moments_include_falls_outside_every_airspace():
    nowhere = next((x, y) for y in range(-89, 90) for x in range(-180, 180, 5) if AIR.find(x, y) is None)
    [m] = AIR.moments(falls_at([nowhere]))
    assert (m.id, m.share) == (None, 1)
