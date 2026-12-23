import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { HUGE, earthShare } from "./places";

const { features } = JSON.parse(readFileSync(new URL("../../data/airspaces.geojson", import.meta.url), "utf8"));
const areas = new Map<string, number>(features.map((f: { properties: { id: string; area_km2: number } }) => [f.properties.id, f.properties.area_km2 / 1e6]));

test("every airspace over 5 million km² says where it really is", () => {
  expect(Object.keys(HUGE).sort()).toEqual([...areas].filter(([, a]) => a >= 5).map(([id]) => id).sort());
});

test("their sizes match the map", () => {
  expect(Object.entries(HUGE).map(([id, { area }]) => [id, area])).toEqual(Object.keys(HUGE).map((id) => [id, Math.round(areas.get(id)!)]));
});

test("share of the Earth's surface", () => {
  expect([47, 5].map(earthShare)).toEqual([9, 1]);
});
