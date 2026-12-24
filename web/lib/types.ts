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

/** When and where Space-Track says it fell, give or take some minutes. */
export interface FallReport { at: string; windowMin: number; lon: number; lat: number }

export interface Item {
  norad: number; name: string; kind: Kind; owner: string | null; launched: string | null;
  rcs: number | null; // radar size, square metres
  orbit: OrbitData;
  fall: Fall | null; // null for the ISS and Starlinks. Once down: the last prediction made before the fall
  down: { report: FallReport | null } | null; // set once it is reported to have fallen; no report if its details may not be shown
}

export interface Feed { items: Item[]; updatedAt: string | null; stale: boolean; leftOut: number } // leftOut: tracked objects the last run could not predict
