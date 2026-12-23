# Step 1: Live Globe Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Put the approved terminal online with real falling objects, physics-only predictions saved for later scoring, and the 2022 demo.

**Architecture:** A Python job runs every 3 hours: it reads public orbit data, simulates each object's fall, and saves predictions to Postgres. A Next.js site reads Postgres and draws them with the globe ported from `prototype/`. The database schema is the only contract between the two halves.

**Tech Stack:** Python 3.13 (numpy, pymsis, shapely, psycopg, pytest); Postgres; Node 24, Next.js 16, React 19, TypeScript, Three.js 0.188, topojson-client, Vitest, Playwright; GitHub Actions; Supabase and Vercel free plans.

**Spec:** `docs/re-entry-globe-design.md`. The look to match is `prototype/index.html`.

## What the owner needs to do

| When | What |
|---|---|
| Before Task 6 | Create a free Space-Track account; put `SPACETRACK_USER` and `SPACETRACK_PASSWORD` in a local `.env` |
| Before Task 11 | Create free Supabase and Vercel accounts |
| Done | Airspace source below accepted on 23 December 2026 |

## Decisions made while planning

- **Orbit feed:** CelesTrak's expected-decays list, `gp.php?SPECIAL=DECAYING&FORMAT=csv`. No account needed. On 22 December 2026 it held 145 objects, 110 of them Starlinks.
- **Few real objects at once.** A trial of the method below found one named rocket body due within 14 days: SL-3 R/B (5118), nominally 132 hours out, 95% range 92 to 186 hours. The site must look good with one object, or none.
- **"Too early to say where".** While the margin is over ± 12 hours, the site shows the object, its current lap and its window, but no pulse, landing spot or airspace percentages. Predictions are still saved.
- **Airspaces:** main flight information regions from the VAT-Spy Data Project (CC BY-SA 4.0), built by flight-simulation volunteers. It is not an official source. The site must credit it and say so. Where regions overlap, a point belongs to the smallest one.
- **No OPEN or CLOSE on live objects in step 1.** The card shows the highest airspace chance in lit pixels, in its level colour. The verdict arrives with flights in step 2, as the spec requires.
- **Not in step 1:** flights, the full call, city odds, "Is it near me?", machine learning, scorecard and results pages.

## Global Constraints

- Levels: below 1% white, 1% up to 5% amber "Watch level", 5% or more red-orange. The level is always written in words too.
- Colours: `--blue #1337a5`, `--deep #0d2884`, `--line #f1f5ff`, `--soft #b3c4fa`, `--amber #ffbe3d`, `--hot #ff8357`.
- Type: Josefin Sans Bold capitals for big words only; Routed Gothic for the rest, with the digit 1 from Overpass. Ship the licence files.
- If it would not appear on a screen, it is not drawn: no bezels, 3D switches, knobs or bulbs.
- Every prediction shown carries "Educational estimate. Not aviation advice."
- Never call a predicted time a "landing time" or "ETA"; use "estimated re-entry" and always show the margin.
- Missing stats read "Unknown". Never invent a mass or size.
- A saved prediction is never updated or deleted.
- Browsers never call data providers. Keys stay on the server and out of git.
- CelesTrak: each file at most once per 2 hours, CSV, compressed, and stop on any response other than 200.
- Do not show Space-Track predictions publicly. They may be used privately for testing.
- Reduced motion, visible keyboard focus and phone widths from 360 px must work.

## Review Focus

1. **Data feed down or blocked:** keep showing the last good predictions with their age; never an empty page. (Tasks 5, 8)
2. **Estimated time has passed with no confirmation:** say "Expected to have fallen. Waiting for confirmation."; never show a negative countdown. (Task 7)
3. **Nothing due to fall:** the list says so and points to Play Demo. (Task 9)
4. **Bad orbit data, such as an object that appears to be rising:** skip it with a recorded reason; never loop forever or publish nonsense. (Tasks 2, 5)
5. **Browser cannot draw 3D:** the list, cards and text still work, with a plain message in place of the globe. (Task 8)

## File Structure

```
db/schema.sql                       tables, and rules that block edits to predictions
predictor/pyproject.toml
predictor/src/reentry/sources.py    download and parse CelesTrak files
predictor/src/reentry/classify.py   decide what is tracked
predictor/src/reentry/atmosphere.py air density by height
predictor/src/reentry/decay.py      simulate falls
predictor/src/reentry/airspace.py   which region a point is in; chance per region
predictor/src/reentry/store.py      write to Postgres
predictor/src/reentry/run.py        the scheduled job
predictor/src/reentry/backtest.py   compare with past falls; private
predictor/tests/                    one test file per module, plus fixtures/
scripts/build-airspaces.mjs         VAT-Spy files to data/airspaces.geojson
web/lib/{types,db,view}.ts          data shapes, queries, wording rules
web/app/{layout,page}.tsx, web/app/api/objects/route.ts
web/globe/{Globe,orbit}.ts          ported from prototype/src/globe.js
web/ui/                             Terminal, Boot, LeftBar, RightBar, ObjectCard, Demo, pixels, sound
web/demo/steps.ts                   the six demo steps
web/e2e/                            Playwright tests
.github/workflows/{test,predict}.yml
```

---

### Task 1: Orbit data and what gets tracked

**Files:** Create `predictor/pyproject.toml`, `sources.py`, `classify.py`; tests `test_sources.py`, `test_classify.py`; fixtures `decaying.csv`, `satcat.csv` (about 10 real rows each, including SL-3 R/B 5118).

**Interfaces — produces:**
- `Orbit(norad: int, name: str, epoch: datetime, mean_motion: float, ecc: float, inc: float, raan: float, argp: float, mean_anom: float, ndot: float)`; angles in degrees, `ndot` as published (half the true rate).
- `CatalogEntry(norad: int, kind: str, owner: str, launched: date | None, decayed: date | None, rcs: float | None)`
- `parse_orbits(text: str) -> list[Orbit]`, `parse_catalog(text: str) -> dict[int, CatalogEntry]`
- `parse_space_weather(text: str, day: date) -> SpaceWeather(f107: float, f107a: float, ap: float)`
- `fetch(url: str) -> str`; raises `SourceError` on any status but 200, without retrying.
- `classify(orbit, entry) -> Literal["stage", "satellite", "burns_up", "ignored"]`

- [ ] **Step 1: Write failing tests**

```python
def test_parses_real_row():
    o = next(o for o in parse_orbits(DECAYING) if o.norad == 5118)
    assert (o.name, o.mean_motion, o.inc, o.ndot) == ("SL-3 R/B", 16.21888435, 81.2161, 0.00905089)
    assert o.epoch.tzinfo is timezone.utc

@pytest.mark.parametrize("name,kind,rcs,want", [
    ("SL-3 R/B", "R/B", 6.3, "stage"), ("COSMOS 1743", "PAY", 8.0, "satellite"),
    ("STARLINK-1234", "PAY", 12.0, "burns_up"), ("KNACKSAT", "PAY", 0.1, "ignored"),
    ("FENGYUN 1C DEB", "DEB", 0.02, "ignored"), ("NEW SAT", "PAY", None, "ignored")])
def test_classify(name, kind, rcs, want):
    assert classify(orbit(name=name), entry(kind=kind, rcs=rcs)) == want

def test_fetch_stops_on_error(server_returning_503):
    with pytest.raises(SourceError): fetch(server_returning_503.url)
    assert server_returning_503.hits == 1

def test_missing_ap_uses_quiet_default():
    assert parse_space_weather(SW_ROW_WITHOUT_AP, date(2026, 12, 22)).ap == 10
```

- [ ] **Step 2:** Run `cd predictor && pytest`. Expected: FAIL, modules not found.
- [ ] **Step 3: Implement.** Rule: `R/B` is a stage; names starting `STARLINK` burn up; `PAY` with radar size of at least 5 m² is a satellite; all else is ignored. Name the threshold `LARGE_RCS = 5.0`. Use a generic user agent with no personal details.
- [ ] **Step 4:** Run `pytest`. Expected: PASS.
- [ ] **Step 5:** Commit: `feat: read orbit data and choose tracked objects`.

### Task 2: Simulate the fall

**Files:** Create `atmosphere.py`, `decay.py`; tests `test_atmosphere.py`, `test_decay.py`.

**Interfaces:**
- Consumes: `Orbit`, `SpaceWeather`.
- Produces: `density_table(inc: float, when: datetime, sw: SpaceWeather) -> DensityTable` with `.at(alt_km: ndarray) -> ndarray` in kg/m³.
- `simulate(orbit, table, runs=4000, seed=1) -> Falls | Skipped`
- `Falls(hours, lon, lat: ndarray, nominal: Spot, low_h: float, high_h: float, margin_h: float)`; `Spot(hours, lon, lat)`; `Skipped(reason: str)`. Hours count from the orbit's epoch.
- `possible_path(orbit, table, falls) -> list[PathPoint]`: one point per minute from `low_h` to `high_h`; `PathPoint(hours, lon, lat, weight)`, weights summing to 1. In this model each fall time has exactly one place, so find it by solving for the drag factor that gives that time.
- `nominal_track(orbit, table) -> list[TrackPoint]`: the most likely fall, one point every 2 minutes; `TrackPoint(hours, lon, lat, alt_km)`.

- [ ] **Step 1: Write failing tests**

```python
def test_real_rocket_body():           # matches the planning trial
    f = simulate(SL3, density_table(SL3.inc, SL3.epoch, SpaceWeather(82.1, 104.6, 5)))
    assert 112 < f.nominal.hours < 152
    assert 80 < f.low_h < f.nominal.hours < f.high_h < 205
    assert abs(f.lat).max() <= SL3.inc + 0.5 and abs(f.lon).max() <= 180

def test_density_falls_with_height():
    assert (np.diff(TABLE.at(np.array([100., 150, 200, 300]))) < 0).all()

def test_more_solar_activity_means_sooner():
    assert fall(f107=200, fixed_drag=True) < fall(f107=70, fixed_drag=True)

@pytest.mark.parametrize("ndot", [0.0, -0.001, float("nan")])
def test_rising_or_broken_orbit_is_skipped(ndot):
    assert isinstance(simulate(replace(SL3, ndot=ndot), TABLE), Skipped)

def test_same_seed_same_answer(): ...   # two runs give identical arrays

def test_track_ends_where_the_pulse_goes():     # so the time dial lands on it
    end, spot = nominal_track(SL3, TABLE)[-1], simulate(SL3, TABLE).nominal
    assert abs(end.lat - spot.lat) < 0.5 and abs(end.alt_km - 80) < 1
```

- [ ] **Step 2:** Run `pytest`. Expected: FAIL.
- [ ] **Step 3: Implement** this method, vectorised over runs:

```
n = mean_motion·2π/86400;  a0 = (μ/n²)^(1/3)          # 6592.57 km for SL-3
da/dt observed = -(2/3)·a0·(2·ndot)/mean_motion/86400
B = -(da/dt) / (ρ(a0)·√(μ·a0))                        # drag factor, SI units
each run: B·exp(N(0, σ)), σ = 0.18;  run 0 keeps B and is the nominal
step: da/dt = -ρ(a)·B·√(μa);  du/dt = √(μ/a³);  dΩ/dt = -1.5·J2·√(μ/a³)·(Re/a)²·cos i
step so height changes by at most 1 km, and by at most 30 s below 150 km
stop at 80 km height; give up as Skipped after 40 simulated days
position: lat = asin(sin i·sin u); lon = atan2(cos i·sin u, cos u) + Ω − sidereal angle
```

Average density over 24 points around the orbit with pymsis 2.1, every 4 km from 80 to 400 km, interpolated in log density. `low_h` and `high_h` are the 2.5 and 97.5 percentiles; `margin_h` is half their gap. σ is a starting value that Task 6 checks.

- [ ] **Step 4:** Run `pytest`. Expected: PASS, with `simulate` under 5 seconds.
- [ ] **Step 5:** Commit: `feat: simulate re-entry times and places`.

### Task 3: Airspace chances

**Files:** Create `scripts/build-airspaces.mjs`, `data/airspaces.geojson`, `data/README.md`, `airspace.py`; test `test_airspace.py`.

**Interfaces:**
- Consumes: `Falls`.
- Produces: `Airspaces.load(path) -> Airspaces`; `.find(lon, lat) -> str | None`; `.chances(falls) -> list[Chance]` sorted high to low; `Chance(id: str, name: str, p: float)`.

- [ ] **Step 1:** Write the build script: keep features whose id has no `-`, merge duplicate ids, take names from the `[FIRs]` section of `VATSpy.dat`, round to 3 decimals, and store `id`, `name`, `area_km2`. Record the source commit, licence and changes in `data/README.md`. Expected: 421 regions.
- [ ] **Step 2: Write failing tests**

```python
@pytest.mark.parametrize("lon,lat,want", [(-3.7, 40.4, "LECM"), (2.2, 41.4, "LECB"), (5.4, 43.3, "LFMM"),
    (-105, 39.7, "KZDV"), (179.5, -18, "NFFJ"), (-179.5, -18, "NFFJ"), (-121, -13, "NTTT")])
def test_find(lon, lat, want): assert AIR.find(lon, lat) == want

def test_chances_count_runs_once():
    c = AIR.chances(falls_at([(-3.7, 40.4)] * 30 + [(2.2, 41.4)] * 10))
    assert [(x.id, x.p) for x in c] == [("LECM", .75), ("LECB", .25)]
    assert c[0].name == "Madrid"

def test_overlaps_never_exceed_one(): assert sum(x.p for x in AIR.chances(RANDOM_FALLS)) <= 1
```

- [ ] **Step 3:** Run `pytest`. Expected: FAIL. Implement with shapely's `STRtree`; the smallest containing region wins. Run again. Expected: PASS.
- [ ] **Step 4:** Commit: `feat: chance of re-entry over each airspace`.

### Task 4: Database

**Files:** Create `db/schema.sql`, `store.py`; test `test_store.py` (against local Postgres, `TEST_DATABASE_URL`).

**Interfaces — produces:**

| Table | Columns |
|---|---|
| `objects` | `norad` pk, `name`, `kind`, `owner`, `launched`, `rcs`, `orbit` jsonb (latest), `decayed_on` |
| `runs` | `id` pk, `started_at`, `finished_at`, `status` (`ok`, `partial`, `failed`), `note` |
| `predictions` | `id` pk, `run_id`, `norad`, `made_at`, `orbit` jsonb, `weather` jsonb, `model` text, `seed`, `nominal_at`, `low_at`, `high_at`, `margin_h`, `lon`, `lat`, `chances` jsonb |
| `current_paths` | `norad` pk, `prediction_id`, `path` jsonb, `track` jsonb; replaced each run |

- `Store(url)` with `start_run() -> int`, `save_object(orbit, entry, kind)`, `save_prediction(run_id, orbit, weather, falls, chances) -> int`, `save_path(norad, orbit, prediction_id, path, track)`, `mark_decayed(norad, day)`, `finish_run(run_id, status, note)`.
- `path` holds `[iso_time, lon, lat, weight]` rows and `track` holds `[iso_time, lon, lat, alt_km]` rows, in time order. Both are empty while the margin is over 12 hours.
- Starlinks and the ISS get a row in `objects` with their orbit, and no prediction.
- Two database roles: `predictor` may write; `web` may only read.

- [ ] **Step 1: Write failing tests:** a saved prediction reads back unchanged; `UPDATE` and `DELETE` on `predictions` both raise; saving a path twice leaves one row; the `web` role cannot insert.
- [ ] **Step 2:** Run `pytest tests/test_store.py`. Expected: FAIL.
- [ ] **Step 3:** Implement. Block edits with a trigger that raises `predictions are permanent`. `model` is `physics-1`.
- [ ] **Step 4:** Run again. Expected: PASS. Commit: `feat: store predictions permanently`.

### Task 5: The scheduled job

**Files:** Create `run.py`, `.github/workflows/test.yml`; test `test_run.py`.

**Interfaces — consumes** Tasks 1 to 4. **Produces** `python -m reentry.run`, reading `DATABASE_URL`; `run_once(store, fetch, now) -> RunResult(status, saved, skipped: dict[int, str])`.

- [ ] **Step 1: Write failing tests**

```python
def test_simulates_tracked_objects_only():  # Starlink and ISS (NORAD 25544) saved with an orbit, no prediction
def test_feed_down_keeps_old_data():        # fetch raises: status "failed", existing rows untouched, exit code 1
def test_one_bad_object_does_not_stop_the_rest():   # status "partial", reason recorded
def test_catalogue_decay_date_marks_object_fallen():
def test_only_objects_due_within_30_days_are_saved():
```

- [ ] **Step 2:** Run. Expected: FAIL. Implement; each file is fetched once per run, and the ISS orbit comes from `gp.php?CATNR=25544&FORMAT=csv`. Run again. Expected: PASS.
- [ ] **Step 3:** Run once against real data and a local database: `python -m reentry.run`. Expected: status `ok`, at least one object saved. Record the output in the commit message.
- [ ] **Step 4:** Commit: `feat: scheduled prediction job`.

### Task 6: Check it against past falls

This is the gate for going live: the spec requires predictions to be checked first.

**Files:** Create `backtest.py`, `docs/backtest-physics-1.md`; test `test_backtest.py`.

**Interfaces — produces** `python -m reentry.backtest --since 2024-01-01`; `score(cases) -> Score(n, inside_window: float, median_error_pct: float)`, where error is the time error divided by the time remaining.

- [ ] **Step 1:** Write a failing test for `score` using three hand-made cases with known answers. Implement. Expected: PASS.
- [ ] **Step 2:** From Space-Track, get at least 40 rocket bodies that fell since 2024, each with its final re-entry time and orbits from about 10, 3 and 1 days before. Cache the files outside git and keep within 30 requests a minute and 300 an hour. Use past space weather for each date.
- [ ] **Step 3:** Run it. If the true time falls inside the window less than 90% of the time, raise σ in `decay.py` until it does, using the older half of cases. Then report results on the newer half only.
- [ ] **Step 4:** Write the report: number of cases, share inside the window, median error, chosen σ and known weaknesses. Publish summary figures only, not Space-Track's data. Commit: `test: check physics model against past re-entries`.

**Stop and show the owner the results before Task 11.**

### Task 7: Site foundation and wording rules

**Files:** Create `web/` with create-next-app (TypeScript, no Tailwind), `.nvmrc` (24), `lib/types.ts`, `lib/db.ts`, `lib/view.ts`, `app/api/objects/route.ts`; tests `lib/view.test.ts`, `lib/db.test.ts`.

**Interfaces — produces:**

```ts
type Kind = "stage" | "satellite" | "burns_up" | "iss";
type Level = 0 | 1 | 2;
interface Chance { id: string; name: string; p: number }
interface OrbitData { epoch: string; meanMotion: number; ndot: number; inc: number; raan: number; argp: number; meanAnom: number }
interface Item { norad: number; name: string; kind: Kind; owner: string | null; launched: string | null; rcs: number | null;
  orbit: OrbitData; fall: Fall | null }                       // null: ISS and Starlinks
interface Fall { nominalAt: string; lowAt: string; highAt: string; marginH: number; lon: number; lat: number; chances: Chance[];
  path: [string, number, number, number][]; track: [string, number, number, number][]; madeAt: string }
interface Feed { items: Item[]; updatedAt: string | null; stale: boolean }
getFeed(now: Date): Promise<Feed>
levelOf(p: number): Level
stage(item: Item, now: Date): "no_prediction" | "too_early" | "located" | "overdue"
timing(item: Item, now: Date): string
```

- [ ] **Step 1: Write failing tests**

```ts
expect([0.0099, 0.01, 0.0499, 0.05].map(levelOf)).toEqual([0, 1, 1, 2]);
expect(stage(item({ marginH: 12.1 }), now)).toBe("too_early");
expect(stage(item({ marginH: 12 }), now)).toBe("located");
expect(timing(item({ inHours: 132, marginH: 47 }), now)).toBe("In 5.5 days, ± 2 days");
expect(timing(item({ inHours: 1.6, marginH: 0.3 }), now)).toBe("In 1.6 hours, ± 18 min");
expect(timing(item({ highInHours: -1 }), now)).toBe("Expected to have fallen. Waiting for confirmation.");
expect(timing(iss, now)).toBe("Not falling");
expect(timing(starlink, now)).toBe("Designed to burn up");
expect((await getFeed(sevenHoursAfterLastRun)).stale).toBe(true);
```

- [ ] **Step 2:** Run `npx vitest run`. Expected: FAIL. Implement. Feed rules: newest prediction per object; drop fallen objects; drop overdue ones 48 hours after `highAt`; stale after 6 hours. The route caches for 5 minutes. Run again. Expected: PASS.
- [ ] **Step 3:** Commit: `feat: site data layer`.

### Task 8: Port the globe

**Files:** Create `web/globe/orbit.ts`, `web/globe/Globe.ts`, `web/ui/Terminal.tsx`, `web/app/page.tsx`, `app/layout.tsx`, `app/globals.css`, `web/public/fonts/`; tests `globe/orbit.test.ts`, `e2e/globe.spec.ts`.

**Interfaces:**
- Consumes: `Feed`, `Item`, `stage`, `levelOf`.
- Produces: `positionAt(orbit: OrbitData, at: Date): [lon: number, lat: number]`; class `Globe` with the prototype's methods (`select`, `go`, `place`, `addPulse`, `dotted`, `project`, `frameSize`, `frame`, `resize`), typed and taking `Item`.

- [ ] **Step 1:** Write failing tests: at its epoch, SL-3's latitude equals `asin(sin i · sin u)`; latitude never exceeds the inclination; one lap later the longitude has moved west by 21 to 24 degrees.
- [ ] **Step 2:** Port `globe.js`. Keep the camera angles, 0.04 object size, square frame, plumb line, dot sizes and colours. Changes: positions come from `track` when there is one, otherwise from `positionAt`, so the time dial ends on the pulse; the ribbon comes from `path`; lit airspaces from `data/airspaces.geojson` using the main regions; `too_early` items show their current lap only; remove plane markers.
- [ ] **Step 3:** Write end-to-end tests with a fixed feed: selecting an object shows its frame; with 3D disabled, "This browser can't draw the globe. The list still works." appears and the list is usable; a stale feed shows "Last updated 7 hours ago".
- [ ] **Step 4:** Run `npx vitest run && npx playwright test`. Expected: PASS. Compare screenshots with the prototype at 1440 × 900 and 390 × 844.
- [ ] **Step 5:** Commit: `feat: live globe`.

### Task 9: The terminal

**Files:** Create `Boot.tsx`, `LeftBar.tsx`, `RightBar.tsx`, `ObjectCard.tsx`, `pixels.tsx`, `sound.ts`, `OldScreen.tsx` in `web/ui/`; test `e2e/terminal.spec.ts`.

**Interfaces — consumes** Tasks 7 and 8. **Produces** `<PixelText text level />` for digits, `%`, `.`, `<` and the letters in OPEN and CLOSE; `sound` with the prototype's functions.

- [ ] **Step 1: Write failing end-to-end tests**
  - Loading shows 12 sections, then POWER ON; "Enter without sound" leaves sound off.
  - `/#5118` opens that object directly, with sound off.
  - The card shows the highest airspace chance, level in words, estimated re-entry, margin and the educational label, with "Unknown" for missing size and mass.
  - A `too_early` card says "Too early to say where" and shows no percentage or coordinates.
  - "Show objects designed to burn up" reveals Starlinks; the ISS card says "Not falling".
  - With no objects: "Nothing we track is predicted to fall in the next 30 days. Play the demo to see how it works."
  - Dragging the time dial with nothing selected shows "Pick an object first" and leaves the marker at the start.
  - How it works states the method, sources, licences and backtest figures.
  - Everything works by keyboard; no sideways scrolling at 360 px.
- [ ] **Step 2:** Port the prototype's markup, styles, sound and hint. Leave out "Is it near me?". Replace its sample text with live data. "Show the calculation" lists the number of runs and each airspace's share.
- [ ] **Step 3:** Run all tests. Expected: PASS. Commit: `feat: terminal interface`.

### Task 10: Play Demo

**Files:** Create `web/demo/steps.ts`, `web/ui/Demo.tsx`, `web/demo/hindcast.json`; tests `demo/steps.test.ts`, `e2e/demo.spec.ts`.

**Interfaces — produces** `STEPS: Step[]`; `Step { title; text; sources: { label; url }[]; minute; view; kind: "story" | "choice" | "reveal" }`.

- [ ] **Step 1:** Write failing tests: six steps; every story and reveal step has a source; the fifth is the choice; choosing OPEN or CLOSE leads to a reveal showing the visitor's choice, "CLOSE" for Spain and France, and 10:01 UTC; Back, Exit and Escape work.
- [ ] **Step 2:** Move the prototype's six steps over unchanged in wording.
- [ ] **Step 3:** Run the Task 2 model on the rocket stage's last orbit published before 08:00 UTC on 4 November 2022. Find it on Space-Track by name (CZ-5B R/B, launched 31 October 2022). Save the model's airspace chances for Spain and France in `hindcast.json`, with orbit time, model version and run date. **Do not change the model after seeing the result.**
- [ ] **Step 4:** In the reveal, show that chance under "The model", with "Its full OPEN or CLOSE call arrives when flight data is added." Replace the approximate path with the real orbit.
- [ ] **Step 5:** Run all tests. Expected: PASS. Commit: `feat: 2022 demo`.

### Task 11: Go live

**Files:** Create `.github/workflows/predict.yml`; modify `README.md`.

- [ ] **Step 1:** Add the workflow: schedule `17 */3 * * *`, manual trigger, Python 3.13, secret `DATABASE_URL` for the `predictor` role, no overlapping runs, fail visibly on a non-zero exit.
- [ ] **Step 2:** Write the README: what the site is, how to run both halves, sources and licences, and two upkeep notes. GitHub disables schedules in public repos after 60 days without activity, and may delay scheduled runs.
- [ ] **Step 3:** With the owner's approval, create the Supabase database, apply `db/schema.sql`, add the secrets, and run the job by hand. Expected: a run with status `ok`.
- [ ] **Step 4:** With the owner's approval, deploy to Vercel with the read-only `web` database address. Expected: the live site shows the same objects as the database.
- [ ] **Step 5:** Test the live site on a real phone and computer. After 24 hours, check that at least 6 of 8 scheduled runs succeeded.
- [ ] **Step 6:** Commit: `chore: schedule predictions and document upkeep`.

## Done when

- The live site shows real objects, or a clear message when there are none.
- The physics check is published on How it works.
- Play Demo works start to finish on a phone.
- Predictions have been saved every few hours for a full day.
