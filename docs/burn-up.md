# Does it burn up, or do pieces land?

Added on 27 December 2026. For each rocket stage and large satellite, the site gives one of three guesses, always marked as our own:

| Guess | Before the fall | After it |
|---|---|---|
| Unlikely that anything lands | Will probably burn up | Probably burned up |
| Possible | Some pieces may land | Some pieces may have landed |
| Likely | Pieces will probably land | Pieces probably landed |

The rule is in `predictor/src/reentry/pieces.py`.

## Why it is not learned from past burn-ups

No record of confirmed burn-ups was found, and there may never be one: most falls are over sea, and finding nothing does not show that nothing landed. The record holds only pieces that were found. A model trained on it could learn what lands, but never what does not. That is also why the site gives words and no percentage: there is nothing to check a percentage against.

Speed does not help either. Everything that falls out of a low orbit comes in at nearly the same speed, a little under 8 km/s.

## The rule

1. **Have pieces of the same kind of stage been found?** Then pieces probably land. The finds are listed in `pieces.py`, most of them from the [UN's list](https://www.unoosa.org/oosa/en/treatyimplementation/arra-art-v/unlfd.html) of what countries have reported.
2. **Otherwise, how much does it weigh without fuel?** Weights come from [GCAT](https://planet4589.org/space/gcat/). Some are its own estimates, good to about 20%.

| Weight | Guess | Why there |
|---|---|---|
| Under 100 kg | Burns up | Lighter than any stage known to have left pieces. The lightest is the Delta 2's third stage, 132 kg, whose motor casings were found in Saudi Arabia, Argentina and Uruguay |
| 100 to 500 kg | Some pieces may land | In between |
| 500 kg or more | Pieces land | [A rule of thumb](https://conference.sdo.esoc.esa.int/proceedings/sdc4/paper/44/SDC4-paper44.pdf) says 10 to 40% of the mass survives. From 500 kg, even 10% is 50 kg, as much as the heavier single tanks on the UN's list |
| Not known | Some pieces may land | No ground for more |

The two limits are this project's own choice.

## Checked against what was found

- Of 11 falls of rocket stages whose pieces were found and matched to a stage in GCAT, weight alone calls none "burned up". The lowest limit was set from these same finds, so this is a check on consistency, not a real test.
- A slightly better one: the first 132 kg stage was found in 2001. A limit set then would not have been wrong about any of the later finds.
- Of 319 rocket stages that GCAT lists as having fallen from 2024 to 2026, weight alone gives 205 "land", 74 "may land" and 40 "burned up".

## Known weaknesses

- **"Probably burned up" cannot be proved right,** only proved wrong, by a find.
- **Material is not used,** though it matters: titanium and steel survive where aluminium melts. It is not published for most stages. A light stage with a titanium tank could leave it behind.
- **Finds favour common rockets, and land over sea.** A stage with no finds may just have fallen into the ocean.
- **The Zhuque-2E finds of October 2026 are not officially confirmed.** The site says "thought to be".

# When and where things fell

The times and places of past falls come from GCAT, by Jonathan McDowell, under CC BY 4.0. The predictor looks at it at most once a day, for objects whose weight or place is missing.

- GCAT never decides that something is down. That stays with Space-Track and the public catalogue.
- Only times and places it is sure of are used, not those it marks with a question mark. If its day is more than a day from the catalogue's, it is ignored.
- Of the 319 stages above, it gives a place for 188. For the rest, the site shows its own best guess, marked as one, if the margin was 12 hours or less.
- It gives places to about a degree (110 km), and does not say where each one came from. Many probably began as Space-Track's messages.
- If Space-Track's own reports are switched on with `db/show-falls.sql`, they come first.
