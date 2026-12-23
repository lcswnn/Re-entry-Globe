"""Decide which falling objects the site tracks."""

from typing import Literal

from .sources import CatalogEntry, Orbit

LARGE_RCS = 5.0  # square metres of radar size; above this, pieces are likely to survive

Kind = Literal["stage", "satellite", "burns_up", "ignored"]


def classify(orbit: Orbit, entry: CatalogEntry | None) -> Kind:
    if orbit.name.startswith("STARLINK"):
        return "burns_up"
    if entry is None:  # too new for the catalogue
        return "stage" if orbit.name.endswith("R/B") else "ignored"
    if entry.kind == "R/B":
        return "stage"
    if entry.kind == "PAY" and entry.rcs is not None and entry.rcs >= LARGE_RCS:
        return "satellite"
    return "ignored"
