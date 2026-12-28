import time
from dataclasses import replace
from datetime import datetime, timedelta, timezone

import numpy as np
import pytest
from conftest import fixture_text

from reentry.atmosphere import Air
from reentry.decay import (PUBLISHED_LAG, Skipped, _Descent, _measured_drag, _start_radius, nominal_track, possible_path,
                           simulate)
from reentry.sources import SpaceWeather, Weather, parse_orbits

SL3 = next(o for o in parse_orbits(fixture_text("decaying.csv")) if o.norad == 5118)


def steady(*activity):
    """Air under the same solar activity every day."""
    return Air(SL3.inc, Weather(SL3.epoch.date(), (SpaceWeather(*activity),)))


AIR = steady(82.1, 104.6, 5)
FALLS = simulate(SL3, AIR)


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
    simulate(SL3, AIR)
    assert time.perf_counter() - start < 5


def test_more_solar_activity_means_sooner():
    """With the object's own drag held fixed; the measured rate would otherwise hide the difference."""
    calm = steady(70, 70, 5)
    busy = steady(200, 200, 5)
    drag = 0.005
    assert simulate(SL3, busy, runs=1, drag=drag).nominal.hours < simulate(SL3, calm, runs=1, drag=drag).nominal.hours


@pytest.mark.parametrize("ndot", [0.0, -0.001, float("nan")])
def test_rising_or_broken_orbit_is_skipped(ndot):
    got = simulate(replace(SL3, ndot=ndot), AIR)
    assert isinstance(got, Skipped) and got.reason


@pytest.mark.parametrize("laps", [0.0, 1.0, 14.0, 17.5, float("nan")])
def test_orbit_outside_the_model_is_skipped(laps):
    assert isinstance(simulate(replace(SL3, mean_motion=laps), AIR), Skipped)


def test_very_slow_decay_gives_up():
    got = simulate(replace(SL3, ndot=1e-5), AIR)
    assert isinstance(got, Skipped) and "40 days" in got.reason


def test_same_seed_same_answer():
    again = simulate(SL3, AIR)
    for field in ("hours", "lon", "lat"):
        assert np.array_equal(getattr(again, field), getattr(FALLS, field))
    assert not np.array_equal(simulate(SL3, AIR, seed=2).hours, FALLS.hours)


def test_starts_where_the_orbit_data_says():
    first = nominal_track(SL3, AIR)[0]
    m = np.radians(SL3.mean_anom)
    u = np.radians(SL3.argp) + m + 2 * SL3.ecc * np.sin(m)  # the true angle, for a slightly stretched orbit
    assert first.hours == 0
    assert first.lat == pytest.approx(np.degrees(np.arcsin(np.sin(np.radians(SL3.inc)) * np.sin(u))), abs=0.01)
    assert first.alt_km == pytest.approx(214.4 - 6592.5 * SL3.ecc * np.cos(m), abs=0.5)


def test_ground_position_against_sidereal_time():
    """At the first crossing of the equator going north, longitude is the node minus Greenwich sidereal angle."""
    o = replace(SL3, argp=0.0, mean_anom=0.0, raan=100.0, epoch=datetime(2000, 1, 1, 12, tzinfo=timezone.utc))
    first = nominal_track(o, AIR)[0]
    assert first.lat == pytest.approx(0, abs=1e-6)
    assert first.lon == pytest.approx(100.0 - 280.4606 + 360 - 0, abs=0.01) or \
        first.lon == pytest.approx(100.0 - 280.4606, abs=0.01)


def test_track_ends_where_the_pulse_goes():
    track, spot = nominal_track(SL3, AIR), FALLS.nominal
    end = track[-1]
    assert abs(end.lat - spot.lat) < 0.5 and abs(end.alt_km - 80) < 1
    assert apart(end.lon, end.lat, spot.lon, spot.lat) < 0.5
    gaps = np.diff([p.hours for p in track]) * 60
    assert np.allclose(gaps[:-1], 2) and 0 < gaps[-1] <= 2.01


def test_path_covers_the_window_minute_by_minute():
    path = possible_path(SL3, AIR, FALLS)
    hours = np.array([p.hours for p in path])
    assert hours[0] == pytest.approx(FALLS.low_h, abs=0.02) and hours[-1] == pytest.approx(FALLS.high_h, abs=0.02)
    assert np.allclose(np.diff(hours) * 60, 1, atol=1e-6)
    assert sum(p.weight for p in path) == pytest.approx(1)
    assert min(p.weight for p in path) >= 0


def test_path_passes_through_the_simulated_places():
    path = possible_path(SL3, AIR, FALLS)
    hours = np.array([p.hours for p in path])
    inside = np.flatnonzero((FALLS.hours > hours[0]) & (FALLS.hours < hours[-1]))[:200]
    for i in inside:
        p = path[int(np.abs(hours - FALLS.hours[i]).argmin())]
        assert apart(p.lon, p.lat, FALLS.lon[i], FALLS.lat[i]) < 3  # half a minute is about 2 degrees


def test_path_is_heaviest_near_the_middle():
    path = possible_path(SL3, AIR, FALLS)
    w = np.array([p.weight for p in path])
    third = len(w) // 3
    assert w[third:2 * third].sum() > w[:third].sum() and w[third:2 * third].sum() > w[-third:].sum()


def test_track_can_be_made_to_end_at_a_known_time():
    track = nominal_track(SL3, AIR, ends_at_h=100.0)
    assert track[-1].hours == pytest.approx(100) and abs(track[-1].alt_km - 80) < 1
    place = min(possible_path(SL3, AIR, FALLS), key=lambda p: abs(p.hours - 100))
    assert apart(track[-1].lon, track[-1].lat, place.lon, place.lat) < 3


def test_stretched_orbit_is_skipped():
    """Past falls show the model fails on very stretched orbits."""
    got = simulate(replace(SL3, ecc=0.0301), AIR)
    assert isinstance(got, Skipped) and "stretched" in got.reason
    assert not isinstance(simulate(replace(SL3, ecc=0.0299, mean_motion=15.8, ndot=0.02), AIR), Skipped)


def test_falls_already_ruled_out_are_left_out():
    """If it is still up at the middle of the window, the earlier half of the falls cannot have happened."""
    after = FALLS.nominal.hours
    still_up = simulate(SL3, AIR, after_h=after)
    assert len(still_up.hours) == 4000 and still_up.hours.min() > after
    assert after <= still_up.low_h < still_up.nominal.hours < still_up.high_h
    assert still_up.nominal.hours == pytest.approx(np.median(still_up.hours), rel=1e-3)
    later = FALLS.hours[FALLS.hours > after]
    assert np.median(still_up.hours) == pytest.approx(np.median(later), rel=0.01)


def test_nothing_changes_while_every_fall_is_still_possible():
    same = simulate(SL3, AIR, after_h=1)
    assert (same.hours == FALLS.hours).all() and same.nominal == FALLS.nominal


def test_after_the_window_the_whole_prediction_stands():
    """So the site can say it is expected to have fallen, rather than keep moving the window."""
    assert (simulate(SL3, AIR, after_h=FALLS.high_h + 1).hours == FALLS.hours).all()


# About 152 by 419 km: half its long axis is 6,664 km.
STRETCHED = replace(SL3, mean_motion=15.96, ecc=0.02, ndot=0.004)


def test_a_stretched_orbit_rounds_out_as_it_falls():
    """Drag bites hardest at the low point, so the high point comes down first."""
    track = nominal_track(STRETCHED, AIR)
    heights = np.array([p.alt_km for p in track])
    lap = 45  # points, 2 minutes apart
    swing = [np.ptp(heights[i:i + lap]) for i in (0, len(heights) // 2, len(heights) - 3 * lap)]
    assert 230 < swing[0] < 290 and swing[0] > swing[1] > swing[2]
    assert heights[:lap].min() == pytest.approx(152, abs=3)


def test_published_rate_is_matched_whatever_the_shape():
    """The simulated orbit must shrink at first as fast as the published figures say, allowing for their lag."""
    for orbit in (SL3, STRETCHED):
        d = _Descent(orbit, AIR)
        drag = _measured_drag(orbit, AIR, [])
        km_per_day = (d.a[0] - d.a[1]) / d.fly(drag, every_step=True).seconds[1, 0] * 86400
        assert km_per_day == pytest.approx(PUBLISHED_LAG * 2 / 3 * d.a[0] * 2 * orbit.ndot / orbit.mean_motion, rel=0.05)


def shrinking(times_h, faster):
    """Earlier orbits of SL-3 as they would be if its drag were `faster` times what its latest rate says."""
    d = _Descent(replace(SL3, mean_motion=16.0), AIR)
    drag = _measured_drag(SL3, AIR, []) * faster
    seconds = d.fly(1, every_step=True).seconds[:, 0]
    now = np.interp(-_start_radius(SL3), -d.a, seconds)
    out = []
    for h in times_h:
        a = np.interp(now - h * 3600 * drag, seconds, d.a)
        out.append(replace(SL3, epoch=SL3.epoch - timedelta(hours=h), mean_motion=86400 / (2 * np.pi) * np.sqrt(398600.4418 / a**3)))
    return out


def test_drag_is_averaged_with_what_earlier_orbits_show():
    alone = _measured_drag(SL3, AIR, [])
    assert _measured_drag(SL3, AIR, shrinking((8, 20, 30, 44), 1.44)) == pytest.approx(alone * 1.2, rel=0.01)
    assert simulate(SL3, AIR, earlier=shrinking((8, 20, 30, 44), 1.44)).nominal.hours == pytest.approx(FALLS.nominal.hours / 1.2, rel=0.01)


def test_one_bad_earlier_orbit_hardly_matters():
    good = shrinking((6, 12, 18, 24, 30, 36, 42), 1.44)
    bad = [replace(o, mean_motion=15.9) if i == 3 else o for i, o in enumerate(good)]
    assert _measured_drag(SL3, AIR, bad) == pytest.approx(_measured_drag(SL3, AIR, good), rel=0.05)


def test_earlier_orbits_that_cannot_help_are_ignored():
    alone = _measured_drag(SL3, AIR, [])
    for useless in (shrinking((3,), 2), shrinking((60, 80), 2), shrinking((24,), -1), [SL3]):
        assert _measured_drag(SL3, AIR, useless) == alone


def test_path_and_track_use_the_same_drag_as_the_falls():
    earlier = shrinking((8, 20, 30, 44), 1.44)
    falls = simulate(SL3, AIR, earlier=earlier)
    end = nominal_track(SL3, AIR, earlier=earlier)[-1]
    assert end.hours == pytest.approx(falls.nominal.hours)
    near = min(possible_path(SL3, AIR, falls, earlier=earlier), key=lambda p: abs(p.hours - end.hours))
    assert apart(near.lon, near.lat, falls.nominal.lon, falls.nominal.lat) < 3


def test_the_low_point_of_the_orbit_moves_round():
    """Earth's bulge turns the orbit within its plane: about 8 degrees a day here for an inclination of 41.5."""
    o = replace(SL3, inc=41.5, ecc=0.0)
    d = _Descent(o, AIR)
    drag = _measured_drag(o, AIR, [])
    f = d.fly(drag, every_step=True)
    day = np.interp(3600, f.seconds[:, 0], f.swung[:, 0]) * 24
    assert np.degrees(day) == pytest.approx(8.0, abs=0.3)


def stormy(*days, ap=150):
    """Quiet, but for storms on these days, counted from the orbit's own."""
    first = SL3.epoch.date() - timedelta(days=5)
    return Air(SL3.inc, Weather(first, tuple(SpaceWeather(82.1, 104.6, ap if i - 5 in days else 5) for i in range(30))))


def hours(air, **more):
    return simulate(SL3, air, runs=1, **more).nominal.hours


def test_a_storm_on_the_way_brings_the_fall_forward():
    quiet = hours(stormy())
    assert hours(stormy(2)) < 0.99 * quiet
    assert hours(stormy(2, 3)) < hours(stormy(2))
    assert hours(stormy(20)) == pytest.approx(quiet)  # long after it is down


def test_a_storm_that_is_over_is_not_taken_for_the_object_itself():
    """It sank fast in thick air, so once the air is thin again it will last longer."""
    assert hours(stormy(-1, 0)) > 1.03 * hours(stormy())


def test_in_steady_air_twice_the_drag_takes_half_the_time():
    d = _Descent(SL3, AIR)
    f = d.fly([0.005, 0.01])
    for y in (f.seconds, f.turned, f.swung, f.drifted):
        assert y[0] == pytest.approx(2 * y[1], rel=1e-9)


def test_drag_can_be_found_from_the_time_whatever_the_weather():
    d = _Descent(SL3, stormy(1, 4))
    wanted = np.array([30., 75, 76, 130, 300])
    assert d.fly(d.drag_for(wanted, 0.01)).seconds / 3600 == pytest.approx(wanted, abs=0.001)


def test_drag_is_read_right_from_orbits_seen_during_a_storm():
    """Fly an orbit down through a storm with a known drag, and measure it from where it was seen."""
    air, high = stormy(-1), replace(SL3, mean_motion=16.1, epoch=SL3.epoch - timedelta(days=2))
    d = _Descent(high, air)
    seconds = d.fly(0.01, every_step=True).seconds[:, 0]
    when = np.arange(0, 48, 6) * 3600.
    assert d.drag_shown(when, np.interp(when, seconds, d.a)) == pytest.approx(0.01, rel=0.01)


def test_path_agrees_with_the_falls_through_a_storm():
    air = stormy(3)
    falls = simulate(SL3, air)
    path = possible_path(SL3, air, falls)
    at = np.array([p.hours for p in path])
    for i in range(1, 200):
        if at[0] < falls.hours[i] < at[-1]:
            p = path[int(np.abs(at - falls.hours[i]).argmin())]
            assert apart(p.lon, p.lat, falls.lon[i], falls.lat[i]) < 3
    weight = np.array([p.weight for p in path])
    inside = np.sort(falls.hours[(falls.hours > at[0]) & (falls.hours < at[-1])])
    assert np.interp(0.5, np.cumsum(weight), at) == pytest.approx(np.median(inside), rel=0.02)
    end = nominal_track(SL3, air)[-1]
    assert (end.hours, end.lon, end.lat) == pytest.approx((falls.nominal.hours, falls.nominal.lon, falls.nominal.lat), abs=1e-3)
