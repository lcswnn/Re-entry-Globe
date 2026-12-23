import { Pool } from "pg";
import type { Feed, Item } from "./types";

const STALE_AFTER_MS = 6 * 3600_000; // two missed runs

let pool: Pool | undefined;
function db(): Pool {
  pool ??= new Pool({ connectionString: process.env.DATABASE_URL, max: 2, connectionTimeoutMillis: 10_000 });
  return pool;
}
export async function closeDb() {
  await pool?.end();
  pool = undefined;
}

// Fallen objects are left out, as are overdue ones 48 hours after their window
// and Starlinks whose orbit data has stopped arriving.
const ITEMS = `
  select o.norad, o.name, o.kind, o.owner, o.launched::text as launched, o.rcs, o.orbit,
         p.nominal_at, p.low_at, p.high_at, p.margin_h, p.lon, p.lat, p.chances, p.made_at, c.path, c.track
  from objects o
  left join lateral (
    select * from predictions where norad = o.norad order by made_at desc, id desc limit 1
  ) p on o.kind in ('stage', 'satellite')
  left join current_paths c on c.prediction_id = p.id
  where o.decayed_on is null and case o.kind
    when 'iss' then true
    when 'burns_up' then (o.orbit->>'epoch')::timestamptz > $1::timestamptz - interval '3 days'
    else p.high_at > $1::timestamptz - interval '48 hours' end
  order by p.nominal_at nulls last, o.kind desc, o.name`;

export async function getFeed(now: Date): Promise<Feed> {
  const [objects, runs] = await Promise.all([
    db().query(ITEMS, [now]),
    db().query("select max(finished_at) as at from runs where status in ('ok', 'partial')"),
  ]);
  const updated: Date | null = runs.rows[0].at;
  const items = objects.rows.map((r): Item => ({
    norad: r.norad, name: r.name, kind: r.kind, owner: r.owner, launched: r.launched, rcs: r.rcs, orbit: r.orbit,
    fall: r.nominal_at && {
      nominalAt: r.nominal_at.toISOString(), lowAt: r.low_at.toISOString(), highAt: r.high_at.toISOString(),
      marginH: r.margin_h, lon: r.lon, lat: r.lat, chances: r.chances, path: r.path ?? [], track: r.track ?? [],
      madeAt: r.made_at.toISOString(),
    },
  }));
  return { items, updatedAt: updated?.toISOString() ?? null, stale: !updated || now.getTime() - updated.getTime() > STALE_AFTER_MS };
}
