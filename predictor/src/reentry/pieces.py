"""Judge whether pieces of a falling object are likely to reach the ground, or whether it burns up.

There is no record of past burn-ups to learn from: nobody can confirm that nothing landed. What is on record are pieces
that were found. So this goes by two things: whether pieces of the same kind of stage have been found, and weight. Speed
does not help, since everything that falls out of a low orbit comes in at nearly the same one. See docs/burn-up.md.
"""

import re
from dataclasses import dataclass
from typing import Literal

Chance = Literal["unlikely", "possible", "likely"]

LIGHT_KG = 100  # below every stage that is known to have left pieces; the lightest weighed 132 kg
HEAVY_KG = 500  # as a rule of thumb at least 10% lands, which from here on is as much as the heavier tanks found

UN = "https://www.unoosa.org/oosa/en/treatyimplementation/arra-art-v/unlfd.html"
GIZMODO = "https://gizmodo.com/a-minnesota-farmer-found-an-11-foot-metal-object-in-his-cornfield-it-came-from-space-2000829314"


@dataclass(frozen=True)
class Find:
    """Pieces found on the ground. Not sure: thought to be from this rocket, but not confirmed."""
    where: str
    year: int
    source: str
    sure: bool = True


# By the catalogue's name for the stage: the newest find of each. The UN's list has what countries have reported to it.
FINDS: list[tuple[re.Pattern[str], Find]] = [(re.compile(pattern), find) for pattern, find in [
    (r"FALCON 9 R/B", Find("Indonesia", 2016, UN)),
    (r"CZ-3[ABC] R/B", Find("Paraguay", 2018, UN)),  # found from a 3B; all three carry the same stage
    (r"CZ-7 R/B", Find("Utah", 2016, UN)),
    (r"CZ-5B R/B", Find("Indonesia", 2022, GIZMODO)),
    (r"(ZHUQUE|ZQ)-2E R/B", Find("Indonesia", 2026, GIZMODO, sure=False)),
    (r"SL-(16|23) R/B", Find("Peru", 2018, UN)),  # two names for the Zenit rocket's second stage
    (r"ATLAS 5 CENTAUR R/B", Find("Australia", 2021, UN)),
    (r"DELTA 2 R/B ?\(1\)", Find("South Africa", 2000, UN)),
    (r"DELTA 2 R/B ?\(2\)", Find("Uruguay", 2011, UN)),
]]


@dataclass(frozen=True)
class Verdict:
    chance: Chance  # that pieces reach the ground
    find: Find | None = None


def by_weight(mass_kg: float | None) -> Chance:
    if mass_kg is None:
        return "possible"
    return "unlikely" if mass_kg < LIGHT_KG else "possible" if mass_kg < HEAVY_KG else "likely"


def judge(name: str, mass_kg: float | None) -> Verdict:
    find = next((find for pattern, find in FINDS if pattern.match(name)), None)
    return Verdict("likely", find) if find else Verdict(by_weight(mass_kg))
