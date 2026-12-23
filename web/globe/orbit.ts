// Where an object is, from its published orbit. The same orbit maths as predictor/src/reentry/decay.py.
import type { OrbitData } from "@/lib/types";

const RAD = Math.PI / 180;
const MU = 398600.4418; // km3/s2
export const EARTH_RADIUS = 6378.137; // km
const J2 = 1.08263e-3;
const DAY = 86400_000;
const J2000 = Date.UTC(2000, 0, 1, 12);

export type LonLat = [lon: number, lat: number];
export type Vec = [x: number, y: number, z: number];

/** Unit vector for a place, with y pointing north. */
export const vec = (lon: number, lat: number): Vec => [
  Math.cos(lat * RAD) * Math.sin(lon * RAD), Math.sin(lat * RAD), Math.cos(lat * RAD) * Math.cos(lon * RAD),
];

const clamp = (x: number) => Math.max(-1, Math.min(1, x));

/** Degrees of arc between two places. */
export function apart(a: LonLat, b: LonLat): number {
  const p = vec(...a), q = vec(...b);
  return Math.acos(clamp(p[0] * q[0] + p[1] * q[1] + p[2] * q[2])) / RAD;
}

/** The place a fraction k of the way from a to b, for places a short hop apart. */
export function between(a: LonLat, b: LonLat, k: number): LonLat {
  const p = vec(...a), q = vec(...b);
  const [x, y, z] = p.map((v, i) => v + (q[i] - v) * k);
  return [Math.atan2(x, z) / RAD, Math.asin(clamp(y / Math.hypot(x, y, z))) / RAD];
}

const lapsPerDay = (o: OrbitData, days: number) => o.meanMotion + 2 * o.ndot * days;
const radiusFor = (laps: number) => Math.cbrt(MU / ((laps * 2 * Math.PI) / 86400) ** 2);
const daysSince = (o: OrbitData, at: Date) => (at.getTime() - Date.parse(o.epoch)) / DAY;

/** Mean anomaly in radians: how far round the orbit it would be at a steady speed. */
const meanAt = (o: OrbitData, days: number) => (o.meanAnom + 360 * (o.meanMotion * days + o.ndot * days * days)) * RAD;

/** The angle used to place a body on a stretched orbit (Kepler's equation). */
function eccentric(mean: number, ecc: number): number {
  let e = mean;
  for (let i = 0; i < 5; i++) e = mean + ecc * Math.sin(e);
  return e;
}

/** Half the orbit's long axis and the distance from Earth's centre, in km. */
function sizes(o: OrbitData, at: Date): [a: number, r: number] {
  const days = daysSince(o, at);
  const a = radiusFor(lapsPerDay(o, days));
  return [a, a * (1 - o.ecc * Math.cos(eccentric(meanAt(o, days), o.ecc)))];
}

export const periodMs = (o: OrbitData) => DAY / o.meanMotion;
export const heightAt = (o: OrbitData, at: Date) => sizes(o, at)[1] - EARTH_RADIUS;
/** Kilometres per second. */
export function speedAt(o: OrbitData, at: Date): number {
  const [a, r] = sizes(o, at);
  return Math.sqrt(MU * (2 / r - 1 / a));
}

export function positionAt(o: OrbitData, at: Date): LonLat {
  const days = daysSince(o, at);
  const inc = o.inc * RAD, cos = Math.cos(inc);
  const e = eccentric(meanAt(o, days), o.ecc);
  const angle = e + 2 * Math.atan2(o.ecc * Math.sin(e), 1 + Math.sqrt(1 - o.ecc ** 2) - o.ecc * Math.cos(e));
  // Earth's bulge turns the orbit within its plane, and swings the plane itself.
  const bulge = 0.75 * J2 * o.meanMotion * 360 * (EARTH_RADIUS / (radiusFor(o.meanMotion) * (1 - o.ecc ** 2))) ** 2 * days;
  const u = (o.argp + bulge * (5 * cos * cos - 1)) * RAD + angle;
  const sidereal = 280.46061837 + 360.98564736629 * ((at.getTime() - J2000) / DAY);
  const lon = Math.atan2(cos * Math.sin(u), Math.cos(u)) / RAD + o.raan - 2 * bulge * cos - sidereal;
  return [((((lon + 180) % 360) + 360) % 360) - 180, Math.asin(Math.sin(inc) * Math.sin(u)) / RAD];
}
