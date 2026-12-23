# How the physics model did on past falls

> This is the first model. It has been replaced; see [backtest-physics-2.md](backtest-physics-2.md).

Run on 23 December 2026 with model `physics-1`: 4,000 runs per prediction, drag spread σ = 0.18.

## Result

On falls from 20 February 2025 onwards, which were not used to make any choice about the model:

| Orbit used | Predictions | True time inside the window | Median error, as a share of time left |
|---|---|---|---|
| About 10 days before | 42 | 98% | 8.0% |
| About 3 days before | 56 | 96% | 5.4% |
| About 1 day before | 74 | 99% | 5.7% |
| **All** | **172, for 74 rocket bodies** | **98%** | **6.6%** |

The window is meant to hold 95% of falls, so it is slightly wider than it needs to be. σ was left at 0.18.

## Method

- **Falls:** the 216 rocket bodies that fell between January 2024 and December 2026 and whose final Space-Track message gives the time to within 15 minutes.
- **Orbits:** for each, the orbits nearest 10, 3 and 1 days before the fall.
- **Solar activity:** only values from before each orbit's date.
- **Split:** falls before 20 February 2025 were used to make choices, and later ones to judge them.

## What changed because of this test

The first version simulated every orbit, and on the older falls it did badly for stretched ones. With eccentricity above 0.01, the true time was inside the window only 52% of the time, against 93% to 100% for rounder orbits. The model treats every orbit as a circle, so it now skips orbits stretched beyond 0.01.

The newer falls had been scored once before that change, at 84% inside. The cause was found, and the limit chosen, from the older falls only.

## Known weaknesses

- **Stretched orbits are not predicted.** Of 566 orbits tested, 212 were skipped: mostly too stretched or too high, and a few were not shrinking. Such an object appears on the site only once its orbit has rounded out, which may be shortly before it falls.
- **Only rocket bodies were tested.** Large satellites use the same model but have not been checked.
- **Only the time was scored,** not the place or the airspace percentages.
- **Falls without a precise final time were left out,** and they may differ from the rest.
- The live site also uses forecast solar activity in its 81-day average, a small difference from this test.

Orbits and fall times came from Space-Track.org. Only these summary figures are published.

Repeat it with `python -m reentry.backtest --since 2024-01-01`.
