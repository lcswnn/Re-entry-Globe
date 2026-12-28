# Re-entry Globe

A 1950s-style mission control terminal that shows which rocket stages and large dead satellites are about to fall to Earth, when, and which airspace is underneath. Step through the November 2022 Long March 5B fall and decide for yourself whether to close the sky.

**Educational estimates only. Not aviation advice.** This project has no link to any space or aviation agency.

## How it fits together

| Part | What it does |
|---|---|
| `predictor/` | Python job. About every hour it reads public orbits, simulates each fall 4,000 times and saves the results |
| `db/schema.sql` | The Postgres tables the two halves share. Saved predictions cannot be edited or deleted |
| `db/show-falls.sql` | A switch, off until applied: lets the site show when and where Space-Track says each object fell |
| `db/timer.sql` | The hourly timer in Supabase that starts the predictor on GitHub |
| `web/` | Next.js site with a Three.js globe. It only reads the database |
| `data/` | Airspace boundaries, and how they were made |
| `docs/` | The design and the plans |
| `prototype/` | The first clickable draft, with invented objects |

## Run it yourself

You need Python 3.13, Node 24 and Postgres.

```sh
createdb reentry && psql reentry -f db/schema.sql

# Predictions. A second run within an hour does nothing. Space-Track is optional: see .env.example.
cd predictor
python3.13 -m venv .venv && .venv/bin/pip install -e '.[test]'
DATABASE_URL=postgresql://localhost/reentry .venv/bin/python -m reentry.run

# The site, at http://localhost:3000
cd ../web
npm ci
DATABASE_URL=postgresql://localhost/reentry npm run dev
```

## Tests

The database tests **wipe** the database they are given, so they refuse any whose name does not end in `_test`. Without `TEST_DATABASE_URL` they are skipped.

```sh
createdb reentry_test && createdb web_test
cd predictor && TEST_DATABASE_URL=postgresql://localhost/reentry_test .venv/bin/pytest
cd ../web && TEST_DATABASE_URL=postgresql://localhost/web_test npm test
npm run build && npm run e2e
```

## Put it online

1. Apply `db/schema.sql` to a hosted Postgres database; this project uses Supabase. It creates two roles, `predictor` (writes) and `web` (reads only), and shuts out everyone else, including Supabase's public web API roles. Give each role a login: `alter role web login password '...'`.
2. Add the `predictor` address to GitHub as the Actions secret `DATABASE_URL`. On Supabase, use a shared pooler address, not the direct one, which needs IPv6. The user name is the role, a dot, then the project reference, such as `predictor.abcd1234`. Session mode (port 5432) suits the predictor and transaction mode (port 6543) suits the site.
3. For the newest orbits each hour, also add `SPACETRACK_USER` and `SPACETRACK_PASSWORD` as Actions secrets. Without them the job uses CelesTrak alone, and learns of a fall only when the catalogue does, often days later.
4. Start the job every hour from the database, since GitHub's own schedule often starts late or not at all:
   - On GitHub, make a [fine-grained token](https://github.com/settings/personal-access-tokens/new) for this repository only, with one permission: Actions, read and write.
   - Save it in Supabase Vault under the name `github_start_key`.
   - Apply `db/timer.sql`. In a fork, change the repository's address in it first.
5. Deploy `web/` with the `web` address as `DATABASE_URL`. The build also reads `../data`, so keep files outside the root folder included.

## Upkeep

- GitHub turns off scheduled workflows in public repositories after 60 days without activity. If the site says "Last updated 2 days ago", check the Predict workflow first, and turn it back on there if needed: while it is off, the timer below cannot start it either.
- The timer in Supabase looks every 5 minutes and asks GitHub to start the job when the last run is over an hour old. `select * from timer.asks order by asked_at desc` shows GitHub's answers: 200 is good, 401 means the token has expired or is wrong. To replace it, edit `github_start_key` in Vault.
- GitHub's own schedule stays as a backup. The job runs only once an hour has passed since the last run, the most often Space-Track allows. CelesTrak allows each file once per 2 hours, so runs in between use the copies kept in the `downloads` table. After a failed run it waits 2 hours. The site calls its data old after 6 hours.

## Sources and licences

- Orbits, catalogue and solar activity: [CelesTrak](https://celestrak.org). Past solar forecasts, for the accuracy check: [NOAA](https://www.ngdc.noaa.gov/stp/space-weather/swpc-products/)
- Newest orbits, reports of falls, and past orbits for the accuracy check: [Space-Track](https://www.space-track.org)
- Weights, and when and where objects fell: [GCAT](https://planet4589.org/space/gcat), Jonathan McDowell, CC BY 4.0. How the burn-up guess works: [`docs/burn-up.md`](docs/burn-up.md)
- Atmosphere model: NRLMSIS 2.1, through [pymsis](https://github.com/SWxTREC/pymsis)
- Airspace boundaries: adapted from the [VAT-Spy Data Project](https://github.com/vatsimnetwork/vatspy-data-project), CC BY-SA 4.0. Not an official source; see `data/README.md`
- Country outlines: [Natural Earth](https://www.naturalearthdata.com), public domain
- Height and depth lines: [NOAA ETOPO1](https://www.ncei.noaa.gov/products/etopo-global-relief-model), free to reuse; see `data/README.md`
- Lettering: Routed Gothic, Josefin Sans and Overpass, SIL Open Font License; licences in `web/public/fonts/`
