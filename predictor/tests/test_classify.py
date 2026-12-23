from dataclasses import replace

import pytest
from conftest import fixture_text

from reentry.classify import classify
from reentry.sources import CatalogEntry, parse_orbits

ORBIT = parse_orbits(fixture_text("decaying.csv"))[0]


@pytest.mark.parametrize("name,kind,rcs,want", [
    ("SL-3 R/B", "R/B", 6.3, "stage"), ("COSMOS 1743", "PAY", 8.0, "satellite"),
    ("STARLINK-1234", "PAY", 12.0, "burns_up"), ("KNACKSAT", "PAY", 0.1, "ignored"),
    ("FENGYUN 1C DEB", "DEB", 0.02, "ignored"), ("NEW SAT", "PAY", None, "ignored"),
    ("NO SIZE R/B", "R/B", None, "stage")])
def test_classify(name, kind, rcs, want):
    entry = CatalogEntry(ORBIT.norad, kind, "US", None, None, rcs)
    assert classify(replace(ORBIT, name=name), entry) == want


def test_object_missing_from_the_catalogue_is_judged_by_name():
    assert classify(replace(ORBIT, name="NEW R/B"), None) == "stage"
    assert classify(replace(ORBIT, name="STARLINK-99999"), None) == "burns_up"
    assert classify(replace(ORBIT, name="NEW SAT"), None) == "ignored"
