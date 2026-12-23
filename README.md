# Re-entry Globe

A 1950s-style mission control terminal that shows which rocket stages and large dead satellites are about to fall to Earth, when, and which airspace is underneath. Step through the November 2022 Long March 5B fall and decide for yourself whether to close the sky.

**Educational estimates only. Not aviation advice.** This project has no link to any space or aviation agency.

## How it fits together

| Part | What it does |
|---|---|
| `predictor/` | Python job. About every 2 hours it reads public orbits, simulates each fall 4,000 times and saves the results |
| `db/schema.sql` | The Postgres tables the two halves share. Saved predictions cannot be edited or deleted |
| `web/` | Next.js site with a Three.js globe. It only reads the database |
| `data/` | Airspace boundaries, and how they were made |
| `docs/` | The design and the plans |
| `prototype/` | The first clickable draft, with invented objects |

## Run it yourself

You need Python 3.13, Node 24 and Postgres.

```sh
createdb reentry && psql reentry -f db/schema.sql

# Predictions. CelesTrak allows each file once per 2 hours, so a second run within 2 hours does nothing.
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
3. Deploy `web/` with the `web` address as `DATABASE_URL`. The build also reads `../data`, so keep files outside the root folder included.

## Upkeep

- GitHub turns off scheduled workflows in public repositories after 60 days without activity. If the site says "Last updated 2 days ago", check the Predict workflow first.
- GitHub may start scheduled runs late. The job looks every 15 minutes and runs once 2 hours have passed since the last run, the most often CelesTrak allows. The site calls its data old after 6 hours.

## Sources and licences

- Orbits, catalogue and solar activity: [CelesTrak](https://celestrak.org)
- Atmosphere model: NRLMSIS 2.1, through [pymsis](https://github.com/SWxTREC/pymsis)
- Airspace boundaries: adapted from the [VAT-Spy Data Project](https://github.com/vatsimnetwork/vatspy-data-project), CC BY-SA 4.0. Not an official source; see `data/README.md`
- Country outlines: [Natural Earth](https://www.naturalearthdata.com), public domain
- Height and depth lines: [NOAA ETOPO1](https://www.ncei.noaa.gov/products/etopo-global-relief-model), free to reuse; see `data/README.md`
- Lettering: Routed Gothic, Josefin Sans and Overpass, SIL Open Font License; licences in `web/public/fonts/`
