# Solar activity day by day

Run on 27 December 2026 with model `physics-5`: 4,000 runs per prediction, drag spread σ = 0.17, as before.

## What changed

Activity on the Sun swells the upper atmosphere. A strong storm makes the air at 200 km about 30% thicker, for a day or two. The [fourth model](backtest-physics-4.md) took one day's activity and held it for the whole fall.

- **On the way down**, the air now changes each day with the activity measured or forecast for it, up to 45 days ahead. Beyond that, the last day is repeated.
- **When measuring drag**, the air is that of the days in which the object was seen sinking. Before, an object that sank fast in a storm was taken to have more drag than it really has.

With activity that never changes, the new model gives the same falls as the old one, to at least nine digits. Weather below 80 km, such as wind and rain, still plays no part: a fall is counted at 80 km.

## Result

On falls from 20 February 2025 onwards, which were not used to make any choice about this change. Both models made the same 491 predictions for 91 rocket bodies:

| Predicted | Predictions | True time inside the window, fourth → fifth | Median error, as a share of time left | Median error in hours |
|---|---|---|---|---|
| 10 days before | 61 | 93% → 95% | 6.8% → 6.6% | 16.3 → 15.9 |
| 3 days before | 76 | 100% → 99% | 5.9% → 7.0% | 4.2 → 5.0 |
| 1 day before | 86 | 97% → 97% | 8.6% → 8.2% | 2.1 → 2.0 |
| 12 hours before | 89 | 98% → 98% | 6.2% → 7.3% | 0.75 → 0.87 |
| 6 hours before | 89 | 97% → 94% | 10.9% → 10.5% | 0.65 → 0.63 |
| 3 hours before | 90 | 94% → 94% | 23.5% → 20.0% | 0.70 → 0.60 |
| **All** | **491** | **97% → 96%** | **9.8% → 8.7%** | **1.5 → 1.4** |

**The gain is real but small.** Counting every miss, and any over 100% as 100%, the average error fell by 0.85 points of the time left. Drawing the objects again at random 2,000 times put that between 0.2 and 1.5.

**It is not better everywhere.** The median error rose at 3 days and at 12 hours. At 3 days the average error still fell, because the worst misses shrank. At 12 hours the two models cannot be told apart.

On the older falls the median error fell from 8.9% to 8.4%, most of all 10 days before (8.6% to 5.9%). With the activity that really followed in place of the forecast it was 8.5%, so better forecasts would hardly help further.

## Against the 20% rule

A common rule of thumb gives a re-entry guess a margin of 20% of the time left. In a [study of 316 predictions](https://conference.sdo.esoc.esa.int/proceedings/sdc7/paper/191/SDC7-paper191.pdf) from space agencies' test campaigns, nearly 90% were that close. The same 491 predictions as above, counted again on 28 December 2026 with nothing changed:

| Predicted | Within 20% of the time left |
|---|---|
| 10 days before | 85% |
| 3 days before | 95% |
| 1 day before | 85% |
| 12 hours before | 79% |
| 6 hours before | 73% |
| 3 hours before | 50% |
| **All** | **77%** |

The objects and moments differ from the study's, so this is only a rough comparison.

## Method

As for the [third model](backtest-physics-3.md), with one addition: past forecasts. Each prediction uses activity measured up to the day before, then what NOAA had issued by that moment, from its archive: the 27-day table in each Monday's Weekly, and the daily 3-day forecast where there is one.

Reading the published decay rate against the air of up to a day before the orbit was also tried on the older falls. It made no clear difference and was left out. σ = 0.17 is still the smallest spread that holds 95% of the older falls.

## Known weaknesses

- **The newer falls are not fully fresh.** They have judged earlier models too. They were scored on this once, and nothing was changed afterwards.
- **The chance of being down already was not checked again.** Its 90% limit comes from the fourth model.
- **The live site's forecast differs a little from the test's.** It comes from CelesTrak's file, which looks 45 days ahead, not 27.
- **Measured values may have been revised since,** so the test may know the recent past slightly better than the live site does.
- **Only rocket bodies were tested,** not large satellites.

Orbits, fall times and re-entry messages came from Space-Track.org. Only these summary figures are published.

Repeat it with `pip install -e '.[backtest]'` and `python -m reentry.backtest --since 2024-01-01 --judge`.
