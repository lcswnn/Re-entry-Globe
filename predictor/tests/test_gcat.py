from datetime import datetime, timezone

import pytest
from conftest import fixture_text

from reentry.gcat import FILES, PublicFall, files_for, parse_details
from reentry.sources import SourceError

TEXT = fixture_text("gcat.tsv")
ELECTRON = PublicFall(datetime(2026, 12, 24, 6, 59, tzinfo=timezone.utc), -8, 31)


def test_asks_only_for_the_files_that_hold_the_objects():
    assert files_for([5118, 69793]) == [FILES + "satcat.tsv"]
    assert files_for([270_000, 101679, 70_000, 69_999]) == [
        FILES + n for n in ("satcat.tsv", "satcat070k.tsv", "satcat100k.tsv", "satcat270k.tsv")]
    assert files_for([]) == []


def test_reads_weights_and_falls_of_wanted_objects_only():
    got = {d.norad: d for d in parse_details(TEXT, {5118, 58901, 101679, 66176})}
    assert got.keys() == {5118, 101679, 66176}
    assert (got[5118].mass_kg, got[5118].fall) == (1440, None)  # still up
    assert (got[101679].mass_kg, got[101679].fall) == (250, ELECTRON)
    assert (got[66176].mass_kg, got[66176].fall.lon, got[66176].fall.lat) == (2800, 95, 78)


def test_guessed_times_are_not_used():
    got = {d.norad: d for d in parse_details(TEXT, {28222, 28738})}
    assert got[28738].fall is None  # "2026 Dec 12?"
    assert got[28222].fall is None  # "2026 Sep 15 2230?"


def fall_with(old, new):
    [d] = parse_details(TEXT.replace(old, new), {101679})
    return d.fall


@pytest.mark.parametrize("dest, place", [
    ("31N 8W", (-8, 31)), ("8.5W 31.2S", (-8.5, -31.2)), ("8W 31N?", (None, None)), ("Utah", (None, None)),
    ("8W", (None, None)), ("8W 31W", (None, None)), ("8W 95N", (None, None)), ("-", (None, None))])
def test_places(dest, place):
    fall = fall_with("8W 31N", dest)
    assert (fall.at, (fall.lon, fall.lat)) == (ELECTRON.at, place)


def test_times():
    assert fall_with("2026 Dec 24 0659", "2026 Dec 24 0659:30").at.second == 30
    assert fall_with("2026 Dec 24 0659", "2026 Dec 24") is None
    assert fall_with("2026 Dec 24 0659", "2026 Dec 24 2561") is None


def test_missing_weight_is_unknown():
    [d] = parse_details(TEXT.replace("   1440", "      0"), {5118})
    assert d.mass_kg is None


def test_a_page_that_is_not_the_catalogue_is_refused():
    for text in ("", "<html>busy</html>"):
        with pytest.raises(SourceError):
            parse_details(text, {5118})
