# How the third physics model did on past falls

Run on 23 December 2026 with model `physics-3`: 4,000 runs per prediction, drag spread σ = 0.17.

## Result

On falls from 20 February 2025 onwards, which were not used to make any choice about this model:

| Predicted | Predictions | True time inside the window | Median error, as a share of time left | Median error, second model | Median error in hours, second model → third |
|---|---|---|---|---|---|
| 10 days before | 61 | 93% | 6.8% | 8.1% | 19.4 → 16.3 |
| 3 days before | 76 | 100% | 5.9% | 6.0% | 4.3 → 4.2 |
| 1 day before | 86 | 97% | 8.6% | 9.4% | 2.3 → 2.1 |
| 12 hours before | 89 | 98% | 6.2% | 9.7% | 1.2 → 0.75 |
| 6 hours before | 89 | 97% | 10.4% | 12.9% | 0.8 → 0.6 |
| 3 hours before | 90 | 96% | 23.2% | 23.9% | 0.7 → 0.7 |
| **All** | **491, for 91 rocket bodies** | **97%** | **9.8%** | **11.2%** | |

The 12-hour and 3-hour marks are new. On the four marks used before, the median error fell from 9.1% to 8.0%.

**The 3-hour mark did not improve.** On the older falls it did, from 0.92 to about 0.5 hours, and that did not carry over. Here the new model runs 13% late at 3 hours.

**Windows are a little wider.** At 1 day the typical half-width went from 9.6 to 10.5 hours, because σ rose. In return the true time was inside 97% of windows, not 93%.

## What was wrong

- **Earth is not round.** The model measured height from a sphere, but sea level is 21 km nearer Earth's centre at the poles. Steeply tilted orbits were therefore put in air that was too thick, and fell too early. Low down the air thickens quickly, so the error grew in the last hours.
- **An orbit's true size** differs by up to 3.4 km from what its laps per day suggest, because of the bulge at the equator. The correction is the standard one, and matches SGP4 to within 0.1 km on average.
- **The published decay rate lags.** Used alone it put falls about 14% late, at nearly every tilt and lead time. It is now multiplied by 1.14. The two halves of the older falls gave 1.15 and 1.11 when measured separately.

The first and last errors pulled in opposite directions. They nearly cancelled a day or more ahead, which hid them.

Weaker drag in thick air and Earth's slight pear shape were also tried and left out, because neither clearly helped.

## Against the US Space Force

On the **older** falls, using only what had been published by each moment. These compare the **second** model with Space-Track's re-entry messages, before any change:

| Predicted | Predictions | Second model | Space-Track |
|---|---|---|---|
| 3 days before | 63 | 4.9 h | 5.6 h |
| 1 day before | 78 | 1.9 h | 2.7 h |
| 12 hours before | 83 | 1.1 h | 1.2 h |
| 6 hours before | 86 | 0.9 h | 0.5 h |
| 3 hours before | 87 | 0.9 h | 0.3 h |

The true times also come from Space-Track's final messages, which may favour it slightly.

## Method

As for the [second model](backtest-physics-2.md), with the two extra marks. Every choice was made on the older falls. σ is the smallest that held 95% of them, by the same rule as before.

**The newer falls are not fully fresh.** They have now judged three models. This one was scored on them once and not changed afterwards.

## Known weaknesses

- **193 newer predictions were not possible:** 114 because the orbit was too stretched, 75 because there was no orbit under 3 days old, 4 because it was not shrinking.
- **Only rocket bodies were tested,** not large satellites.
- **The airspace percentages have not been checked** against where objects fell.
- **The height shown on the site** is still measured from a sphere, so it can read up to about 21 km low near the poles.

Orbits, fall times and re-entry messages came from Space-Track.org. Only these summary figures are published.

Repeat it with `python -m reentry.backtest --since 2024-01-01 --judge`.
