import time
from dataclasses import replace
from datetime import datetime, timezone

import numpy as np
import pytest
from conftest import fixture_text

from reentry.atmosphere import density_table
from reentry.decay import Skipped, nominal_track, possible_path, simulate
from reentry.sources import SpaceWeather, parse_orbits

SL3 = next(o for o in parse_orbits(fixture_text("decaying.csv")) if o.norad == 5118)
TABLE = density_table(SL3.inc, SL3.epoch, SpaceWeather(82.1, 104.6, 5))
FALLS = simulate(SL3, TABLE)


def apart(lon1, lat1, lon2, lat2):
    """Degrees of arc between two places."""
    a, b, c, d = map(np.radians, (lon1, lat1, lon2, lat2))
    return np.degrees(np.arccos(np.clip(np.sin(b) * np.sin(d) + np.cos(b) * np.cos(d) * np.cos(a - c), -1, 1)))


def test_real_rocket_body():
    assert 112 < FALLS.nominal.hours < 152
    assert 80 < FALLS.low_h < FALLS.nominal.hours < FALLS.high_h < 205
    assert abs(FALLS.lat).max() <= SL3.inc + 0.5 and abs(FALLS.lon).max() <= 180
    assert FALLS.margin_h == pytest.approx((FALLS.high_h - FALLS.low_h) / 2)
    assert len(FALLS.hours) == 4000


def test_is_quick():
    start = time.perf_counter()
    simulate(SL3, TABLE)
    assert time.perf_counter() - start < 5


def test_more_solar_activity_means_sooner():
    """With the object's own drag held fixed; the measured rate would otherwise hide the difference."""
    calm = density_table(SL3.inc, SL3.epoch, SpaceWeather(70, 70, 5))
    busy = density_table(SL3.inc, SL3.epoch, SpaceWeather(200, 200, 5))
    drag = 0.005
    assert simulate(SL3, busy, runs=1, drag=drag).nominal.hours < simulate(SL3, calm, runs=1, drag=drag).nominal.hours


@pytest.mark.parametrize("ndot", [0.0, -0.001, float("nan")])
def test_rising_or_broken_orbit_is_skipped(ndot):
    got = simulate(replace(SL3, ndot=ndot), TABLE)
    assert isinstance(got, Skipped) and got.reason


@pytest.mark.parametrize("laps", [0.0, 1.0, 14.0, 17.5, float("nan")])
def test_orbit_outside_the_model_is_skipped(laps):
    assert isinstance(simulate(replace(SL3, mean_motion=laps), TABLE), Skipped)


def test_very_slow_decay_gives_up():
    got = simulate(replace(SL3, ndot=1e-5), TABLE)
    assert isinstance(got, Skipped) and "40 days" in got.reason


def test_same_seed_same_answer():
    again = simulate(SL3, TABLE)
    for field in ("hours", "lon", "lat"):
        assert np.array_equal(getattr(again, field), getattr(FALLS, field))
    assert not np.array_equal(simulate(SL3, TABLE, seed=2).hours, FALLS.hours)


def test_starts_where_the_orbit_data_says():
    first = nominal_track(SL3, TABLE)[0]
    u = np.radians(SL3.argp + SL3.mean_anom)
    assert first.hours == 0
    assert first.lat == pytest.approx(np.degrees(np.arcsin(np.sin(np.radians(SL3.inc)) * np.sin(u))), abs=0.01)
    assert first.alt_km == pytest.approx(214.4, abs=0.5)


def test_ground_position_against_sidereal_time():
    """At the first crossing of the equator going north, longitude is the node minus Greenwich sidereal angle."""
    o = replace(SL3, argp=0.0, mean_anom=0.0, raan=100.0, epoch=datetime(2000, 1, 1, 12, tzinfo=timezone.utc))
    first = nominal_track(o, TABLE)[0]
    assert first.lat == pytest.approx(0, abs=1e-6)
    assert first.lon == pytest.approx(100.0 - 280.4606 + 360 - 0, abs=0.01) or \
        first.lon == pytest.approx(100.0 - 280.4606, abs=0.01)


def test_track_ends_where_the_pulse_goes():
    track, spot = nominal_track(SL3, TABLE), FALLS.nominal
    end = track[-1]
    assert abs(end.lat - spot.lat) < 0.5 and abs(end.alt_km - 80) < 1
    assert apart(end.lon, end.lat, spot.lon, spot.lat) < 0.5
    gaps = np.diff([p.hours for p in track]) * 60
    assert np.allclose(gaps[:-1], 2) and 0 < gaps[-1] <= 2.01


def test_path_covers_the_window_minute_by_minute():
    path = possible_path(SL3, TABLE, FALLS)
    hours = np.array([p.hours for p in path])
    assert hours[0] == pytest.approx(FALLS.low_h, abs=0.02) and hours[-1] == pytest.approx(FALLS.high_h, abs=0.02)
    assert np.allclose(np.diff(hours) * 60, 1, atol=1e-6)
    assert sum(p.weight for p in path) == pytest.approx(1)
    assert min(p.weight for p in path) >= 0


def test_path_passes_through_the_simulated_places():
    path = possible_path(SL3, TABLE, FALLS)
    hours = np.array([p.hours for p in path])
    inside = np.flatnonzero((FALLS.hours > hours[0]) & (FALLS.hours < hours[-1]))[:200]
    for i in inside:
        p = path[int(np.abs(hours - FALLS.hours[i]).argmin())]
        assert apart(p.lon, p.lat, FALLS.lon[i], FALLS.lat[i]) < 3  # half a minute is about 2 degrees


def test_path_is_heaviest_near_the_middle():
    path = possible_path(SL3, TABLE, FALLS)
    w = np.array([p.weight for p in path])
    third = len(w) // 3
    assert w[third:2 * third].sum() > w[:third].sum() and w[third:2 * third].sum() > w[-third:].sum()


def test_track_can_be_made_to_end_at_a_known_time():
    track = nominal_track(SL3, TABLE, ends_at_h=100.0)
    assert track[-1].hours == pytest.approx(100) and abs(track[-1].alt_km - 80) < 1
    place = min(possible_path(SL3, TABLE, FALLS), key=lambda p: abs(p.hours - 100))
    assert apart(track[-1].lon, track[-1].lat, place.lon, place.lat) < 3


def test_stretched_orbit_is_skipped():
    """The model assumes a near-circular orbit, and past falls show it fails on stretched ones."""
    got = simulate(replace(SL3, ecc=0.0101), TABLE)
    assert isinstance(got, Skipped) and "stretched" in got.reason
    assert not isinstance(simulate(replace(SL3, ecc=0.0099), TABLE), Skipped)


def test_falls_already_ruled_out_are_left_out():
    """If it is still up at the middle of the window, the earlier half of the falls cannot have happened."""
    after = FALLS.nominal.hours
    still_up = simulate(SL3, TABLE, after_h=after)
    assert len(still_up.hours) == 4000 and still_up.hours.min() > after
    assert after <= still_up.low_h < still_up.nominal.hours < still_up.high_h
    assert still_up.nominal.hours == pytest.approx(np.median(still_up.hours), rel=1e-3)
    later = FALLS.hours[FALLS.hours > after]
    assert np.median(still_up.hours) == pytest.approx(np.median(later), rel=0.01)


def test_nothing_changes_while_every_fall_is_still_possible():
    same = simulate(SL3, TABLE, after_h=1)
    assert (same.hours == FALLS.hours).all() and same.nominal == FALLS.nominal


def test_after_the_window_the_whole_prediction_stands():
    """So the site can say it is expected to have fallen, rather than keep moving the window."""
    assert (simulate(SL3, TABLE, after_h=FALLS.high_h + 1).hours == FALLS.hours).all()
