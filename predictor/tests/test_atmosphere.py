from datetime import date, datetime, timezone

import numpy as np
import pytest

from reentry.atmosphere import Air, density_table, height_gain
from reentry.sources import SpaceWeather, Weather

TABLE = density_table(81.2, datetime(2026, 12, 22, 14, tzinfo=timezone.utc), SpaceWeather(82.1, 104.6, 5))


def test_density_falls_with_height():
    assert (np.diff(TABLE.at(np.array([100., 150, 200, 300]))) < 0).all()


def test_density_is_in_the_known_range():
    assert 1e-10 < TABLE.at(np.array([200.]))[0] < 5e-10  # kg/m3, standard tables give about 2.5e-10


def test_real_height_over_a_round_orbit():
    """Against SGP4, the standard public orbit model: the orbit's true distance from Earth's centre is
    3.3 km less than its laps per day suggest above the equator, and 1.6 km more on average over the poles."""
    around = np.linspace(0, 2 * np.pi, 360, endpoint=False)
    assert height_gain(0, around) == pytest.approx(np.full(360, -3.3), abs=0.1)
    flattening = 21.385 * np.sin(around) ** 2  # sea level is 21 km nearer the centre at the poles
    assert (height_gain(90, around) - flattening).mean() == pytest.approx(1.6, abs=0.1)


def test_sea_level_is_lower_at_the_poles():
    pole, equator = height_gain(90, np.array([np.pi / 2, 0]))
    assert pole - equator == pytest.approx(21.385 - 3.4, abs=0.1)


def test_a_polar_orbit_meets_thinner_air_low_down():
    """It is higher above the ground than an equatorial one of the same size, which matters most near the end."""
    when, sw = datetime(2026, 12, 22, 14, tzinfo=timezone.utc), SpaceWeather(82.1, 104.6, 5)
    flat, polar = density_table(5, when, sw), density_table(90, when, sw)
    ratio = polar.at(np.array([110., 250])) / flat.at(np.array([110., 250]))
    assert ratio[0] < 0.6 and ratio[0] < ratio[1]


def test_air_thickens_in_a_storm_and_changes_evenly_between_noons():
    weather = Weather(date(2026, 12, 21), (SpaceWeather(82.1, 104.6, 5), SpaceWeather(82.1, 104.6, 100)))
    air, high = Air(81.2, weather), np.array([250.])
    quiet, midnight, storm = (air.at(datetime(2026, 12, day, hour, tzinfo=timezone.utc)).at(high)[0]
                              for day, hour in ((21, 12), (22, 0), (22, 12)))
    assert 1.2 < storm / quiet < 1.7
    assert midnight == pytest.approx((quiet * storm) ** 0.5)
    assert air.at(datetime(2027, 1, 9, tzinfo=timezone.utc)).at(high)[0] == pytest.approx(storm)  # nothing later is known
