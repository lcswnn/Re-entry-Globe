import { mesh } from "topojson-client";
import { expect, test } from "vitest";
import atlas from "world-atlas/countries-50m.json";
import type { LonLat } from "./orbit";
import { type World, smooth, smoothArc, thin } from "./smooth";

const world = atlas as unknown as World;
/** A coast running east for 20 degrees, with a wiggle on it. */
const coast = (wiggle: (x: number) => number) => Array.from({ length: 401 }, (_, i): LonLat => [i / 20, wiggle(i / 20)]);
const height = (arc: LonLat[]) => Math.max(...arc.filter(([x]) => x > 3 && x < 17).map(([, y]) => Math.abs(y)));

test("small wiggles go and large bends stay", () => {
  expect(height(smoothArc(coast((x) => 0.1 * Math.sin(x * 2 * Math.PI / 0.4)), 0.25))).toBeLessThan(0.01);
  expect(height(smoothArc(coast((x) => 2 * Math.sin(x * 2 * Math.PI / 8)), 0.25))).toBeGreaterThan(1.9);
});
test("the ends stay put, so borders still meet the coast", () => {
  const arc = coast((x) => Math.sin(x));
  const out = smoothArc(arc, 0.25);
  expect(out[0]).toEqual(arc[0]);
  expect(out.at(-1)).toEqual(arc.at(-1));
});
test("islands stay closed and keep their size, however small", () => {
  for (const r of [0.05, 0.5, 5]) {
    const ring = Array.from({ length: 61 }, (_, i): LonLat => [10 + r * Math.cos((i % 60) * Math.PI / 30), r * Math.sin((i % 60) * Math.PI / 30)]);
    const out = smoothArc(ring, 0.25);
    expect(out.at(-1)).toEqual(out[0]);
    const size = Math.max(...out.map(([x]) => x)) - Math.min(...out.map(([x]) => x));
    expect(size / (2 * r)).toBeGreaterThan(0.8);
  }
});
test("the cut along the date line stays exactly on it", () => {
  const arc: LonLat[] = [[178, 60], [179, 60.2], [180, 61], [180, 62], [180, 63], [179, 63.5], [178, 64]];
  const out = smoothArc(arc, 0.25);
  for (const lat of [61, 62, 63]) expect(out).toContainEqual([180, lat]);
});
test("a line that steps over the date line is not dragged back around the Earth", () => {
  const out = smoothArc([[179.2, 60], [179.9, 60.1], [-179.9, 60.2], [-179.2, 60.3]], 0.25);
  expect(out.every(([lon]) => Math.abs(lon) > 179)).toBe(true);
});
test("the real map keeps every coast and border, with nothing leaping across it", () => {
  for (const coastline of [true, false]) {
    const lines = (w: World) => mesh(w, w.objects.countries, (a, b) => coastline === (a === b)).coordinates;
    const before = lines(world), after = lines(smooth(world, 0.25));
    expect(after.length).toBe(before.length);
    // No false lines: the longest step in either direction is no longer than in the original.
    for (const axis of [0, 1]) {
      const steps = (ls: number[][][]) => ls.flatMap((l) => l.slice(1).map((p, i) => Math.abs(p[axis] - l[i][axis]))).filter((d) => d < 180);
      const sum = (ls: number[][][]) => steps(ls).reduce((a, b) => a + b, 0);
      expect(steps(after).reduce((a, b) => Math.max(a, b))).toBeLessThanOrEqual(steps(before).reduce((a, b) => Math.max(a, b)));
      expect(sum(after)).toBeLessThan(sum(before));
    }
    expect(after.flat(2).every(Number.isFinite)).toBe(true);
  }
});
test("points on a straight run are left out, and corners stay", () => {
  expect(thin([[0, 0], [0.2, 0.001], [0.4, 0], [0.6, 0], [0.6, 0.3], [0.6, 0.6]], 0.01)).toEqual([[0, 0], [0.6, 0], [0.6, 0.6]]);
});
test("a long straight run still follows the curve of the Earth", () => {
  const line = thin(Array.from({ length: 101 }, (_, i): LonLat => [i / 10, 49]), 0.01);
  expect(line.length).toBeLessThan(20);
  expect(line.slice(1).every((p, i) => p[0] - line[i][0] <= 0.8001)).toBe(true);
});
test("a closed line stays closed, and keeps its shape", () => {
  const ring: LonLat[] = [[0, 0], [0.5, 0], [0.5, 0.5], [0, 0.5], [0, 0]];
  expect(thin(ring, 0.01)).toEqual(ring);
});
