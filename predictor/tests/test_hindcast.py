from reentry.airspace import Chance
from reentry.hindcast import country_chance

def test_country_chance_adds_its_regions():
    chances = [Chance("LECM", "Madrid", .01), Chance("LECB", "Barcelona", .02), Chance("GCCC", "Canarias", .005),
               Chance("LFMM", "Marseille", .03), Chance("KZAK", "Pacific", .1)]
    assert abs(country_chance(chances, "spain") - .035) < 1e-12
    assert abs(country_chance(chances, "france") - .03) < 1e-12
