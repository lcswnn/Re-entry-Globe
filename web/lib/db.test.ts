import { readFileSync } from "node:fs";
import { Client } from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import { SL3 } from "@/test/items";
import { closeDb, getFeed, getScorecard } from "./db";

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
    await db.query("insert into current_paths values (1, $1, $2, $3, $4)", [id, '[["2026-12-24T00:00:00Z",1,2,1]]', '[["2026-12-24T00:00:00Z",1,2,80]]', '[["2026-12-24T00:00:00Z","LECM",1]]']);
    const { items } = await getFeed(T);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ norad: 1, name: "OBJECT 1", kind: "stage", owner: "CIS", launched: "1971-04-07", rcs: 6.3 });
    expect(items[0].orbit.meanMotion).toBe(16.21888435);
    expect(items[0].fall).toEqual({
      nominalAt: at(6).toISOString(), lowAt: at(2).toISOString(), highAt: at(10).toISOString(), marginH: 4, lon: 12.5, lat: -7,
      chances: [{ id: "LECM", name: "Madrid", p: 0.04 }], madeAt: at(-1).toISOString(),
      path: [["2026-12-24T00:00:00Z", 1, 2, 1]], track: [["2026-12-24T00:00:00Z", 1, 2, 80]],
      moments: [["2026-12-24T00:00:00Z", "LECM", 1]], outdated: false,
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

  const catalogued = (norad: number, day: string) => db.query("update objects set decayed_on = $2 where norad = $1", [norad, day]);

  test("the catalogue's fall comes with its day and the last prediction made before that day", async () => {
    await object(1);
    await predict(1, { madeAt: at(-30), nominal: -20 });
    await predict(1, { madeAt: at(-19), nominal: -5 }); // 23:00 the day before
    await predict(1, { madeAt: at(-17), nominal: -2 }); // it may already have fallen
    await catalogued(1, "2026-12-23");
    const { items } = await asWeb(T);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ norad: 1, down: { report: null, day: "2026-12-23" }, fall: { madeAt: at(-19).toISOString() } });
  });

  test("a fall with no prediction from before it has none to show", async () => {
    await object(1); await predict(1, { madeAt: at(-1) }); await catalogued(1, "2026-12-23");
    expect((await getFeed(T)).items[0]).toMatchObject({ fall: null, down: { day: "2026-12-23" } });
  });

  test("an overdue object with no word of a fall stays, unconfirmed", async () => {
    await object(2); await predict(2, { nominal: -50, high: -47 });
    await object(3); await predict(3, { nominal: -52, high: -49 });
    await object(4); await predict(4, { nominal: -53, high: -50 }); await lastCheck(4, "not_due");
    const { items } = await getFeed(T);
    expect(items.map((i) => [i.norad, i.down])).toEqual([[2, null], [3, null], [4, null]]);
  });

  test("keeps the five newest past falls, newest first, after what is still up, and no Starlinks", async () => {
    for (let n = 1; n <= 6; n++) { await object(n); await predict(n, { madeAt: at(-400) }); await catalogued(n, `2026-12-${10 + n}`); }
    await object(7, "burns_up"); await catalogued(7, "2026-12-23");
    await object(8); await predict(8);
    expect((await getFeed(T)).items.map((i) => i.norad)).toEqual([8, 6, 5, 4, 3, 2]);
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
    expect(await getFeed(T)).toEqual({ items: [], updatedAt: null, stale: true, leftOut: 0 });
  });

  /** Read as the site does, with only the site's own rights. */
  async function asWeb(now: Date) {
    await closeDb();
    process.env.DATABASE_URL = `${url}?options=-c%20role%3Dweb`;
    try { return await getFeed(now); } finally { await closeDb(); process.env.DATABASE_URL = url; }
  }
  async function reportDown(norad: number, heard: number, fell: number) {
    await db.query("update objects set reported_down_at = $2 where norad = $1", [norad, at(heard)]);
    await db.query("insert into fall_reports values ($1, $2, $3, 1, -9.5, -12.5)", [norad, at(heard), at(fell)]);
  }

  test("a reported fall says only that, until the switch is on", async () => {
    await object(1); await predict(1, { madeAt: at(-9), nominal: -2, high: 1 }); await reportDown(1, -1, -5);
    const { items } = await asWeb(T);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ norad: 1, fall: null, down: { report: null, day: null } });
    expect(JSON.stringify(items)).not.toContain("-12.5");
  });

  test("with the switch on, a fall comes with the last prediction made before it", async () => {
    await db.query(readFileSync(new URL("../../db/show-falls.sql", import.meta.url), "utf8"));
    await object(1); await reportDown(1, -1, -5);
    await predict(1, { madeAt: at(-9), nominal: -2, high: 1 });
    await predict(1, { madeAt: at(-6), nominal: -3, high: 1 });
    await predict(1, { madeAt: at(-4), nominal: 2, high: 5 }); // it had already fallen
    const { items: [i] } = await asWeb(T);
    expect(i.down).toEqual({ report: { at: at(-5).toISOString(), windowMin: 1, spot: [-9.5, -12.5], source: "Space-Track" }, day: null });
    expect(i.fall).toMatchObject({ madeAt: at(-6).toISOString(), nominalAt: at(-3).toISOString() });
  });

  const gcat = (norad: number, fell: number, spot: [number, number] | null = [-8, 31]) =>
    db.query("insert into public_falls values ($1, $2, $3, $4)", [norad, at(fell), spot?.[0], spot?.[1]]);

  test("GCAT's time and place are shown, beside the last prediction made before that time", async () => {
    await object(1); await catalogued(1, "2026-12-23"); await gcat(1, -5);
    await predict(1, { madeAt: at(-6), nominal: -3 });
    await predict(1, { madeAt: at(-4), nominal: 2 }); // it had already fallen
    const { items: [i] } = await asWeb(T);
    expect(i.down).toEqual({ report: { at: at(-5).toISOString(), windowMin: null, spot: [-8, 31], source: "GCAT" }, day: "2026-12-23" });
    expect(i.fall).toMatchObject({ madeAt: at(-6).toISOString() });
  });

  test("GCAT may give a time and no place", async () => {
    await object(1); await catalogued(1, "2026-12-23"); await gcat(1, -5, null);
    expect((await asWeb(T)).items[0].down?.report).toMatchObject({ spot: null, source: "GCAT" });
  });

  test("GCAT is not believed when the catalogue's day is another", async () => {
    await object(1); await catalogued(1, "2026-12-23"); await gcat(1, -48);
    await object(2); await catalogued(2, "2026-12-23"); await gcat(2, -30); // 12:00 the day before
    const { items } = await asWeb(T);
    expect(items.map((i) => [i.norad, i.down?.report?.source])).toEqual([[1, undefined], [2, "GCAT"]]);
  });

  test("GCAT alone does not make something fallen", async () => {
    await object(1); await predict(1); await gcat(1, -5);
    expect((await asWeb(T)).items[0].down).toBeNull();
  });

  test("Space-Track's word comes before GCAT's, once it may be shown", async () => {
    await object(1); await predict(1, { madeAt: at(-9) }); await reportDown(1, -1, -5); await gcat(1, -4);
    expect((await asWeb(T)).items[0].down?.report?.source).toBe("GCAT");
    await db.query(readFileSync(new URL("../../db/show-falls.sql", import.meta.url), "utf8"));
    expect((await asWeb(T)).items[0].down?.report?.source).toBe("Space-Track");
  });

  const scores = async () => {
    await closeDb();
    process.env.DATABASE_URL = `${url}?options=-c%20role%3Dweb`;
    try { return await getScorecard(); } finally { await closeDb(); process.env.DATABASE_URL = url; }
  };

  test("a fall is scored on what the site said 3 days, 1 day, 12, 6 and 3 hours before it", async () => {
    await object(1); await catalogued(1, "2026-12-23"); await gcat(1, -5);
    await predict(1, { madeAt: at(-20), nominal: 0, high: 4 }); // 15 hours before
    await predict(1, { madeAt: at(-11), nominal: -7, high: -6 }); // 6 hours before, to the second
    await predict(1, { madeAt: at(-7), nominal: -5.5, high: -4 }); // too late for any mark
    expect(await scores()).toEqual({
      falls: [{
        norad: 1, name: "OBJECT 1", at: at(-5).toISOString(), source: "GCAT",
        checks: [null, null, { lateH: 5, inside: false }, { lateH: -2, inside: false }, { lateH: -2, inside: false }],
      }],
      waiting: [],
    });
  });

  test("the window counts as held when the fall is inside it", async () => {
    await object(1); await catalogued(1, "2026-12-23"); await gcat(1, -5);
    await predict(1, { madeAt: at(-9), nominal: -3, high: 1 });
    expect((await scores()).falls[0].checks[4]).toEqual({ lateH: 2, inside: true });
  });

  test("falls with no time yet are waiting, and objects never predicted are left out", async () => {
    await object(1); await predict(1, { madeAt: at(-30) }); await catalogued(1, "2026-12-23");
    await object(2); await catalogued(2, "2026-12-23"); await gcat(2, -5);
    await object(3); await predict(3); // still up
    await object(4); await predict(4, { madeAt: at(-9) }); await reportDown(4, -1, -5); // not to be shown
    const s = await scores();
    expect(s.falls).toEqual([]);
    expect(s.waiting).toEqual([{ norad: 4, name: "OBJECT 4", day: null }, { norad: 1, name: "OBJECT 1", day: "2026-12-23" }]);
  });

  test("scores every fall, newest first, and by Space-Track's time once it may be shown", async () => {
    await db.query(readFileSync(new URL("../../db/show-falls.sql", import.meta.url), "utf8"));
    for (let n = 1; n <= 7; n++) { await object(n); await predict(n, { madeAt: at(-40) }); await gcat(n, -n); await reportDown(n, -0.5, -n - 0.5); }
    const { falls } = await scores();
    expect(falls.map((f) => f.norad)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(falls[0]).toMatchObject({ at: at(-1.5).toISOString(), source: "Space-Track" });
  });

  test("gives the guess at whether pieces land, for what is up and what is down", async () => {
    await object(1); await predict(1); await object(2); await catalogued(2, "2026-12-23"); await object(3); await predict(3, { nominal: 7 });
    await db.query("update objects set mass_kg = 5000, pieces = 'likely', found = '{\"where\":\"Utah\",\"year\":2016,\"sure\":true}' where norad <> 3");
    const known = { chance: "likely", massKg: 5000, found: { where: "Utah", year: 2016, sure: true } };
    expect((await asWeb(T)).items.map((i) => [i.norad, i.pieces])).toEqual([[1, known], [3, null], [2, known]]);
  });

  test("a fall that is both reported and catalogued is listed once", async () => {
    await object(1); await predict(1); await reportDown(1, -47, -50); await lastCheck(1, "not_due"); await catalogued(1, "2026-12-21");
    const { items } = await getFeed(T);
    expect(items).toHaveLength(1);
    expect(items[0].down).toMatchObject({ report: { at: at(-50).toISOString() }, day: "2026-12-21" });
  });

  const lastCheck = (norad: number, outcome: string) => db.query("update objects set last_check = $2 where norad = $1", [norad, outcome]);

  test("an object found not to be due any more is dropped", async () => {
    await object(1); await predict(1); await lastCheck(1, "not_due");
    await object(2); await predict(2);
    expect((await getFeed(T)).items.map((i) => i.norad)).toEqual([2]);
  });

  test("an object that could not be predicted again keeps its last prediction, marked, until its window ends", async () => {
    await object(1); await predict(1); await lastCheck(1, "unusable");
    expect((await getFeed(T)).items[0].fall?.outdated).toBe(true);
    expect((await getFeed(at(11))).items).toEqual([]); // its newer orbit shows it had not fallen as expected
  });

  test("says how many objects the last good run left out", async () => {
    await db.query("insert into runs (started_at, finished_at, status, left_out) values ($1, $1, 'partial', 4), ($2, $2, 'failed', 9)", [at(1), at(2)]);
    expect(await getFeed(at(3))).toMatchObject({ leftOut: 4, updatedAt: at(1).toISOString() });
  });

  test("shared caches may not serve an answer much older than the last update", async () => {
    const { GET } = await import("@/app/api/objects/route");
    const age = (await GET()).headers.get("Cache-Control")!;
    expect(Number(/stale-while-revalidate=(\d+)/.exec(age)![1])).toBeLessThanOrEqual(600);
    expect(age).toContain("stale-if-error=86400");
  });
});
