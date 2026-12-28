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

/** When and where a source says it fell. Space-Track gives a margin in minutes. GCAT gives none, and often no place. */
export interface FallReport { at: string; windowMin: number | null; spot: [lon: number, lat: number] | null; source: "Space-Track" | "GCAT" }

/** Our guess at whether pieces reach the ground, and what it rests on. found: pieces of the same kind of stage. */
export interface Pieces { chance: "unlikely" | "possible" | "likely"; massKg: number | null; found: { where: string; year: number; sure: boolean } | null }

export interface Item {
  norad: number; name: string; kind: Kind; owner: string | null; launched: string | null;
  rcs: number | null; // radar size, square metres
  orbit: OrbitData;
  fall: Fall | null; // null for the ISS and Starlinks. Once down: the last prediction known to be made before the fall
  /** Set once a report or the catalogue says it has fallen. day: the catalogue's, in UTC. No report if its details may not be shown. */
  down: { report: FallReport | null; day: string | null } | null;
  pieces: Pieces | null; // null for the ISS and Starlinks, and until the predictor has judged it
}

export interface Feed { items: Item[]; updatedAt: string | null; stale: boolean; leftOut: number } // leftOut: tracked objects the last run could not predict
