import numpy as np
from datetime import datetime, timezone

from reentry.atmosphere import density_table
from reentry.sources import SpaceWeather

TABLE = density_table(81.2, datetime(2026, 12, 22, 14, tzinfo=timezone.utc), SpaceWeather(82.1, 104.6, 5))


def test_density_falls_with_height():
    assert (np.diff(TABLE.at(np.array([100., 150, 200, 300]))) < 0).all()


def test_density_is_in_the_known_range():
    assert 1e-10 < TABLE.at(np.array([200.]))[0] < 5e-10  # kg/m3, standard tables give about 2.5e-10
