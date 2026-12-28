import pytest

from reentry.pieces import FINDS, HEAVY_KG, LIGHT_KG, by_weight, judge


@pytest.mark.parametrize("name, mass, chance", [
    ("ELECTRON KICK STAGE R/B", 43, "unlikely"),
    ("PEGASUS R/B", 202, "possible"),
    ("ELECTRON R/B", 250, "possible"),
    ("FIREFLY ALPHA R/B", 909, "likely"),
    ("SL-3 R/B", 1440, "likely"),
    ("COSMOS 1743", 1750, "likely"),
    ("SOMETHING NEW R/B", None, "possible"),
])
def test_goes_by_weight_when_nothing_like_it_has_been_found(name, mass, chance):
    verdict = judge(name, mass)
    assert (verdict.chance, verdict.find) == (chance, None)


def test_limits():
    assert [by_weight(m) for m in (LIGHT_KG - 1, LIGHT_KG, HEAVY_KG - 1, HEAVY_KG)] == ["unlikely", "possible", "possible", "likely"]


@pytest.mark.parametrize("name, where", [
    ("ZHUQUE-2E R/B", "Indonesia"), ("CZ-3B R/B", "Paraguay"), ("CZ-7 R/B", "Utah"), ("FALCON 9 R/B", "Indonesia"),
    ("DELTA 2 R/B(1)", "South Africa"), ("DELTA 2 R/B(2) [PAM-D]", "Uruguay"), ("SL-23 R/B", "Peru")])
def test_a_find_from_the_same_kind_of_stage_counts_more_than_weight(name, where):
    verdict = judge(name, 1)
    assert verdict.chance == "likely" and verdict.find.where == where


@pytest.mark.parametrize("name", ["ZHUQUE-2 R/B", "CZ-7A R/B", "FALCON 9 DEB", "ATLAS 5 STAR 48-B R/B", "DELTA 1 R/B(2)"])
def test_other_stages_do_not_borrow_a_find(name):
    assert judge(name, 1).find is None


# Empty weights in GCAT of the stages whose pieces were found and identified, in the order they fell.
FOUND_KG = {"1996-019B": 924, "1993-032C": 132, "1993-068C": 132, "2003-058C": 132, "2016-042E": 6000, "2016-050B": 4000,
            "2017-086D": 8300, "2017-078B": 2800, "2021-017BN": 4000, "2025-022Y": 4000, "2026-234L": 5000}


def test_weight_alone_would_not_have_called_any_found_stage_burned_up():
    assert "unlikely" not in {by_weight(kg) for kg in FOUND_KG.values()}


def test_every_find_names_its_source():
    assert all(find.source.startswith("https://") and find.year >= 2000 for _, find in FINDS)
