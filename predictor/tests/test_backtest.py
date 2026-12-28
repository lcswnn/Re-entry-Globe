import math
from dataclasses import replace
from datetime import datetime, timedelta, timezone

import pytest
from conftest import fixture_text

from reentry.backtest import TEST_FROM, Case, Score, choose_sigma, final_falls, guess, known_by, score, split
from reentry.sources import SpaceWeather, Weather, parse_orbits

SL3 = next(o for o in parse_orbits(fixture_text("decaying.csv")) if o.norad == 5118)
T0 = datetime(2025, 6, 1, tzinfo=timezone.utc)
WEATHER = Weather(SL3.epoch.date(), (SpaceWeather(82.1, 104.6, 5),))


def case(actual_h, nominal_h=100, low_h=80, high_h=120, norad=1):
    return Case(norad, T0 + timedelta(hours=actual_h), 3, actual_h, nominal_h, low_h, high_h)


def test_score():
    # errors: 0% , 25% (100 against 80), 50% (100 against 200, outside the window)
    assert score([case(100), case(80), case(200)]) == Score(3, pytest.approx(2 / 3), pytest.approx(25), pytest.approx(20), pytest.approx(1 / 3))


def test_a_fall_called_not_due_counts_as_a_miss():
    missed = case(100, math.inf, math.inf, math.inf)
    assert score([case(100), case(100), missed]) == Score(3, pytest.approx(2 / 3), 0, 0, pytest.approx(2 / 3))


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


def orbit(epoch_h, published_h):
    return replace(SL3, epoch=T0 + timedelta(hours=epoch_h), published=T0 + timedelta(hours=published_h))


def test_only_orbits_already_published_are_used():
    a, b, late = orbit(-30, -28), orbit(-10, -4), orbit(-5, 1)
    assert known_by([late, a, b], T0) == [a, b]


def test_an_old_orbit_is_no_basis_for_a_prediction():
    assert known_by([orbit(-73, -70)], T0) == []


def test_guess_counts_from_the_moment_of_prediction():
    made = SL3.epoch + timedelta(hours=20)
    c = guess([SL3], made, made + timedelta(hours=100), 4, WEATHER, sigma=0.18)
    assert (c.norad, c.lead_days, c.actual_h) == (5118, 4, 100)
    assert 92 < c.nominal_h < 132 and 0 < c.low_h < c.nominal_h < c.high_h


def test_guess_does_not_assume_the_object_is_still_up():
    early, late = (guess([SL3], made, made + timedelta(hours=100), 4, WEATHER, sigma=0.18)
                   for made in (SL3.epoch + timedelta(hours=h) for h in (20, 120)))
    assert late.nominal_h == pytest.approx(early.nominal_h - 100) and late.low_h == pytest.approx(early.low_h - 100)


def test_guess_says_why_it_could_not():
    made = SL3.epoch + timedelta(hours=1)
    fell = made + timedelta(hours=100)
    assert "stretched" in guess([replace(SL3, ecc=0.2)], made, fell, 4, WEATHER, 0.18)
    assert guess([replace(SL3, ndot=1e-5)], made, fell, 4, WEATHER, 0.18).nominal_h == math.inf


def test_split_is_by_a_fixed_date():
    before, after = (replace(case(100), fell_at=TEST_FROM + timedelta(seconds=s)) for s in (-1, 0))
    assert split([after, before]) == ([before], [after])


def test_the_smallest_spread_that_holds_95_in_100_is_chosen():
    def cases_for(sigma):  # inside once the window is wide enough: from 0.15 up
        return [case(100, nominal_h=130, low_h=130 * (1 - 1.55 * sigma), high_h=200)] * 10
    assert choose_sigma(cases_for) == pytest.approx(0.15)


def test_sigma_that_never_works_is_an_error():
    with pytest.raises(ValueError):
        choose_sigma(lambda s: [case(500)])
