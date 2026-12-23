# How the second physics model did on past falls

Run on 23 December 2026 with model `physics-2`: 4,000 runs per prediction, drag spread σ = 0.15.

## Result

On falls from 20 February 2025 onwards, which were not used to make any choice about this model:

| Predicted | Predictions | True time inside the window | Median error, as a share of time left |
|---|---|---|---|
| 10 days before | 61 | 92% | 8.1% |
| 3 days before | 76 | 99% | 6.0% |
| 1 day before | 86 | 93% | 9.4% |
| 6 hours before | 89 | 91% | 12.9% |
| **All** | **312, for 90 rocket bodies** | **94%** | **9.1%** |

The window is meant to hold 95%, so it is slightly too narrow, most of all in the last hours.

### Against the first model

These figures cannot be compared with those in [backtest-physics-1.md](backtest-physics-1.md), because this test is stricter. On the same 248 predictions under the same rules:

| | First model | Second model |
|---|---|---|
| Median error | 11.0% | 8.9% |
| True time inside the window | 96% | 96% |
| Average half-width of the window, as a share of time left | 61% | 49% |

The second model also made 312 of 395 possible predictions, against 248. It was better 10 days, 3 days and 6 hours before, and slightly worse 1 day before (8.4% against 7.1%).

## What changed in the model

- **Drag from two estimates.** The published rate of decay, averaged with how far the orbit really shrank over the last two days. Fitting drag to past orbits is standard practice among agencies.
- **The real shape of the orbit.** Drag now rounds out a stretched orbit as it shrinks it, so orbits are accepted up to an eccentricity of 0.03, not 0.01.
- **Earth's bulge** now turns the orbit within its plane as well as swinging the plane. A day ahead, positions were a median of 20 km from those in 28 later published orbits.
- **A narrower spread** between runs: σ = 0.15, not 0.18.

An extra correction for weaker drag in thick air was tried and left out, because it barely helped.

## What changed in the test

- Each prediction is made at a set moment, from orbits **published** by then. Before, orbits were picked by their own date.
- Time left counts from that moment, not from the orbit's date.
- Predictions 6 hours before the fall are included.
- A real fall that the model called "not due" counts as a miss. There were none.

## Method

- **Falls:** the 216 rocket bodies that fell between January 2024 and December 2026 and whose final Space-Track message gives the time to within 15 minutes.
- **Solar activity:** only values from before each orbit's date.
- **Split:** every choice (how to combine the drag estimates, two days of history, the 0.03 limit and σ) was made on falls before 20 February 2025. The smallest σ that held 95% of those was 0.14; 0.15 was kept to be cautious.
- **The newer falls are not fully fresh.** They were also used to judge the first model, twice. This model was scored on them once and not changed afterwards.

## Known weaknesses

- **83 of the 395 newer predictions were not possible:** 80 because the orbit was too stretched, 3 because it was not shrinking. In another 61 cases there was no orbit under 3 days old.
- **Only rocket bodies were tested.** Large satellites use the same model but have not been checked.
- **The airspace percentages have not been checked** against where objects fell.
- **Falls without a precise final time were left out,** and they may differ from the rest.
- The live site also uses forecast solar activity in its 81-day average, a small difference from this test.
- A newly tracked object has no history on the live site at first, so its drag comes from the published rate alone.

Orbits and fall times came from Space-Track.org. Only these summary figures are published.

Repeat it with `python -m reentry.backtest --since 2024-01-01 --judge`.
