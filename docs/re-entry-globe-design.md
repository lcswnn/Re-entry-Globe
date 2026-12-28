# Re-entry Globe: design

Re-entry Globe is a public website, styled as a 1950s/60s retro-futuristic terminal, with a 3D globe at its centre. It shows which rocket stages and large satellites are about to fall, when and where they might come down, which airspaces and flights are in the way, and whether the model would close the sky. Visitors can also step through a demo of the November 2022 Long March 5B fall and make the call themselves. The site runs on a Next.js web app, a Postgres database and a scheduled Python job, and launches in three steps. A clickable draft with sample data is in `prototype/index.html`.

**Status:** interview finished 22 December 2026, and the clickable draft was built the same day. The real site has not been started. Items marked **Proposed** were not decided by the owner and need approval.

## Terms

| Term | Meaning | Avoid |
|---|---|---|
| Re-entry window | The span of time in which an object is expected to fall, such as 14:00 UTC ± 4 hours | landing time, ETA |
| Ground track | The line on Earth directly beneath an object's orbit; during the window it could come down anywhere along it | drop zone, landing spot |
| Tracked object | A rocket stage or large satellite judged likely to have pieces survive, using a visible size-and-type rule | debris, junk |
| Airspace chance | The model's percent chance that an object re-enters over a given airspace; not the chance of a plane being hit | danger %, hit chance |
| Watch level | The amber state of an airspace from 1% up to 5%; the call is still OPEN | warning, partial closure |
| The call | The model's OPEN or CLOSE verdict for one airspace and one object, with its calculation | official decision, advisory |
| Our prediction | The window this site calculates from open orbit data, always with its error margin | official prediction |
| Official prediction | A prediction issued through Space-Track, shown only for comparison and only with permission | our prediction, the real time |
| Planes in the air now | Live aircraft positions under an object's path | affected flights |
| Affected flights | Flights a closure would be expected to affect, from typical traffic for that airspace, weekday and hour | planes in the air now |
| City odds | The chance of an object coming down on a city, as "about 1 in N" with an everyday comparison | city alert, city at risk |
| Terminal | The whole interface, styled as a 1950s/60s screen. The visitor's device is the machine | 3D computer, monitor frame |
| Loading bar | An oval bar of about 12 sections under "Loading...", filled by real loading progress | spinner, fake progress |
| Power button | The flat POWER ON button after loading; it opens the terminal and turns sound on | power switch, splash screen |
| Screen button | Any control: flat, outlined, fills white when pressed, plays a soft digital key sound | switch, knob, toggle hardware |
| Lit pixels | Status indicators made of glowing square dots, about 2 to 3 pixels wide, scaled to the display | lamp, light, bulb |
| Time dial | A flat time scale with a draggable marker that moves the globe through the window, under a chart of when the fall is likely | knob, 3D dial |
| Left bar | The panel with filters, the object list and related buttons | sidebar, menu |
| Right bar | The panel for longer reading: the calculation and How it works. On phones, the settings too | settings page |
| Object card | The card at the right with a selected object's description and stats | popup, tooltip |
| Radar pulse | The pulsing radar-style circle at the most likely landing spot, labelled with its error margin | impact point, target |
| Play Demo | The click-through story of the 2022 fall, on the same globe | replay mode, tour, film |
| Teletype message | A short demo message summarising a real bulletin, closure or report, with time and source | transcript, radio chatter, quote |
| Scorecard | The public record of how often the model's percentages and windows proved right | leaderboard |

## Why

In the owner's words: "Old rocket stages and satellites fall back to Earth every week, and nobody can say exactly where until shortly before it happens. Countries have to choose between closing airspace, which delays flights, and staying open with a small risk."

The owner has not found a public tracker that connects falling objects to flights and the closure decision. That claim has not been independently checked.

The audience is curious people, space and aviation fans, students and journalists. The site is also a resume piece and a Twitter/LinkedIn demo, so it should look finished at every launch step.

## The experience

### Arriving

1. A black screen, like a tube that is off, with the old screen's lines and grain, shows "Loading..." above the oval loading bar. About 12 sections fill silently as real parts of the site load.
2. Still on black, a flat POWER ON button appears, with a small "enter without sound" option beneath it.
3. The screen turns on: a line of light opens into the blue terminal, on the globe with live tracked objects around it.

Links straight to an object or to the demo skip the POWER ON step and open with sound off, because browsers generally block audio until the visitor interacts.

### The terminal

- **Look:** blue background, white or near-white outlines, realistic white outline Earth. No goo ball. The owner approved the draft's blue and white look, sound effects and loading bar.
- **Old screen effect:** scan lines, moving grain, slightly dim corners and a soft glow on text. Lines and grain are drawn to whole device pixels so they look the same on phones and computers. A setting turns the effect off, and reduced motion stops the grain moving.
- **Lettering:** never "future tech". Josefin Sans Bold in capitals, in the style of retro-futurist posters, is for big words only: the site name, LOADING..., POWER ON, demo step titles and the demo's OPEN and CLOSE buttons. Everything else uses Routed Gothic, based on engraved control-panel lettering, with the digit 1 from Overpass. All three use the SIL Open Font License. The owner approved this pairing.
- **On-screen only:** if something would not appear on a screen, it is not drawn. That rules out 3D computers, monitor frames, bezels, physical switches, knobs and bulbs.
- **Sound:** every control uses one soft, low digital tone that steps between pitches: two falling steps for a button (chosen by the owner from five; the pitch changes every press, always within one scale), a soft tick for the dial that rises as it moves along and never ticks more than about 14 times a second, a patter for the demo's typing, and a climb that locks on when the camera moves. (Real panel-button clicks were tried on 23 December 2026 and replaced.) A mistake buzzes, and calling CLOSE rings an alarm bell. POWER ON keeps its breaker, relays and chime. The chime is four calm notes that end on the highest, about two seconds long (chosen by the owner from nine on 28 December 2026). Turning the sound off cuts short whatever is still ringing. With sound on, an iPhone plays it even with its ringer switched off, as it does a video; this pauses any music playing. No plain beeps: the owner found them too much like another product. A SOUND: ON / OFF button is always visible.
- **Outlines:** softened by about 40 km, so coasts and borders read as clean lines while every country stays recognisable.
- **Land and sea:** land is filled in dark navy (`#081a5c`) and the sea stays blue (`#0f2d92`), like a two-colour print. The fill follows the same softened coast as the outlines.
- **Height lines:** faint contours of land heights and sea depths, like a topographic map. Real NOAA data, simplified; decoration only. Fainter than borders, so they are not mistaken for them.
- **Turning the Earth:** it follows the finger or mouse. Let go while moving and it spins on at that speed, then slows to a stop within about 3 seconds; a harder flick spins it further. Touching it stops it. No spin with reduced motion.
- **POWER ON:** a bright line crosses the screen and opens into the globe, then the header, panels and labels come in one at a time, ending with a short "logged in" chime. About 2 seconds. Skipped with reduced motion.
- **Layout on a computer** (reworked on 23 December 2026, when the owner asked for a cleaner, more useful and more retro-futuristic page):
  - **Centre:** the globe.
  - Objects are four-pointed stars in their level's colour. Pointing at one in the list draws its next lap.
  - **Left bar:** filters and the object list, grouped into those with a place, "Too early to say where" and "Also in orbit". Each row shows its window in lit pixels on one shared scale from now to 30 days, stretched so that the next hours have room. Starlinks are hidden behind a switch, and have no names on the globe.
  - **Top right:** How wrong were we?, How it works, and Play Demo as the only filled action.
  - **Bottom right:** the settings as small switches, with a lit pixel for on.
  - **Object card:** at the right. The calculation and How it works take its place, and Close brings it back.
  - **Time dial:** under the globe, only while an object is selected. Lit pixels above it show how likely a fall is at each moment, in the colour of the airspace most of those falls are over. The marker stops at the likeliest moment, and the chart runs on until the window closes.
  - Panels have the bulging sides of an old picture tube, in browsers that can draw them.
  - "Is it near me?" has no place yet.
- **Phones** (reworked on 23 December 2026 after the owner tried it on one):
  - The globe keeps the top of the screen. One sheet at a time lies over the bottom, and the globe centres itself in the space above it.
  - PLAY DEMO is always at the top right, in the same lettering as "How it works" beside it. EXIT DEMO takes its place during the demo.
  - A selected object's sheet takes at most about a third of the screen. It shows the name, the chance and the time dial; the rest is a scroll away. The time dial is only here.
  - OBJECTS and SETTINGS at the bottom open half-height menus, which take the sheet's place. Touching the globe closes them.
  - The demo never needs scrolling, down to a 375 by 553 screen, and never covers the rocket.

### Selecting an object

- An object card appears beside it: what it is, estimated re-entry time, location, size, velocity and whatever else is available. Missing stats read "unknown"; estimates are marked as estimates.
- A dotted line shows its path.
- The radar pulse marks the most likely spot with a label such as "most likely, ± 4 hours".
- The whole possible path is a thin line, brighter where a fall is more likely, and shortens towards the pulse as the window shrinks. (Was a wide glow; changed on 23 December 2026 because it read as "it can land anywhere". Agencies draw thin tracks too.)
- The card shows OPEN or CLOSE in lit pixels, with a "show the calculation" button that opens the working in the right bar. This was stated as an assumption and not contradicted.
- The lap around the likeliest moment is drawn bold, in the level's colour where it runs over an airspace at watch or high level, and labelled "Likeliest of 6 laps" with the live count. The other laps stay thin and faint, as on the maps that the Aerospace Corporation and EU SST publish. (Until 23 December 2026 whole airspaces were filled, and then a strip along every lap; both looked as if the object could land anywhere.)
- The path, pulse and glow appear only for the selected object, apart from the lap drawn while pointing at one in the list.
- The camera locks onto the object and looks at it from almost side-on. The horizon must be visible, and the view must stay far enough out to show country outlines (about 2,000 km top to bottom, on 23 December 2026). A "See landing zone" button moves the camera to the radar pulse.
- A square frames the selected object. The object is drawn at its true height above the ground, and about 80 pixels wide on a laptop. It is still far larger than true size, or it could not be seen.
- The drawing depends on what is falling (added on 27 December 2026): nine kinds of rocket stage, four kinds of spacecraft and the ISS, in `web/globe/parts.ts`. The catalogue gives no stage number, so the kind is worked out from the rocket's name. An unknown rocket gets an ordinary upper stage. Each rocket's stage has its own proportions, nozzles and tank joint, from published sizes where there are any; the estimated ones are marked in that file. Longer stages are drawn longer, but squeezed, so that a 1 m motor and a 33 m core stage can both be seen.

### Airspace levels

| Airspace chance | Colour | Shown |
|---|---|---|
| Below 1% | White | OPEN |
| 1% up to 5%, or more in a huge airspace that is not at the high level | Amber | OPEN, watch level |
| 5% or more, and at least 5 times what the airspace's size alone would give | Red-orange | The model checks the risk to planes, then says OPEN or CLOSE |

The size rule only matters for airspaces covering more than 1% of the Earth, nearly all of them open ocean. San Francisco Oceanic covers 9%, so almost any falling object has a chance near 8% there. The percentages shown do not change.

The list and the card lead with the airspace at the highest level, then the likeliest.

The level is always written in words too, so nobody has to rely on colour.

### Play Demo

The visitor clicks through each step at their own pace while the camera moves and teletype messages explain what was known. The steps below are **Proposed**; times come from the sources under Verified facts.

1. The rocket stage is in orbit with no controlled way down.
2. 3 November 2022: Europe's aviation safety agency (EASA) issues its bulletin.
3. The possible path crosses southern Europe.
4. Spain and France restrict airspace, and the delays build.
5. **The visitor makes the call: OPEN or CLOSE,** with the model's chance for that pass in front of them (1 in 125) and the level at which the UK considers closing (1 in 20).
6. The reveal: the visitor's call, what Spain and France did, the model's best guess at the time (10:22 UTC), and when it really fell: over the Pacific, at 10:01 UTC.
7. Why they closed for so small a chance.

Until 27 December 2026 the reveal showed the model's percentage beside the two calls, which made it look like a verdict. The owner approved moving it before the choice. The percentages use 200,000 simulated falls, because 4,000 are too few for chances this small.

The verdict must be the model's genuine output, using only information available at the time. It must not be tuned to suit the story. Where sources disagree, the step shows both figures.

### After a fall

Each past event has two separate verdicts:

- **What happened:** where it fell and whether that was in the airspace. Locations are often estimates and are labelled as such.
- **Was it a fair call?** Judged only on what was known at the time.

**Past falls** (added on 27 December 2026) is the first part of this. The object list ends with the newest falls of objects the site had predicted, up to five, each beside our estimate:

- Only Space-Track or the public catalogue can say that something fell. If neither has 48 hours after our window closed, the entry reads "No fall confirmed".
- The catalogue gives only a day, so that fall is set beside our last estimate from before the day began. It cannot have been made after the fall.
- With `db/show-falls.sql` applied, the exact time and place appear too, beside our last estimate before that time, with both places marked on the globe.
- GCAT, a public catalogue under CC BY 4.0, gives the time and place of many falls, usually days later. Where nobody has reported a place, the site gives its own best guess, marked as one.
- Each fall says whether pieces probably landed or it probably burned up, as our guess and with the reason; see [the rule](burn-up.md). So does each object still up.
- A Past button beside the filters shows this list alone.
- The list has no replays of older falls. It starts short and fills up as objects come down.

**The scorecard** (timing added on 28 December 2026) is the screen "How wrong were we?", from the top right on a computer, from Settings on a phone, or at `/#scorecard`. The owner chose the live record on top and the test on past falls below it.

- **What is scored:** every fall the site had predicted, on what it said 3 days, 1 day, 12, 6 and 3 hours before. Fixed moments keep one slow object, predicted every hour for weeks, from drowning out the rest.
- **What it shows:** how early or late we were, that miss as a share of the time left, and whether our window held. Then the number of falls, how many guesses came within 20% of the time left, and the worst miss. Under 20 falls, it says that is too few to judge by.
- **Whose time:** as for past falls: GCAT's, or Space-Track's once `db/show-falls.sql` is applied. A fall without a published time is named as waiting.
- **The 20% rule** is a window, not a typical error: a [study of 316 predictions](https://conference.sdo.esoc.esa.int/proceedings/sdc7/paper/191/SDC7-paper191.pdf) from space agencies' test campaigns found nearly 90% within 20% of the time left. So it is compared with the share of our guesses that close (77% in the test), never with our median error.
- **Still to come:** scoring the airspace percentages. Tests on past events are labelled as tests.

## Locked decisions

### Percentages come from physics, with machine learning correcting the timing

| Option | User experience | Correctness | Risk | Cost |
|---|---|---|---|---|
| A. Physics only | good | good | good | good |
| **B. Physics with ML timing correction** | **good** | **good** | **mixed** | **good** |
| C. ML end to end | poor | poor | poor | good |

The path is known physics; the uncertain part is when the object drops. ML adjusts only the window and its margin, and ships only if it beats plain physics on past events it has not seen. Its weak point is risk, because past data may be too thin.

- **A lost** because it gives up the chance to improve timing, although it is the fallback.
- **C lost** because it would relearn known physics from sparse data and could not show its working.

### Track anything likely to survive the fall

| Option | User experience | Correctness | Risk | Cost |
|---|---|---|---|---|
| A. Rocket stages only | mixed | mixed | good | good |
| **B. Rocket stages and large satellites** | **good** | **good** | **mixed** | **good** |
| C. Everything, including every Starlink | poor | good | mixed | mixed |

Starlinks sit behind a filter and the ISS gets its own card. The weak point is risk: public data often lacks exact mass, so some objects will be judged from type and rough size.

- **A lost** because it misses heavy dead satellites.
- **C lost** because Starlinks would crowd out everything else.

### Airspace chance sets the level; flights inform the verdict

| Option | User experience | Correctness | Risk | Cost |
|---|---|---|---|---|
| A. Airspace chance only | good | mixed | good | good |
| **B. Chance sets level, flights inform verdict** | **good** | **good** | **mixed** | **good** |
| C. One combined risk score | mixed | poor | poor | good |

This keeps the UK levels and answers whether closing is worth it. The weak point is risk: the cut-off is a judgement people may dispute, so it is shown openly.

- **A lost** because it treats empty ocean and busy sky alike.
- **C lost** because a blended score hides its reasoning.

### The site makes its own predictions from open orbit data

| Option | User experience | Correctness | Risk | Cost |
|---|---|---|---|---|
| A. Show Space-Track predictions | good | good | poor | good |
| **B. Our own, official ones if permitted** | **good** | **mixed** | **good** | **good** |
| C. No live predictions at launch | poor | good | good | good |

The launch does not wait on anyone's permission, and the predictions are the site's own work. The weak point is correctness: windows will usually be wider than official ones.

- **A lost** because public display might not be allowed.
- **C lost** because it drops the main experience.

### The demo uses the real record only

| Option | User experience | Correctness | Risk | Cost |
|---|---|---|---|---|
| **A. Real record as teletype** | **good** | **good** | **good** | **good** |
| B. Real record plus dramatised chatter | good | mixed | poor | good |
| C. Plain narration | mixed | good | good | good |

Option A is best or tied on every axis. No transcript of exchanges between Spain and France was found, so none may be written or implied.

- **B lost** because invented lines could be clipped and passed off as real.
- **C lost** because it wastes the terminal style.

### Two verdicts and a public scorecard

| Option | User experience | Correctness | Risk | Cost |
|---|---|---|---|---|
| A. Outcome only | good | poor | mixed | good |
| B. Two verdicts | good | good | good | good |
| **C. Two verdicts plus scorecard** | **good** | **good** | **mixed** | **good** |

At a 5% chance the object misses 19 times out of 20, so judging by outcome alone would make sensible closures look foolish. The weak point is risk: the scorecard may be unflattering, and says little until enough objects have fallen.

- **A lost** because of that hindsight trap.
- **B lost** because it does not show how good the model is.

### Web app, database and scheduled Python job

| Option | User experience | Correctness | Risk | Cost |
|---|---|---|---|---|
| **A. Next.js, Postgres, scheduled Python** | **good** | **good** | **mixed** | **mixed** |
| B. Static site with data files | good | mixed | good | good |
| C. Always-on Python server | good | good | mixed | poor |

The scorecard needs every prediction kept with its time and never changed, which suits a database. It also shows the skills the owner wants on their resume. The weak points are risk and cost: three parts must keep running.

- **B lost** because plain files are a weak home for a permanent record.
- **C lost** because it pays for a server around the clock.

### The radar pulse locks on

| Option | User experience | Correctness | Risk | Cost |
|---|---|---|---|---|
| A. One pulse at the most likely spot | good | poor | poor | good |
| **B. Pulse plus narrowing glow** | **good** | **good** | **mixed** | **good** |
| C. Several pulses | mixed | good | good | good |

At roughly 7 to 8 km per second, a 10-minute error moves the spot by more than 4,000 km. The glow makes that visible. The weak point is risk: a screenshot of the pulse could be misread, so it always carries its margin.

- **A lost** because it promises precision the site does not have.
- **C lost** because it has no clear focus.

## Routine choices

- **First view:** the globe in the middle with live objects around it, plus a Play Demo button.
- **Style:** 1950s/60s mission control as an on-screen terminal, as described above.
- **Demo format:** click-through steps, with the visitor's call at the end, then the reveal.
- **Sound:** loading is silent; POWER ON starts it.
- **Layout:** left bar, globe, object card.
- **Flights:** live planes are shown; typical traffic is counted. The two are labelled separately.
- **Cities:** plain odds with an everyday comparison, never in alarm colours, on the card and in the city search.
- **Object details:** a card beside the object, with a dotted path and radar pulse.
- **Extra features:** time dial, "Is it near me?" and How it works. A share card was offered and not chosen.
- **Level colours:** white, amber and red-orange, in lit pixels.
- **Launch:** three steps, below.

## How the model works

This section is **Proposed** engineering detail for the decisions above.

### From orbit data to percentages

1. Fetch the latest orbit data and select tracked objects expected to fall soon.
2. Estimate drag from each object's recent orbital decay, then simulate its descent with an atmosphere model driven by solar activity, measured and then forecast day by day; see [the fifth model](backtest-physics-5.md). A standard SGP4 propagation alone is not a re-entry predictor.
3. Repeat thousands of times with varied drag and atmospheric density. Each run gives one possible time and place.
4. Airspace chance is the share of runs that come down over that airspace. City odds use the same runs with surviving-debris estimates.
5. Save the inputs, model version, window and percentages with a timestamp. Never edit a saved prediction.
6. While no newer orbit arrives, hold the window and the likeliest moment still, and show how likely the object is to be down already, up to 90%. (Until 26 December 2026 the guess slid later every hour; see [the fourth model](backtest-physics-4.md).)

### Machine learning

- Predict the error in the physics-only time, and how wide the margin should be.
- Split past events by date, so the model is always tested on later events than it learned from.
- Compare it with plain physics on two things: timing error, and how often the true time falls inside the stated window.
- If it does not beat physics, ship physics and say so on How it works.

### The CLOSE cut-off

The owner's instruction is to follow US and UK procedures. This replaces the earlier idea of weighing risk against delayed flights: neither country's procedures, as found, give a number for that, so the 1,000-flight cut-off was removed.

Below 5% the call is always OPEN. From 5%, estimate the chance of any plane being struck if the airspace stays open:

`strike chance ≈ airspace chance × planes present × dangerous fragments × exposed area per plane and fragment ÷ airspace area`

**CLOSE only if both are true.**

1. The airspace chance is at least 5%, the level at which the UK considers closure.
2. The strike chance is at least 1 in 1,000,000, the limit US rules use for aircraft hazard areas.

Planes present still feed the strike chance, and affected flights are shown beside the call as the cost of closing.

An illustration with made-up inputs: 5% × 150 planes × 100 fragments × 0.0007 km² ÷ 500,000 km² is about 1 in 1,000,000. Such a case sits right on the limit, so **the fragment estimate largely decides the answer**.

- **Neither country has a published automatic rule for closing.** At 5% the UK *considers* closure. The US figure covers licensed launches and re-entries, and no US closure threshold for uncontrolled falls was found. Combining the two is this project's own choice, and How it works must say so.
- **Airspace size matters.** A larger airspace collects a higher percentage, so in the draft, whole-country airspaces make the model say CLOSE for the entire United States. The real site needs proper airspace boundaries, and should close only the strip around the path. EASA's 2022 bulletin advised 70 to 120 km each side.
- Show how the call changes when the inputs are higher or lower. If it flips easily, say "close call" beside the verdict.
- Every call carries the label: "Educational estimate. Not aviation advice."

## System design

This section is **Proposed**, within the chosen stack.

| Part | Job |
|---|---|
| Next.js web app with Three.js | Globe, terminal, demo, pages, and small API routes that read the database |
| Postgres | Objects, orbit data, predictions, airspace chances, calls, outcomes, traffic averages |
| Scheduled Python job | Fetches orbit data, runs the simulation and ML, writes predictions |
| Flight fetcher | Gets live planes centrally and shares one cached copy with all visitors |

- Visitors' browsers never call data providers directly, and keys stay on the server.
- If a feed fails, show the last good data with its age. Play Demo uses stored data and works regardless.
- Do not schedule the Python job with Vercel's free plan: it allows scheduled jobs only once a day. A scheduled GitHub Actions workflow is a candidate; check its current limits first.
- Vercel's free plan is for non-commercial, personal use.

### Data sources

| Need | Source | Status |
|---|---|---|
| Current orbits | CelesTrak, including its list of expected decays | Updates every 2 hours; download once per update, use CSV, stop on errors. Its usage page states no redistribution terms |
| Newest orbits | Space-Track | Added on 23 December 2026. One request an hour, for the objects CelesTrak lists. If it fails, CelesTrak's orbits are used |
| Past orbits and decay dates | Space-Track | Free account needed. Read on 23 December 2026: its documentation gives "express blanket approval" to redistribute orbits, the catalogue, and decay and re-entry data with a citation. Its user agreement still says not to pass on data or analysis "without prior express approval", so the owner may ask for confirmation |
| Weights, and where things fell | GCAT, by Jonathan McDowell | Added on 27 December 2026. CC BY 4.0. Asked at most once a day |
| Official predictions and fall reports | Space-Track | Probably covered by the same blanket approval ("Satellite Decay and Reentry Data"); not shown until confirmed. Since 24 December 2026 the predictor reads them once an hour to know when to stop predicting, and keeps the final ones where the site cannot read them. The site says only that an object is reported to have fallen |
| Past predictions for ML | Aerospace Corporation | A download for older data is mentioned in search results. The site refused automated access, so fields and terms are unchecked |
| Live planes | OpenSky | Research and non-commercial use; 4,000 credits a day documented for registered users |
| Typical traffic | OpenSky-derived 2019 to 2022 dataset | A CC-BY version exists, but covers the pandemic and gives only first and last positions. Probably not enough alone |
| Airspace boundaries | VAT-Spy Data Project | CC BY-SA 4.0, made by flight-simulation volunteers, not official. Approved by the owner on 23 December 2026 |

## Launch steps

| Step | Contents | Ready when |
|---|---|---|
| 1 | Terminal, globe, Play Demo, live objects, physics-only predictions, colour levels | The demo's facts are sourced, and predictions have been checked against past falls |
| 2 | Live planes, affected flights, the full OPEN or CLOSE call | Real airspace boundaries are in place and the calculation is visible |
| 3 | ML timing, results pages, scorecard | ML has been tested against physics on unseen events |

- Save predictions from step 1, so the scorecard has real history by step 3.
- Until step 2, live objects show levels but no OPEN or CLOSE verdict.
- The demo's verdict needs traffic figures for 4 November 2022. If they cannot be sourced by step 1, show the airspace chance and add the verdict in step 2. (Settled 27 December 2026: the chance is far below 5%, so the demo shows it beside that level and gives no verdict.)
- **Proposed:** time dial and How it works in step 1; city odds and "Is it near me?" in step 2.

## Verified facts

- The UK's Civil Aviation Authority is notified above 1%, and closure is considered above 5%. The 2022 closures delayed 645 aircraft by an average of 29 minutes. Both are from [Wright, Boley and Byers, 2025](https://pmc.ncbi.nlm.nih.gov/articles/PMC11757734/).
- A [2023 UK government notice](https://www.contractsfinder.service.gov.uk/Notice/Attachment/7530b57c-418e-41e0-8b4c-9be6a2121e19) describes the same levels. No current policy text was found.
- A [paper submitted to ICAO](https://www.icao.int/sites/default/files/Meetings/a42/Documents/WP/wp_615_en.pdf) says a warning 10 hours ahead would cover a quarter of the world's navigable airspace.
- [EASA's bulletin](https://ad.easa.europa.eu/blob/EASA_SIB_2022_09_withdrawn.pdf/SIB_2022-09_1) was issued on 3 November 2022 and has since been withdrawn. It gave a window (08:03 to 18:37 UTC) and when the stage would be over each airspace, but no chance of a fall over any of them. No published figure was found from Spain or France either. Spread evenly over the window, its times come to about 1.1% for Spain and 0.1% for France; that sum is ours.
- Spain's full restriction is reported as [09:38 to 10:18](https://www.aerotime.aero/articles/32577-spain-france-airspace-closure) local time.
- The stage fell over the south-central Pacific at [10:01 UTC](https://spacenews.com/long-march-5b-stage-reenters-over-pacific-ocean-after-forcing-airspace-closures-in-europe/), which was 11:01 in Spain, about 43 minutes after that reported reopening.
- Sources conflict on France's timing and on flight counts: some report about 300 affected flights in Spain, against 645 delayed in total.
- US rules require aircraft hazard areas that keep the chance of dangerous debris impact at or below [1 in 1,000,000](https://www.ecfr.gov/current/title-14/chapter-III/subchapter-C/part-450/subpart-C).
- SpaceX says newer Starlinks are designed to burn up, but predicts [about 5% of the mass could survive](https://starlink.com/public-files/Starlink_Approach_to_Satellite_Demisability.pdf). The filter label should be "designed to burn up", not a promise.
- The ISS is due for a controlled re-entry over a remote ocean, targeted for [late 2030 or early 2031](https://keeptrack.space/deep-dive/iss-deorbit-plan), and the date could slip. It is not expected to fall at random.
- Provider rules: [CelesTrak](https://celestrak.org/usage-policy.php), [Space-Track](https://www.space-track.org/documentation), [OpenSky](https://openskynetwork.github.io/opensky-api/rest.html), [Vercel scheduled jobs](https://vercel.com/docs/cron-jobs/usage-and-pricing), [Vercel free plan](https://vercel.com/docs/plans/hobby).

## Risks

- **Most live calls will be OPEN.** Percentages stay low until shortly before a fall. The demo carries the drama; do not exaggerate live risk.
- **The model may be mistaken for official advice.** Keep the educational label on every call and never copy an agency's branding.
- **Data terms may block a feature.** Settle them before the public launch.
- **Traffic data is the biggest gap.** Affected flights and the full call both depend on it.
- **Fragment counts are rough guesses** for most objects, and they drive the strike chance.
- **The timing model may not beat physics.** The fallback is already agreed.
- **The style could hurt readability.** Test contrast, small screens, keyboard use and reduced motion.

## Deferred

No question was deferred.

## Open threads

- **Space-Track request:** sent by the owner on 23 December 2026. It asks for confirmation that the demo's path and the summary accuracy figures are covered by the blanket approval, and whether Space-Track's own re-entry predictions may be shown beside ours. Awaiting a reply; do not show those predictions until then. Once Space-Track agrees, applying `db/show-falls.sql` shows when and where each object fell, beside our last prediction before that.
- **Unchosen source:** typical traffic.
- **Few objects, wide margins:** a trial on 22 December 2026 found one named rocket body due within 14 days, with a 95% range about four days wide. The step 1 plan adds a "too early to say where" state for margins over ± 12 hours.
- **Visual design:** the blue is `#1337a5`. The owner has approved the lettering and asked for a subtle old screen effect.
