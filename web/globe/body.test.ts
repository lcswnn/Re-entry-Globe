import { expect, test } from "vitest";
import { NOW, item, iss } from "@/test/items";
import type { Item } from "@/lib/types";
import { bodyOf, dialEnd, overlook, scene } from "./body";
import { apart, heightAt, positionAt } from "./orbit";

const now = NOW.getTime();
const iso = (min: number) => new Date(now + min * 60000).toISOString();
// Every 2 minutes from 10 minutes ago, moving east along the equator, down at +120 min.
const track: [string, number, number, number][] = Array.from({ length: 66 }, (_, i) => [iso(i * 2 - 10), -100 + i * 2, 0, 150 - i]);
const path: [string, number, number, number][] = Array.from({ length: 241 }, (_, i) => [iso(i), i / 4, 5, 1 / 241]);
const falling = item({ inHours: 2, marginH: 2, fall: { track, path, lon: 30, lat: 0, chances: [{ id: "A", name: "A", p: 0.06 }, { id: "B", name: "B", p: 0.02 }, { id: "C", name: "C", p: 0.001 }] } });

test("follows the saved track, and ends on the pulse", () => {
  const b = bodyOf(falling, NOW);
  expect(b.landsAt).toBe(now + 120 * 60000);
  expect(apart(b.at(now), [-90, 0])).toBeLessThan(0.01);
  expect(apart(b.at(now + 60000), [-89, 0])).toBeLessThan(0.01);
  expect(apart(b.at(b.landsAt!), [30, 0])).toBeLessThan(0.01);
  expect(apart(b.at(b.landsAt! + 3600_000), [30, 0])).toBeLessThan(0.01);
});

test("without a track it follows its orbit", () => {
  const b = bodyOf(iss, NOW);
  expect(b.landsAt).toBeNull();
  expect(b.at(now + 5e6)).toEqual(positionAt(iss.orbit, new Date(now + 5e6)));
});

test("once the estimate has passed it is drawn still in orbit, until the window closes", () => {
  const later = { ...falling } as Item;
  const inside = bodyOf(later, new Date(now + 3 * 3600_000));
  expect(inside.landsAt).toBeNull();
  const after = bodyOf(later, new Date(now + 5 * 3600_000));
  expect(apart(after.at(now + 5 * 3600_000), [30, 0])).toBeLessThan(0.01);
});

test("drawn at its true height, in Earth radii", () => {
  const km = (h: number) => h * 6378.137;
  expect(km(bodyOf(iss, NOW).height(now))).toBeCloseTo(heightAt(iss.orbit, NOW), 3);
  const b = bodyOf(falling, NOW);
  expect(km(b.height(now))).toBeCloseTo(145, 3); // from the saved track
  expect(b.height(b.landsAt! - 5 * 60000)).toBeLessThan(b.height(b.landsAt! - 10 * 60000));
  expect(b.height(b.landsAt!)).toBeCloseTo(0, 6);
});

test("past its window it is drawn where falls are counted, 80 km up", () => {
  const after = now + 5 * 3600_000;
  expect(bodyOf(falling, new Date(after)).height(after) * 6378.137).toBeCloseTo(80, 3);
});

test("an old orbit carried forward never draws it under the ground", () => {
  const late = now + 20 * 86400_000;
  const b = bodyOf({ ...iss, orbit: { ...iss.orbit, ndot: 0.05 } }, new Date(late));
  expect(b.height(late) * 6378.137).toBeGreaterThanOrEqual(79.9);
});

test("the dial runs to the most likely moment, or one lap", () => {
  expect(dialEnd(falling, NOW)).toBe(now + 120 * 60000);
  expect((dialEnd(iss, NOW) - now) / 60000).toBeCloseTo(92.9, 0);
  expect(dialEnd(falling, new Date(now + 3 * 3600_000))).toBe(now + 3 * 3600_000);
});

test("scene for an object that can be placed", () => {
  const s = scene(falling, NOW);
  expect(s.pulse).toEqual([30, 0]);
  expect(s.lit).toEqual([{ id: "A", level: 2 }, { id: "B", level: 1 }]);
  expect(s.ribbon.length).toBeGreaterThan(900); // minute points filled in
  expect(Math.max(...s.ribbon.map((p) => p.weight))).toBe(1);
  expect(s.dots.at(-1)!.height).toBeCloseTo(0, 5);
  expect(s.dots[0].height * 6378.137).toBeCloseTo(129, 0);
});

test("one lap around the likeliest moment is singled out, among all it could make", () => {
  const s = scene(falling, NOW);
  // The path moves 1° every 4 minutes, and passes 30° at the likeliest moment; a lap takes about 89 minutes.
  const lons = s.likeliest.map((p) => p.lon);
  expect(lons[0]).toBeCloseTo(30 - 44.4 / 4, 0);
  expect(lons.at(-1)).toBeCloseTo(30 + 44.4 / 4, 0);
  expect(s.laps).toBe(3); // 4 hours
  // Late in the window there is less than half a lap before it.
  const late = scene(falling, new Date(now + 110 * 60000));
  expect(late.likeliest[0]).toEqual(late.ribbon[0]);
  expect(late.laps).toBe(2);
});

test("moments already past are not part of the possible path", () => {
  const s = scene(falling, new Date(now + 60 * 60000));
  expect(s.ribbon[0].lon).toBeCloseTo(15, 0);
});

test("too early to say where: one lap, and no place at all", () => {
  const s = scene(item({ marginH: 13, inHours: 30, fall: { lon: 1, lat: 2, chances: [{ id: "A", name: "A", p: 0.3 }] } }), NOW);
  expect(s).toMatchObject({ pulse: null, lit: [], ribbon: [] });
  expect(s.dots.length).toBeGreaterThan(100);
  expect(s.dots.every((d) => d.height > 80 / 6379)).toBe(true); // stays in orbit
});

test("overdue with no known place shows nothing on the map", () => {
  const s = scene(item({ marginH: 13, highInHours: -1 }), NOW);
  expect(s).toEqual({ pulse: null, guess: null, lit: [], ribbon: [], likeliest: [], laps: 0, dots: [] });
});

test("once the likeliest moment has passed, no spot or airspace is singled out", () => {
  const s = scene(falling, new Date(now + 3 * 3600_000));
  expect(s).toMatchObject({ pulse: null, lit: [], likeliest: [], laps: 0 });
  expect(s.ribbon.length).toBeGreaterThan(100);
  expect(s.dots.every((d) => d.height > 80 / 6379)).toBe(true); // stays in orbit
});

test("airspaces light up by the falls still possible", () => {
  const moments: [string, string | null, number][] = [[iso(30), "A", 0.06], [iso(90), "B", 0.02], [iso(120), null, 0.42], [iso(200), null, 0.5]];
  const s = scene({ ...falling, fall: { ...falling.fall!, moments } }, new Date(now + 60 * 60000));
  expect(s.lit).toEqual([{ id: "B", level: 1 }]);
});

test("a past fall marks where it fell and where we had said, each only if known", () => {
  const report = { at: iso(-60), windowMin: 1, spot: [-9.5, -12.5] as [number, number], source: "Space-Track" as const };
  const fell = item({ fall: { lon: 20, lat: 5 }, down: { report, day: null } });
  const none = { lit: [], ribbon: [], likeliest: [], laps: 0, dots: [] };
  expect(scene(fell, NOW)).toEqual({ ...none, pulse: [-9.5, -12.5], guess: [20, 5] });
  expect(scene({ ...fell, down: { report: null, day: "2026-12-23" } }, NOW)).toEqual({ ...none, pulse: null, guess: [20, 5] });
  expect(scene({ ...fell, fall: null, down: { report: null, day: null } }, NOW)).toEqual({ ...none, pulse: null, guess: null });
  expect(scene(item({ marginH: 13, down: { report, day: null } }), NOW).guess).toBeNull(); // it was too early to say where
  expect(dialEnd(fell, NOW)).toBe(now);
});

test("a past fall is seen from between its marks, or from over the real one if they are too far apart", () => {
  expect(overlook({ pulse: null, guess: null })).toBeNull();
  expect(overlook({ pulse: null, guess: [20, 5] })).toEqual([20, 5]);
  const [lon, lat] = overlook({ pulse: [0, 0], guess: [90, 0] })!;
  expect([lon, lat]).toEqual([expect.closeTo(45), expect.closeTo(0)]);
  expect(overlook({ pulse: [0, 0], guess: [179, 0] })).toEqual([0, 0]);
});
