import { expect, test } from "vitest";
import { SL3 } from "@/test/items";
import { apart, heightAt, periodMs, positionAt, speedAt } from "./orbit";

const epoch = Date.parse(SL3.epoch);
const RAD = Math.PI / 180;

test("at its epoch, latitude follows from the orbit's angles", () => {
  const m = SL3.meanAnom * RAD;
  const u = SL3.argp * RAD + m + 2 * SL3.ecc * Math.sin(m); // the true angle, for a slightly stretched orbit
  const [, lat] = positionAt(SL3, new Date(epoch));
  expect(lat).toBeCloseTo(Math.asin(Math.sin(SL3.inc * RAD) * Math.sin(u)) / RAD, 3);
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
  [0, 107.66874, 0.12701, 213.9], [1, -70.6441, -61.87637, 212.0], [2, -114.28002, 52.77231, 216.5],
])("agrees with the predictor after %i hours", (h, lon, lat, km) => {
  const at = new Date(epoch + h * 3600_000);
  expect(apart(positionAt(SL3, at), [lon, lat])).toBeLessThan(0.05);
  expect(Math.abs(heightAt(SL3, at) - km)).toBeLessThan(0.5);
});

const STRETCHED = { ...SL3, ecc: 0.02, meanMotion: 15.96, ndot: 0.004 };
test.each([
  [0, 108.00595, 2.30806, 260.9], [1, -73.80267, -56.77243, 188.1], [2, -118.53501, 60.71495, 412.7],
])("agrees with the predictor on a stretched orbit after %i hours", (h, lon, lat, km) => {
  const at = new Date(epoch + h * 3600_000);
  expect(apart(positionAt(STRETCHED, at), [lon, lat])).toBeLessThan(0.2);
  expect(Math.abs(heightAt(STRETCHED, at) - km)).toBeLessThan(1);
});

test("a stretched orbit is fastest at its low point", () => {
  const low = new Date(epoch + ((360 - STRETCHED.meanAnom) / 360) * periodMs(STRETCHED));
  const high = new Date(low.getTime() + periodMs(STRETCHED) / 2);
  expect(speedAt(STRETCHED, low)).toBeCloseTo(7.89, 1);
  expect(speedAt(STRETCHED, high)).toBeCloseTo(7.58, 1);
});

test("stays close to the predictor two days on", () => {
  expect(apart(positionAt(SL3, new Date(epoch + 45 * 3600_000)), [-36.15284, 26.43395])).toBeLessThan(6);
});

test("height comes down over time", () => {
  const round = { ...SL3, ecc: 0 };
  expect(heightAt(round, new Date(epoch))).toBeCloseTo(214.4, 0);
  expect(heightAt(round, new Date(epoch + 86400_000))).toBeLessThan(212);
});
