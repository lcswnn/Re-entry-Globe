import { type Page, expect } from "@playwright/test";
import { positionAt } from "../globe/orbit";
import type { Scorecard } from "../lib/score";
import type { Feed, Item, OrbitData } from "../lib/types";

const HOUR = 3600_000;
const iso = (ms: number) => new Date(ms).toISOString();
const orbit = (over: Partial<OrbitData> = {}): OrbitData => ({
  epoch: iso(Date.now() - 2 * HOUR), meanMotion: 16.3, ndot: 0.04, ecc: 0.0005, inc: 65, raan: 40, argp: 280, meanAnom: 80, ...over,
});

/** Falls in 6 hours, ± 2 hours, with a track and a possible path. */
export function located(over: Partial<Item> = {}): Item {
  const now = Date.now(), o = orbit(), lands = now + 6 * HOUR;
  const row = (ms: number, last: number): [string, number, number, number] => [iso(ms), ...positionAt(o, new Date(ms)), last];
  const track = Array.from({ length: 241 }, (_, i) => row(now - 2 * HOUR + i * 120_000, 150));
  const path = Array.from({ length: 241 }, (_, i) => row(now + 4 * HOUR + i * 60_000, Math.exp(-(((i - 120) / 60) ** 2))));
  const [lon, lat] = positionAt(o, new Date(lands));
  return {
    norad: 5118, name: "SL-3 R/B", kind: "stage", owner: "CIS", launched: "1971-04-07", rcs: 6.3096, orbit: o, down: null, pieces: { chance: "likely", massKg: 1440, found: null },
    fall: {
      nominalAt: iso(lands), lowAt: iso(now + 4 * HOUR), highAt: iso(now + 8 * HOUR), marginH: 2, lon, lat, madeAt: iso(now - HOUR),
      chances: [{ id: "KZAK", name: "San Francisco Oceanic", p: 0.0953 }, { id: "NTTT", name: "Tahiti", p: 0.021 }, { id: "LECM", name: "Madrid", p: 0.004 }],
      track, path, moments: [], outdated: false,
    }, ...over,
  };
}
export function tooEarly(): Item {
  const now = Date.now();
  const base = located({ norad: 69793, name: "PEGASUS R/B", owner: "US", rcs: null });
  return { ...base, fall: { ...base.fall!, nominalAt: iso(now + 120 * HOUR), lowAt: iso(now + 80 * HOUR), highAt: iso(now + 170 * HOUR), marginH: 45, track: [], path: [] } };
}
export function overdue(): Item {
  const now = Date.now();
  const base = located({ norad: 777, name: "LATE R/B" });
  return { ...base, fall: { ...base.fall!, nominalAt: iso(now - 5 * HOUR), lowAt: iso(now - 8 * HOUR), highAt: iso(now - 2 * HOUR) } };
}
/** Its likeliest moment was an hour ago, and its window is still open: 78% likely to be down. */
export function passed(): Item {
  const now = Date.now();
  const base = located({ orbit: orbit({ epoch: iso(now - 12 * HOUR) }) });
  return { ...base, fall: { ...base.fall!, nominalAt: iso(now - HOUR), lowAt: iso(now - 3 * HOUR), highAt: iso(now + 2 * HOUR) } };
}
/** The catalogue gives only the day, and our estimate from the day before had the day right. */
export function catalogued(over: Partial<Item> = {}): Item {
  const day = Math.floor(Date.now() / (24 * HOUR)) * 24 * HOUR - 24 * HOUR, base = located(over);
  return {
    ...base, down: { report: null, day: iso(day).slice(0, 10) },
    fall: { ...base.fall!, madeAt: iso(day - HOUR), lowAt: iso(day + 6 * HOUR), nominalAt: iso(day + 11 * HOUR), highAt: iso(day + 20 * HOUR), marginH: 7, chances: [], track: [], path: [] },
  };
}
/** Its window closed 3 days ago, and nobody has said that it fell. */
export function unconfirmed(over: Partial<Item> = {}): Item {
  const at = Date.now() - 72 * HOUR, base = located(over);
  return { ...base, fall: { ...base.fall!, madeAt: iso(at - 9 * HOUR), lowAt: iso(at - 8 * HOUR), nominalAt: iso(at - 4 * HOUR), highAt: iso(at), marginH: 4 } };
}
/** Reported down 3 hours ago: with where and when it fell, or without if that may not be shown. */
export function down(shown: boolean, over: Partial<Item> = {}): Item {
  const now = Date.now(), base = located(over);
  if (!shown) return { ...base, fall: null, down: { report: null, day: null } };
  const at = now - 7 * HOUR;
  return {
    ...base, down: { report: { at: iso(at), windowMin: 1, spot: [-9.5, -12.5], source: "Space-Track" }, day: null },
    fall: { ...base.fall!, madeAt: iso(at - HOUR), lowAt: iso(at - HOUR / 2), nominalAt: iso(at + 2 * HOUR), highAt: iso(at + 5 * HOUR), chances: [], track: [], path: [] },
  };
}
/** As down(), but told by GCAT, which gives no margin, and a place only to a degree, if any. */
export function told(spot: [number, number] | null, over: Partial<Item> = {}): Item {
  const base = down(true, over);
  return { ...base, down: { report: { at: base.down!.report!.at, windowMin: null, spot, source: "GCAT" }, day: null } };
}
export const iss = (): Item => ({ norad: 25544, name: "ISS (ZARYA)", kind: "iss", owner: "ISS", launched: "1998-11-20", rcs: 399, fall: null, down: null, pieces: null, orbit: orbit({ meanMotion: 15.498, ndot: 0.0001, inc: 51.6 }) });
export const starlink = (): Item => ({ norad: 44748, name: "STARLINK-1043", kind: "burns_up", owner: "US", launched: "2019-11-11", rcs: null, fall: null, down: null, pieces: null, orbit: orbit({ inc: 53 }) });

export const feedOf = (items: Item[], hoursOld = 1): Feed => ({ items, updatedAt: iso(Date.now() - hoursOld * HOUR), stale: hoursOld > 6, leftOut: 0 });
export const usual = () => feedOf([located(), tooEarly(), iss(), starlink()]);

export async function serve(page: Page, feed: Feed | null = usual()) {
  await page.route("**/api/objects", (r) => (feed ? r.fulfill({ json: feed }) : r.fulfill({ status: 503, json: { error: "down" } })));
}

/** Opens the terminal without sound, failing the test on any page error. */
export async function enter(page: Page, feed?: Feed | null) {
  page.on("pageerror", (e) => { throw e; });
  await serve(page, feed);
  await page.goto("/");
  await page.getByRole("button", { name: "Enter without sound" }).click();
}
export const pick = (page: Page, name: string) => page.getByRole("list").getByRole("button", { name }).click();
export const card = (page: Page) => page.getByRole("article");
export const noSideways = async (page: Page) =>
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

/** One fall like the site's first, one that went badly, and one still without a time. */
export const record = (): Scorecard => ({
  falls: [
    { norad: 101679, name: "ELECTRON R/B", at: "2026-12-24T06:59:00Z", source: "GCAT", checks: [null, null, { lateH: 5.31, inside: true }, { lateH: 1.98, inside: true }, { lateH: 1.76, inside: true }] },
    { norad: 777, name: "LATE R/B", at: "2026-12-20T01:10:00Z", source: "GCAT", checks: [{ lateH: -9, inside: true }, { lateH: 2.4, inside: true }, { lateH: 0.4, inside: true }, { lateH: -0.25, inside: true }, { lateH: -3.6, inside: false }] },
  ],
  waiting: [{ norad: 5118, name: "SL-3 R/B", day: "2026-12-27" }],
});
export const serveScores = (page: Page, scores: Scorecard | null = record()) =>
  page.route("**/api/scorecard", (r) => (scores ? r.fulfill({ json: scores }) : r.fulfill({ status: 503, json: { error: "down" } })));
