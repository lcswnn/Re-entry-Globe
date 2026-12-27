# Holding the guess still, and the chance of being down already

Run on 26 December 2026 with model `physics-4`. The physics and the drag spread (σ = 0.17) are those of the [third model](backtest-physics-3.md). What changed is what it makes of silence.

## What was wrong

Every hour without a reported fall, the third model took the object to be still up, dropped the falls whose time had passed, and guessed later. But reports come late: on the older falls, half came more than 2.9 hours after the fall. So the guess kept sliding away from a fall that had already happened.

Now the window and the likeliest moment hold until a newer orbit arrives, but for small changes in solar activity. The site shows the share of simulated falls whose time has passed as the chance that the object is down already.

## Is the chance right?

Checked at every hour from 60 hours before each fall until it was reported, using only orbits published by then. Newer falls are those from 20 February 2025 onwards.

| The model said | Older falls: really down | Newer falls: really down |
|---|---|---|
| 2 to 10% | 2% | 3% |
| 10 to 25% | 10% | 11% |
| 25 to 50% | 30% | 38% |
| 50 to 75% | 66% | 82% |
| 75 to 90% | 85% | 89% |
| Over 90% | 87% | 98% |

87 older falls and 90 newer ones. Hours from the same fall are not independent, so these figures are less certain than the thousands of hours suggest.

**The site never says more than 90%.** On the older falls, some objects stayed up long after the model was sure they were down. The limit was chosen there, before the newer falls were looked at, and turned out to be cautious for them.

## Is holding still better than sliding?

Over the hours when the chance was between 2% and 97.5%:

| | Typical miss, sliding → held | True time inside the window, sliding → held |
|---|---|---|
| Older falls | 1.2 → 0.8 h | 57% → 94% |
| Newer falls | 1.7 → 0.9 h | 51% → 93% |

## The usual accuracy test

Repeated on the newer falls without taking the object to be still up, as the site now works: 491 predictions for 91 rocket bodies, 97% inside the window, median error 9.8% of the time left. That is the same as before to the nearest whole percent. σ = 0.17 is still the smallest spread that holds 95% of the older falls.

## Known weaknesses

- **The newer falls are not fully fresh.** They have judged earlier models too. They were scored on this once, and nothing was changed afterwards.
- **Silence itself is not used.** A long gap without new orbits may be a weak extra clue that an object is down. Whether it would improve this chance has not been tested.
- **Only rocket bodies were tested,** not large satellites.

Orbits, fall times and re-entry messages came from Space-Track.org. Only these summary figures are published.
