// Lines of equal height and depth, from ../data/relief.json (made by scripts/build-relief.py).
import type { LonLat } from "./orbit";

/** Each line is whole hundredths of a degree: the first point, then the step to each next one. */
export interface Relief { land: number[][]; sea: number[][] }

export function points(line: number[]): LonLat[] {
  const out: LonLat[] = [];
  for (let i = 0, lon = 0, lat = 0; i < line.length; i += 2) out.push([(lon += line[i]) / 100, (lat += line[i + 1]) / 100]);
  return out;
}
