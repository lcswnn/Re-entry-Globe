import { expect, test } from "vitest";
import atlas from "world-atlas/countries-50m.json";
import { land } from "./land";
import type { LonLat } from "./orbit";
import { vec } from "./orbit";
import { type World, smooth } from "./smooth";

const triangles = land(smooth(atlas as unknown as World, 0.35));
const side = (a: LonLat, b: LonLat, [x, y]: LonLat) => (b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]);
/** How many triangles cover a place. Longitudes can run on past 180°. */
const cover = ([lon, lat]: LonLat) => triangles.filter(([a, b, c]) => [lon - 360, lon, lon + 360].some((x) => {
  const s = [side(a, b, [x, lat]), side(b, c, [x, lat]), side(c, a, [x, lat])];
  return s.every((v) => v > 0) || s.every((v) => v < 0);
})).length;

test("land is filled and the sea is not", () => {
  for (const spot of [[2.1, 47.3], [-100.3, 40.2], [134.2, -25.3], [25.1, 1.2], [-42.3, 72.1]] as LonLat[]) expect(cover(spot)).toBe(1);
  for (const spot of [[-30.2, 30.1], [-150.3, 0.2], [80.1, -30.2], [0.3, 88.1], [51.1, 41.8]] as LonLat[]) expect(cover(spot)).toBe(0); // the last is the Caspian Sea
});
test("a country inside another is filled once", () => {
  expect(cover([28.3, -29.6])).toBe(1); // Lesotho
});
test("land across the date line is filled on both sides, and nothing smears around the Earth", () => {
  for (const spot of [[178.1, 67.2], [-176.2, 66.4]] as LonLat[]) expect(cover(spot)).toBe(1);
  for (const spot of [[-30.3, 67.2], [0.2, 66.8]] as LonLat[]) expect(cover(spot)).toBe(0);
});
test("Antarctica is filled all the way to the pole", () => {
  for (const lon of [-179.3, -90.2, 0.4, 90.3, 179.2]) for (const lat of [-86.3, -89.7]) expect(cover([lon, lat])).toBe(1);
});
test("every triangle faces outwards, or it would not be drawn", () => {
  expect(triangles.every(([a, b, c]) => side(a, b, c) > 0)).toBe(true);
});
test("every triangle is small enough to follow the curve of the Earth", () => {
  for (const t of triangles) {
    const [x, y, z] = [0, 1, 2].map((i) => t.reduce((n, p) => n + vec(...p)[i], 0) / 3);
    expect(Math.hypot(x, y, z)).toBeGreaterThan(0.998); // the sea lies at 0.997
  }
});
test("there are few enough to draw without a graphics chip", () => {
  expect(triangles.length).toBeLessThan(90_000);
});
