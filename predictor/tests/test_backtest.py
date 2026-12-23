from dataclasses import replace
from datetime import datetime, timedelta, timezone

import pytest
from conftest import fixture_text

from reentry.backtest import Case, Score, choose_sigma, final_falls, guess, pick_orbits, score, split
from reentry.sources import SpaceWeather, parse_orbits

SL3 = next(o for o in parse_orbits(fixture_text("decaying.csv")) if o.norad == 5118)
T0 = datetime(2025, 6, 1, tzinfo=timezone.utc)


def case(actual_h, nominal_h=100, low_h=80, high_h=120, norad=1):
    return Case(norad, T0 + timedelta(hours=actual_h), actual_h, nominal_h, low_h, high_h)


def test_score():
    # errors: 0% , 25% (100 against 80), 50% (100 against 200, outside the window)
    assert score([case(100), case(80), case(200)]) == Score(3, pytest.approx(2 / 3), pytest.approx(25))


def test_nothing_to_score():
    with pytest.raises(ValueError):
        score([])


def tip(**changed):
    row = {"NORAD_CAT_ID": "7", "MSG_EPOCH": "2025-06-02 10:00:00", "DECAY_EPOCH": "2025-06-02 08:00:00", "WINDOW": "1"}
    return row | changed


def test_final_fall_is_the_last_message_and_must_be_precise():
    messages = [tip(MSG_EPOCH="2025-06-01 10:00:00", DECAY_EPOCH="2025-06-02 03:00:00", WINDOW="300"), tip(),
                tip(NORAD_CAT_ID="8", WINDOW="240"), tip(NORAD_CAT_ID="9", DECAY_EPOCH="")]
    assert final_falls(messages) == {7: datetime(2025, 6, 2, 8, tzinfo=timezone.utc)}


def test_picks_the_orbit_nearest_each_lead_time():
    fall = T0 + timedelta(days=20)
    orbits = [replace(SL3, epoch=fall - timedelta(days=d)) for d in (12, 10.2, 9, 3.4, 2.9, 1.1, 0.2)]
    got = [(fall - o.epoch) / timedelta(days=1) for o in pick_orbits(orbits, fall)]
    assert got == pytest.approx([10.2, 2.9, 1.1])


def test_no_orbit_near_a_lead_time_is_left_out():
    fall = T0 + timedelta(days=20)
    assert pick_orbits([replace(SL3, epoch=fall - timedelta(days=6))], fall) == []


def test_guess_uses_only_the_orbit_given():
    actual = SL3.epoch + timedelta(hours=125)
    c = guess(SL3, actual, SpaceWeather(82.1, 104.6, 5), sigma=0.18)
    assert (c.norad, c.actual_h) == (5118, 125) and 112 < c.nominal_h < 152 and c.low_h < c.nominal_h < c.high_h


def test_split_keeps_each_object_in_one_half_and_tests_on_the_newer():
    cases = [case(h, norad=n) for n, hs in {1: (10, 11), 2: (20, 21), 3: (30, 31), 4: (40, 41)}.items() for h in hs]
    older, newer = split(cases)
    assert {c.norad for c in older} == {1, 2} and {c.norad for c in newer} == {3, 4}


def test_sigma_is_raised_until_nine_in_ten_are_inside():
    def cases_for(sigma):  # inside once the window is wide enough
        return [case(100, nominal_h=130, low_h=130 * (1 - 2 * sigma), high_h=130 * (1 + 2 * sigma))] * 10
    assert choose_sigma(cases_for) == pytest.approx(0.18)
    assert choose_sigma(lambda s: cases_for(s - 0.10)) == pytest.approx(0.22)


def test_sigma_that_never_works_is_an_error():
    with pytest.raises(ValueError):
        choose_sigma(lambda s: [case(500)])
