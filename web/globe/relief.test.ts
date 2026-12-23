import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { type Relief, points } from "./relief";

test("a line is unpacked from its first point and the steps after it", () => {
  expect(points([-1050, 2000, 25, -10, 5, 0])).toEqual([[-10.5, 20], [-10.25, 19.9], [-10.2, 19.9]]);
});
test("the height lines are on the Earth, and none leaps across it", () => {
  const relief: Relief = JSON.parse(readFileSync(new URL("../../data/relief.json", import.meta.url), "utf8"));
  for (const lines of [relief.land, relief.sea]) {
    expect(lines.length).toBeGreaterThan(50);
    for (const line of lines.map(points)) {
      expect(line.every(([lon, lat]) => Math.abs(lon) <= 180 && Math.abs(lat) <= 86)).toBe(true);
      expect(line.slice(1).every((p, i) => Math.abs(p[1] - line[i][1]) < 5 && Math.abs(p[0] - line[i][0]) < 30)).toBe(true);
    }
  }
});
test("land lines are on land and sea lines at sea", () => {
  const relief: Relief = JSON.parse(readFileSync(new URL("../../data/relief.json", import.meta.url), "utf8"));
  const near = (lines: number[][], lon: number, lat: number) => lines.flatMap(points).some(([x, y]) => Math.hypot(x - lon, y - lat) < 3);
  expect(near(relief.land, 87, 28)).toBe(true); // the Himalaya
  expect(near(relief.sea, 87, 28)).toBe(false);
  expect(near(relief.sea, -30, 30)).toBe(true); // the Mid-Atlantic
  expect(near(relief.land, -30, 30)).toBe(false);
});
