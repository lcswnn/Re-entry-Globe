import numpy as np
import pytest

from reentry.airspace import Chance
from reentry.decay import Falls, Spot
from reentry.hindcast import between, country_chance


def test_between_keeps_the_falls_in_a_stretch_of_time_and_their_share():
    falls = Falls(np.array([1., 2., 2.5, 4.]), np.array([10., 20., 30., 40.]), np.array([1., 2., 3., 4.]),
                  Spot(2., 20., 2.), 1, 4, 1.5, .01)
    kept, share = between(falls, 2, 3)
    assert kept.hours.tolist() == [2, 2.5] and kept.lon.tolist() == [20, 30] and kept.lat.tolist() == [2, 3]
    assert share == pytest.approx(.5)


def test_country_chance_adds_its_regions():
    chances = [Chance("LECM", "Madrid", .01), Chance("LECB", "Barcelona", .02), Chance("GCCC", "Canarias", .005),
               Chance("LFMM", "Marseille", .03), Chance("KZAK", "Pacific", .1)]
    assert abs(country_chance(chances, "spain") - .035) < 1e-12
    assert abs(country_chance(chances, "france") - .03) < 1e-12
