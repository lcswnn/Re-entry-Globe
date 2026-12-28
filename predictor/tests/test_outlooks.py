from datetime import date, datetime, timedelta, timezone

from reentry.outlooks import Outlook, parse_daily, parse_weekly, weather_known_at

# Real text from NOAA's Weekly of 22 April 2024, and its daily forecast before the storm of May 2024, both shortened.
WEEKLY = """SWPC PRF 2538 22 April 20246
Twenty-seven Day Outlook
Radio Flux Planetary Largest Radio Flux Planetary Largest
Date 10.7cm A Index Kp Index Date 10.7cm A Index Kp Index
22 Apr 215  10 4 06 May 160   8 3\x20
23    215  15 4 07    165   8 3\x20
01 May 155  10 3 15    215   5 2\x20
05    160   8 3\x20
"""
DAILY = """:Product: 3-day Space Weather Predictions daypre.txt
:Issued: 2024 May 10 2200 UTC
:Prediction_dates:   2024 May 11   2024 May 12   2024 May 13
:Geomagnetic_A_indices:
A_Fredericksburg         64            20            15
A_Planetary             106            30            20
:10cm_flux:
                        225           220           220
#
"""
NOON = datetime(2024, 5, 12, 12, tzinfo=timezone.utc)
MEASURED = {date(2024, 4, 1) + timedelta(days=i): (150.0, 7.0) for i in range(60)}


def outlook(issued, **days):
    return Outlook(issued, {date(2024, 5, int(d[1:])): v for d, v in days.items()})


def test_reads_the_weekly_table():
    o = parse_weekly(WEEKLY)
    assert o.issued.date() == date(2024, 4, 22) and len(o.days) == 7
    assert (o.days[date(2024, 4, 23)], o.days[date(2024, 5, 7)], o.days[date(2024, 5, 5)]) == ((215, 15), (165, 8), (160, 8))


def test_other_pages_of_the_weekly_are_passed_over():
    assert parse_weekly("SWPC PRF 2538 22 April 2024 21\nPreliminary Report") is None


def test_reads_the_daily_forecast():
    assert parse_daily(DAILY) == Outlook(datetime(2024, 5, 10, 22, tzinfo=timezone.utc),
                                         {date(2024, 5, 11): (225, 106), date(2024, 5, 12): (220, 30), date(2024, 5, 13): (220, 20)})


def test_nothing_measured_or_issued_later_is_used():
    later = outlook(NOON + timedelta(minutes=1), d12=(150, 99), d13=(150, 99))
    w = weather_known_at(MEASURED | {date(2024, 5, 12): (150, 88), date(2024, 5, 13): (150, 88)}, [later], NOON)
    assert w.last == date(2024, 5, 11) and w.on(date(2024, 5, 13)).ap == 7


def test_the_newest_forecast_wins_and_the_3_day_one_has_the_last_word():
    weekly = Outlook(NOON - timedelta(days=1), {date(2024, 5, 12) + timedelta(days=i): (150, 20) for i in range(10)})
    old, new = outlook(NOON - timedelta(days=3), d12=(150, 30), d13=(150, 30)), outlook(NOON - timedelta(days=2), d13=(150, 40))
    w = weather_known_at(MEASURED, [new, weekly, old], NOON)
    assert [w.on(date(2024, 5, d)).ap for d in (11, 12, 13, 14, 30)] == [7, 30, 40, 20, 20]


def test_an_impossible_forecast_is_left_out():
    w = weather_known_at(MEASURED, [outlook(NOON - timedelta(hours=1), d12=(18, 25), d13=(150, 9))], NOON)
    assert (w.on(date(2024, 5, 13)).f107, w.on(date(2024, 5, 12)).ap, w.on(date(2024, 5, 13)).ap) == (150, 7, 9)
