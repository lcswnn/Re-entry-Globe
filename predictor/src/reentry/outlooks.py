"""Past forecasts of the Sun's activity, as NOAA issued them, so that past falls can be predicted without hindsight.

Two kinds: a table for the next 27 days in each Monday's "Weekly", and a daily one for the next 3 days.
Only the accuracy check uses these. The live job reads the forecast in CelesTrak's file. Reading the
Weekly needs pypdf: pip install -e '.[backtest]'
"""

import io
import re
import time
import urllib.error
import urllib.request
from dataclasses import dataclass
from datetime import date, datetime, timedelta, timezone

from .sources import Weather, possible_flux, weather_from

ARCHIVE = "https://www.ngdc.noaa.gov/stp/space-weather/swpc-products/"
WEEKLY, DAILY = "weekly_reports/PRFs_of_SGD", "daily_reports/daypre"
SECONDS_BETWEEN_REQUESTS = 0.5
_ROW = re.compile(r"\b(\d\d)(?: [A-Z][a-z]{2})? +(\d{2,3}) +(\d{1,3}) +\d\b")


@dataclass(frozen=True)
class Outlook:
    issued: datetime
    days: dict[date, tuple[float, float]]  # radio flux and storm level


def parse_weekly(page: str) -> Outlook | None:
    """The page of a Weekly that holds the 27-day table, or None for any other page."""
    head = re.search(r"SWPC PRF \d+ +(\d+ [A-Z][a-z]+ \d{4})", page)
    if "Twenty-seven Day Outlook" not in page or not head:
        return None
    monday = datetime.strptime(head[1], "%d %B %Y").date()
    by_number = {day.day: day for day in (monday + timedelta(days=i) for i in range(27))}  # no month is that short
    days = {by_number[int(n)]: (float(flux), float(ap)) for n, flux, ap in _ROW.findall(page.split("Outlook", 1)[1])
            if int(n) in by_number}
    # The archive's own times are up to 06:20 UTC that Monday.
    return Outlook(datetime(monday.year, monday.month, monday.day, 7, tzinfo=timezone.utc), days)


def parse_daily(text: str) -> Outlook:
    issued = re.search(r":Issued: (\d{4} \w{3} \d\d? \d{4}) UTC", text)[1]
    dates = re.findall(r"\d{4} \w{3} \d\d?", re.search(r":Prediction_dates:(.*)", text)[1])
    ap = re.search(r"A_Planetary(.*)", text)[1].split()
    flux = re.search(r":10cm_flux:\s*\n(.*)", text)[1].split()
    return Outlook(datetime.strptime(issued, "%Y %b %d %H%M").replace(tzinfo=timezone.utc),
                   {datetime.strptime(d, "%Y %b %d").date(): (float(f), float(a)) for d, f, a in zip(dates, flux, ap, strict=True)})


def weather_known_at(measured: dict[date, tuple[float, float]], outlooks: list[Outlook], when: datetime) -> Weather:
    """What the live job would have had to go on: measurements up to the day before, then the latest forecasts."""
    known = {day: v for day, v in measured.items() if when.date() - timedelta(days=100) < day < when.date()}
    latest = [o for o in outlooks if o.days and when - timedelta(days=15) < o.issued <= when]
    for outlook in sorted(latest, key=lambda o: (len(o.days) < 7, o.issued)):  # the 3-day ones have the last word
        known |= {day: v for day, v in outlook.days.items() if day >= when.date() and possible_flux(v[0])}
    return weather_from(known)


def _get(path: str) -> bytes:
    time.sleep(SECONDS_BETWEEN_REQUESTS)
    with urllib.request.urlopen(ARCHIVE + path, timeout=60) as response:
        return response.read()


def download(month: date) -> list[Outlook]:
    """Every outlook issued in a month. Days missing from the archive are simply not there."""
    from pypdf import PdfReader  # only this needs it
    found = []
    for folder, kind in ((WEEKLY, "pdf"), (DAILY, "txt")):
        try:
            listing = _get(f"{folder}/{month:%Y/%m}/").decode()
        except urllib.error.HTTPError as e:
            if e.code == 404:
                continue
            raise
        for name in sorted(set(re.findall(rf'href="(\w+\.{kind})"', listing))):
            body = _get(f"{folder}/{month:%Y/%m}/{name}")
            if kind == "txt":
                found.append(parse_daily(body.decode()))
            else:
                found += [o for page in PdfReader(io.BytesIO(body)).pages if (o := parse_weekly(page.extract_text()))]
    return found
