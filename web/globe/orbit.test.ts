import { expect, test } from "vitest";
import { SL3 } from "@/test/items";
import { apart, heightAt, periodMs, positionAt } from "./orbit";

const epoch = Date.parse(SL3.epoch);
const RAD = Math.PI / 180;

test("at its epoch, latitude follows from the orbit's angles", () => {
  const u = (SL3.argp + SL3.meanAnom) * RAD;
  const [, lat] = positionAt(SL3, new Date(epoch));
  expect(lat).toBeCloseTo(Math.asin(Math.sin(SL3.inc * RAD) * Math.sin(u)) / RAD, 5);
});

test("latitude never exceeds the inclination", () => {
  for (let m = 0; m < 3000; m += 7) expect(Math.abs(positionAt(SL3, new Date(epoch + m * 60000))[1])).toBeLessThanOrEqual(SL3.inc + 1e-9);
});

test("one lap later the path has moved west by 21 to 24 degrees", () => {
  const [a] = positionAt(SL3, new Date(epoch));
  const [b] = positionAt(SL3, new Date(epoch + periodMs(SL3)));
  const west = (((a - b) % 360) + 360) % 360;
  expect(west).toBeGreaterThan(21);
  expect(west).toBeLessThan(24);
});

// Places computed by the Python predictor for the same orbit.
test.each([
  [0, 107.66145, 0.07985], [1, -70.51033, -62.05934], [2, -114.13643, 52.43666],
])("agrees with the predictor after %i hours", (h, lon, lat) => {
  expect(apart(positionAt(SL3, new Date(epoch + h * 3600_000)), [lon, lat])).toBeLessThan(0.2);
});

test("stays close to the predictor two days on", () => {
  expect(apart(positionAt(SL3, new Date(epoch + 45 * 3600_000)), [-34.8198, 19.13159])).toBeLessThan(6);
});

test("height comes down over time", () => {
  expect(heightAt(SL3, new Date(epoch))).toBeCloseTo(214.4, 0);
  expect(heightAt(SL3, new Date(epoch + 86400_000))).toBeLessThan(212);
});
