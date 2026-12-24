import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { Airspaces, levelsAlong } from "./airspaces";

const air = new Airspaces(JSON.parse(readFileSync(new URL("../../data/airspaces.geojson", import.meta.url), "utf8")));

test("finds the airspace over a place", () => {
  expect(air.at(-3.7, 40.4)).toBe("LECM"); // Madrid
  expect(air.at(-150, 30)).toBe("KZAK"); // the North Pacific
});
test("a region split by the date line is found on both sides", () => {
  expect(air.at(179, -18)).toBe(air.at(-179.5, -18));
  expect(air.at(179, -18)).not.toBeNull();
});
test("where airspaces overlap, the smallest counts", () => {
  const box = (id: string, half: number) => ({ properties: { id, area_km2: half }, geometry: { coordinates: [[[[-half, -half], [half, -half], [half, half], [-half, half], [-half, -half]]]] } });
  const nested = new Airspaces({ features: [box("BIG", 20), box("SMALL", 5)] });
  expect([nested.at(0, 0), nested.at(10, 0), nested.at(30, 0)]).toEqual(["SMALL", "BIG", null]);
});

test("a path has a level only where it runs over an airspace at one", () => {
  // Along 30° north over the North Pacific, then on into airspaces that are not at a level.
  const path = Array.from({ length: 80 }, (_, i) => ({ lon: -170 + i, lat: 30, weight: 1 }));
  const levels = levelsAlong(path, [{ id: "KZAK", level: 1 }], air);
  expect(levels.slice(0, 30).every((l) => l === 1)).toBe(true);
  expect(levels.slice(-20).every((l) => l === 0)).toBe(true);
  expect(levelsAlong(path, [], air).every((l) => l === 0)).toBe(true);
});
