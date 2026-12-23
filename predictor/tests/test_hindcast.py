from datetime import datetime, timezone

from reentry.airspace import Chance
from reentry.hindcast import country_chance, last_published

HEAD = ("NORAD_CAT_ID,OBJECT_NAME,EPOCH,CREATION_DATE,MEAN_MOTION,ECCENTRICITY,INCLINATION,RA_OF_ASC_NODE,"
        "ARG_OF_PERICENTER,MEAN_ANOMALY,MEAN_MOTION_DOT")
ROW = "54217,CZ-5B R/B,{},{},16.3,.001,41.5,1,2,3,.05"


def test_uses_the_newest_orbit_that_had_been_published():
    text = "\n".join([HEAD, ROW.format("2022-11-04T01:00:00", "2022-11-04T04:00:00"),
                      ROW.format("2022-11-04T03:00:00", "2022-11-04T07:59:00"),
                      ROW.format("2022-11-04T06:00:00", "2022-11-04T08:20:00")])  # published too late
    orbit = last_published(text, datetime(2022, 11, 4, 8, tzinfo=timezone.utc))
    assert orbit.epoch == datetime(2022, 11, 4, 3, tzinfo=timezone.utc)


def test_country_chance_adds_its_regions():
    chances = [Chance("LECM", "Madrid", .01), Chance("LECB", "Barcelona", .02), Chance("GCCC", "Canarias", .005),
               Chance("LFMM", "Marseille", .03), Chance("KZAK", "Pacific", .1)]
    assert abs(country_chance(chances, "spain") - .035) < 1e-12
    assert abs(country_chance(chances, "france") - .03) < 1e-12
