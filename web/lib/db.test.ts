import { readFileSync } from "node:fs";
import { Client } from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import { SL3 } from "@/test/items";
import { closeDb, getFeed } from "./db";

const url = process.env.TEST_DATABASE_URL;
const T = new Date("2026-12-23T18:00:00Z");
const at = (h: number) => new Date(T.getTime() + h * 3600_000);

describe.skipIf(!url)("getFeed", () => {
  const db = new Client({ connectionString: url });

  beforeAll(async () => {
    process.env.DATABASE_URL = url;
    await db.connect();
    const { rows } = await db.query("select current_database() as name");
    if (!rows[0].name.endsWith("_test")) throw new Error("refusing to wipe a database not named *_test");
  });
  beforeEach(async () => {
    await db.query("drop schema public cascade; create schema public");
    await db.query(readFileSync(new URL("../../db/schema.sql", import.meta.url), "utf8"));
    await db.query("insert into runs (started_at, finished_at, status) values ($1, $1, 'ok')", [T]);
  });
  afterAll(async () => { await db.end(); await closeDb(); });

  const object = (norad: number, kind = "stage", orbit: object = { ...SL3, epoch: at(-3).toISOString() }) =>
    db.query("insert into objects (norad, name, kind, owner, launched, rcs, orbit) values ($1, $2, $3, 'CIS', '1971-04-07', 6.3, $4)",
      [norad, `OBJECT ${norad}`, kind, orbit]);
  async function predict(norad: number, { madeAt = at(-1), nominal = 6, high = 10 } = {}) {
    const { rows } = await db.query(
      `insert into predictions (run_id, norad, made_at, orbit, weather, model, seed, nominal_at, low_at, high_at, margin_h, lon, lat, chances)
       values (1, $1, $2, '{}', '{}', 'physics-1', 1, $3, $4, $5, 4, 12.5, -7, '[{"id":"LECM","name":"Madrid","p":0.04}]') returning id`,
      [norad, madeAt, at(nominal), at(nominal - 4), at(high)]);
    return rows[0].id;
  }

  test("gives each object with its newest prediction and path", async () => {
    await object(1);
    await predict(1, { madeAt: at(-4), nominal: 9 });
    const id = await predict(1);
    await db.query("insert into current_paths values (1, $1, $2, $3)", [id, '[["2026-12-24T00:00:00Z",1,2,1]]', '[["2026-12-24T00:00:00Z",1,2,80]]']);
    const { items } = await getFeed(T);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ norad: 1, name: "OBJECT 1", kind: "stage", owner: "CIS", launched: "1971-04-07", rcs: 6.3 });
    expect(items[0].orbit.meanMotion).toBe(16.21888435);
    expect(items[0].fall).toEqual({
      nominalAt: at(6).toISOString(), lowAt: at(2).toISOString(), highAt: at(10).toISOString(), marginH: 4, lon: 12.5, lat: -7,
      chances: [{ id: "LECM", name: "Madrid", p: 0.04 }], madeAt: at(-1).toISOString(),
      path: [["2026-12-24T00:00:00Z", 1, 2, 1]], track: [["2026-12-24T00:00:00Z", 1, 2, 80]],
    });
  });

  test("a path from an older prediction is not shown with a newer one", async () => {
    await object(1);
    const old = await predict(1, { madeAt: at(-4) });
    await db.query("insert into current_paths values (1, $1, '[[1]]', '[[1]]')", [old]);
    await predict(1);
    expect((await getFeed(T)).items[0].fall).toMatchObject({ path: [], track: [] });
  });

  test("soonest first, then objects with no prediction", async () => {
    await object(25544, "iss"); await object(1); await predict(1, { nominal: 9, high: 13 }); await object(2); await predict(2);
    expect((await getFeed(T)).items.map((i) => i.norad)).toEqual([2, 1, 25544]);
  });

  test("drops fallen objects, and overdue ones after 48 hours", async () => {
    await object(1); await predict(1); await db.query("update objects set decayed_on = '2026-12-23' where norad = 1");
    await object(2); await predict(2, { nominal: -50, high: -47 });
    await object(3); await predict(3, { nominal: -52, high: -49 });
    expect((await getFeed(T)).items.map((i) => i.norad)).toEqual([2]);
  });

  test("drops Starlinks whose orbit data has stopped arriving", async () => {
    await object(1, "burns_up"); await object(2, "burns_up", { ...SL3, epoch: at(-73).toISOString() });
    const { items } = await getFeed(T);
    expect(items.map((i) => i.norad)).toEqual([1]);
    expect(items[0].fall).toBeNull();
  });

  test("goes stale six hours after the last good run", async () => {
    expect(await getFeed(at(5.9))).toMatchObject({ stale: false, updatedAt: T.toISOString() });
    await db.query("insert into runs (started_at, finished_at, status) values ($1, $1, 'failed')", [at(6)]);
    expect(await getFeed(at(7))).toMatchObject({ stale: true, updatedAt: T.toISOString() });
  });

  test("an empty database is an empty, stale feed", async () => {
    await db.query("delete from runs");
    expect(await getFeed(T)).toEqual({ items: [], updatedAt: null, stale: true });
  });
});
