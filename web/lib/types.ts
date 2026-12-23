export type Kind = "stage" | "satellite" | "burns_up" | "iss";
export type Level = 0 | 1 | 2;

export interface Chance { id: string; name: string; p: number }

/** Angles in degrees. meanMotion is laps per day; ndot is half its true rate of change, as published. */
export interface OrbitData {
  epoch: string; meanMotion: number; ndot: number; ecc: number; inc: number; raan: number; argp: number; meanAnom: number;
}

export interface Fall {
  nominalAt: string; lowAt: string; highAt: string; marginH: number;
  lon: number; lat: number;
  chances: Chance[]; // highest first
  path: [time: string, lon: number, lat: number, weight: number][];
  track: [time: string, lon: number, lat: number, altKm: number][];
  /** The share of falls over each airspace (null for none) in the 10 minutes ending at that time. */
  moments: [time: string, airspace: string | null, share: number][];
  madeAt: string;
  outdated: boolean; // the newest orbit could not be used, so this could not be renewed
}

export interface Item {
  norad: number; name: string; kind: Kind; owner: string | null; launched: string | null;
  rcs: number | null; // radar size, square metres
  orbit: OrbitData;
  fall: Fall | null; // null for the ISS and Starlinks
}

export interface Feed { items: Item[]; updatedAt: string | null; stale: boolean; leftOut: number } // leftOut: tracked objects the last run could not predict
