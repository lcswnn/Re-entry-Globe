import { Pool } from "pg";
import { connection } from "./connection";
import { SCORE_HOURS, type Scorecard, type ScoredFall } from "./score";
import type { Fall, FallReport, Feed, Item } from "./types";

const STALE_AFTER_MS = 6 * 3600_000; // about three missed runs

let pool: Pool | undefined;
function db(): Pool {
  pool ??= new Pool({ ...connection(process.env.DATABASE_URL ?? ""), max: 2, connectionTimeoutMillis: 10_000 });
  return pool;
}
export async function closeDb() {
  await pool?.end();
  pool = undefined;
}

// What may still be up. Overdue objects leave 48 hours after their window, for the past falls below,
// and Starlinks once their orbit data stops arriving. If the newest run found an object not to be due,
// its prediction is withdrawn; if it could not use the newest orbit, the last prediction stands until its window ends.
const ITEMS = `
  select o.norad, o.name, o.kind, o.owner, o.launched::text as launched, o.rcs, o.orbit, o.mass_kg, o.pieces, o.found,
         p.nominal_at, p.low_at, p.high_at, p.margin_h, p.lon, p.lat, p.chances, p.made_at, c.path, c.track, c.moments,
         o.last_check = 'unusable' as outdated
  from objects o
  left join lateral (
    select * from predictions where norad = o.norad order by made_at desc, id desc limit 1
  ) p on o.kind in ('stage', 'satellite')
  left join current_paths c on c.prediction_id = p.id
  where o.reported_down_at is null and o.decayed_on is null and case o.kind
    when 'iss' then true
    when 'burns_up' then (o.orbit->>'epoch')::timestamptz > $1::timestamptz - interval '3 days'
    else o.last_check <> 'not_due' and p.high_at >
      $1::timestamptz - case o.last_check when 'unusable' then interval '0' else interval '48 hours' end end
  order by p.nominal_at nulls last, o.kind desc, o.name`;

// The newest past falls, and objects whose window closed 48 hours ago with no word of a fall. Something is down only if
// Space-Track or the catalogue says so. The catalogue gives a day, so its falls are set beside the last prediction made before that day began.
const PAST = `
  select o.norad, o.name, o.kind, o.owner, o.launched::text as launched, o.rcs, o.orbit, o.mass_kg, o.pieces, o.found,
         o.decayed_on::text as day, d.down, p.*
  from objects o
  cross join lateral (select o.reported_down_at is not null or o.decayed_on is not null as down, o.decayed_on::timestamp at time zone 'UTC' as day_began) d
  left join lateral (
    select nominal_at, low_at, high_at, margin_h, lon, lat, chances, made_at from predictions
    where norad = o.norad and (not d.down or made_at < d.day_began) order by made_at desc, id desc limit 1
  ) p on true
  where o.kind in ('stage', 'satellite') and (d.down or p.high_at <= $1::timestamptz - interval '48 hours')
  order by coalesce(d.day_began, o.reported_down_at, p.high_at) desc, o.norad
  limit 5`;

// GCAT's falls, unless its day is not the catalogue's, give or take one: then one of them is wrong.
const GCAT_FALLS = `(
  select f.norad, f.fell_at, null::float8 as window_min, f.lon, f.lat from public_falls f join objects o on o.norad = f.norad
  where o.decayed_on is null or abs((f.fell_at at time zone 'UTC')::date - o.decayed_on) <= 1)`;

// Each reported fall, with the last prediction made before it.
const fallsFrom = (reports: string) => `
  select r.norad, r.fell_at, r.window_min, r.lon as fell_lon, r.lat as fell_lat, p.*
  from ${reports} r
  left join lateral (
    select nominal_at, low_at, high_at, margin_h, lon, lat, chances, made_at from predictions
    where norad = r.norad and made_at < r.fell_at order by made_at desc, id desc limit 1
  ) p on true
  where r.norad = any($1)`;

type Row = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any -- as pg gives them

const fallOf = (r: Row): Fall | null => r.nominal_at && {
  nominalAt: r.nominal_at.toISOString(), lowAt: r.low_at.toISOString(), highAt: r.high_at.toISOString(),
  marginH: r.margin_h, lon: r.lon, lat: r.lat, chances: r.chances, path: r.path ?? [], track: r.track ?? [],
  madeAt: r.made_at.toISOString(), moments: r.moments ?? [], outdated: r.outdated ?? false,
};

const mayShowReports = async (): Promise<boolean> => (await db().query("select has_table_privilege('fall_reports', 'select') as allowed")).rows[0].allowed;

/** What is reported about these falls. GCAT is public. Space-Track's word is better, but the site may not read it until
 *  db/show-falls.sql gives it the right to. */
async function fallsOf(norads: number[]): Promise<Map<number, { report: FallReport; fall: Fall | null }>> {
  if (!norads.length) return new Map();
  const allowed = await mayShowReports();
  const read = async (source: FallReport["source"], reports: string) => (await db().query(fallsFrom(reports), [norads])).rows.map((r: Row) => [r.norad, {
    report: { at: r.fell_at.toISOString(), windowMin: r.window_min, spot: r.fell_lon === null ? null : [r.fell_lon, r.fell_lat] as [number, number], source },
    fall: fallOf(r),
  }] as const);
  return new Map([...await read("GCAT", GCAT_FALLS), ...(allowed ? await read("Space-Track", "fall_reports") : [])]); // the last word counts
}

export async function getFeed(now: Date): Promise<Feed> {
  const [objects, past, runs] = await Promise.all([
    db().query(ITEMS, [now]),
    db().query(PAST, [now]),
    db().query("select finished_at as at, left_out from runs where status in ('ok', 'partial') order by finished_at desc limit 1"),
  ]);
  const falls = await fallsOf(past.rows.filter((r) => r.down).map((r) => r.norad));
  const updated: Date | undefined = runs.rows[0]?.at;
  const items = [...objects.rows, ...past.rows].map((r): Item => {
    const told = falls.get(r.norad);
    return {
      norad: r.norad, name: r.name, kind: r.kind, owner: r.owner, launched: r.launched, rcs: r.rcs, orbit: r.orbit,
      fall: told ? told.fall : fallOf(r),
      down: r.down ? { report: told?.report ?? null, day: r.day } : null,
      pieces: r.pieces && { chance: r.pieces, massKg: r.mass_kg, found: r.found },
    };
  });
  return { items, leftOut: runs.rows[0]?.left_out ?? 0, updatedAt: updated?.toISOString() ?? null, stale: !updated || now.getTime() - updated.getTime() > STALE_AFTER_MS };
}

// Everything the site had predicted that is now down, newest first.
const DOWN = `
  select norad, name, decayed_on::text as day from objects o
  where kind in ('stage', 'satellite') and (reported_down_at is not null or decayed_on is not null)
    and exists (select from predictions where norad = o.norad)
  order by coalesce(decayed_on::timestamp at time zone 'UTC', reported_down_at) desc, norad`;

// Each reported fall against the prediction that stood at each of these many hours before it.
const checksFrom = (reports: string) => `
  select r.norad, r.fell_at, exists (select from predictions where norad = r.norad and made_at < r.fell_at) as predicted,
         extract(epoch from p.nominal_at - r.fell_at)::float8 / 3600 as late_h, r.fell_at between p.low_at and p.high_at as inside
  from ${reports} r
  cross join unnest($2::int[]) with ordinality as m(hours, place)
  left join lateral (
    select nominal_at, low_at, high_at from predictions
    where norad = r.norad and made_at <= r.fell_at - make_interval(hours => m.hours) order by made_at desc, id desc limit 1
  ) p on true
  where r.norad = any($1)
  order by r.norad, m.place`;

/** How the site did on every fall it had predicted. The same rules as for the list of past falls decide what counts as down, and whose time is used. */
export async function getScorecard(): Promise<Scorecard> {
  const [down, allowed] = await Promise.all([db().query(DOWN), mayShowReports()]);
  const names = new Map<number, string>(down.rows.map((r) => [r.norad, r.name]));
  const scored = new Map<number, ScoredFall & { predicted: boolean }>();
  const read = async (source: FallReport["source"], reports: string) => {
    const { rows } = await db().query(checksFrom(reports), [[...names.keys()], SCORE_HOURS]);
    for (const [norad, checks] of Map.groupBy(rows as Row[], (r) => r.norad as number)) {
      scored.set(norad, {
        norad, name: names.get(norad)!, at: checks[0].fell_at.toISOString(), source, predicted: checks[0].predicted,
        checks: checks.map((c) => (c.late_h === null ? null : { lateH: c.late_h, inside: c.inside })),
      });
    }
  };
  await read("GCAT", GCAT_FALLS);
  if (allowed) await read("Space-Track", "fall_reports"); // the last word counts
  return {
    falls: [...scored.values()].filter((f) => f.predicted).sort((a, b) => b.at.localeCompare(a.at))
      .map(({ norad, name, at, source, checks }) => ({ norad, name, at, source, checks })),
    waiting: down.rows.filter((r) => !scored.has(r.norad)).map((r) => ({ norad: r.norad, name: r.name, day: r.day })),
  };
}
