// Made-up objects for tests. SL-3's orbit is real, from 22 December 2026.
import type { Fall, Feed, Item, OrbitData } from "@/lib/types";

export const NOW = new Date("2026-12-23T18:00:00Z");
const hours = (h: number) => new Date(NOW.getTime() + h * 3600_000).toISOString();

export const SL3: OrbitData = {
  epoch: "2026-12-22T13:54:36.208800+00:00", meanMotion: 16.21888435, ndot: 0.00905089, ecc: 0.0004253,
  inc: 81.2161, raan: 47.4369, argp: 281.8362, meanAnom: 78.2446,
};

interface Options extends Partial<Omit<Item, "fall">> { inHours?: number; highInHours?: number; marginH?: number; fall?: Partial<Fall> }

export function item({ inHours = 6, marginH = 4, highInHours = inHours + marginH, fall, ...rest }: Options = {}): Item {
  return {
    down: null, pieces: null, norad: 5118, name: "SL-3 R/B", kind: "stage", owner: "CIS", launched: "1971-04-07", rcs: 6.3096, orbit: SL3,
    ...rest,
    fall: {
      nominalAt: hours(inHours), lowAt: hours(highInHours - 2 * marginH), highAt: hours(highInHours), marginH,
      lon: -3.7, lat: 40.4, chances: [], path: [], track: [], moments: [], madeAt: hours(-1), outdated: false, ...fall,
    },
  };
}

export const iss: Item = {
  norad: 25544, name: "ISS (ZARYA)", kind: "iss", owner: "ISS", launched: "1998-11-20", rcs: 399, fall: null, down: null, pieces: null,
  orbit: { epoch: "2026-12-23T12:00:00Z", meanMotion: 15.498, ndot: 0.0001, ecc: 0.0005, inc: 51.63, raan: 100, argp: 50, meanAnom: 310 },
};

export const starlink: Item = {
  norad: 44748, name: "STARLINK-1043", kind: "burns_up", owner: "US", launched: "2019-11-11", rcs: null, fall: null, down: null, pieces: null,
  orbit: { epoch: "2026-12-23T12:00:00Z", meanMotion: 16.1, ndot: 0.004, ecc: 0.0003, inc: 53.03, raan: 20, argp: 90, meanAnom: 200 },
};

export const feed = (items: Item[], over: Partial<Feed> = {}): Feed => ({ items, updatedAt: hours(-1), stale: false, leftOut: 0, ...over });
