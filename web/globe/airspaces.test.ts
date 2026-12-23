import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { Airspaces } from "./airspaces";

const air = new Airspaces(JSON.parse(readFileSync(new URL("../../data/airspaces.geojson", import.meta.url), "utf8")));

test("dots fill the airspace and nothing else", () => {
  const madrid = air.dots("LECM");
  expect(madrid.length).toBeGreaterThan(50);
  for (const [lon, lat] of madrid) {
    expect(lon).toBeGreaterThan(-14); expect(lon).toBeLessThan(2);
    expect(lat).toBeGreaterThan(35); expect(lat).toBeLessThan(46);
  }
});
test("a region split by the date line gets dots on both sides", () => {
  const fiji = air.dots("NFFJ").map(([lon]) => lon);
  expect(Math.min(...fiji)).toBeLessThan(-170);
  expect(Math.max(...fiji)).toBeGreaterThan(170);
});
test("an unknown region has no dots", () => expect(air.dots("NOPE")).toEqual([]));
