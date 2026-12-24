// The two time scales: one the list's rows share, and one for the chart above the time dial.
import type { Item, Level } from "./types";
import { chancesNow, levelOver } from "./view";

const HOUR = 3600_000;
const FIRST = 1.5, LAST = 40 * 24; // hours

/** Where a time ahead sits on the list's scale, from 0 to 1. The next few hours get as much room as the last few weeks. */
export const along = (hours: number) => Math.min(1, Math.log1p(Math.max(0, hours) / FIRST) / Math.log1p(LAST / FIRST));
export const MARKS: [hours: number, label: string][] = [[0, "Now"], [6, "6 h"], [24, "1 d"], [72, "3 d"], [240, "10 d"], [720, "30 d"]];

/** An object's window and likeliest moment on that scale. */
export function reach({ fall }: Item, now: Date): { from: number; to: number; best: number } | null {
  if (!fall) return null;
  const [from, to, best] = [fall.lowAt, fall.highAt, fall.nominalAt].map((t) => along((Date.parse(t) - now.getTime()) / HOUR));
  return { from, to, best };
}

export interface Slot { share: number; level: Level } // share: 1 at the likeliest moment

/** The time from now until the window closes, cut into equal slots: how likely a fall is in each, and the level of the airspace most of those falls are over. */
export function slots({ fall }: Item, now: Date, count: number): Slot[] {
  if (!fall?.path.length) return [];
  const start = now.getTime(), length = Date.parse(fall.highAt) - start;
  const minutes = fall.path.map(([time, , , weight]) => [Date.parse(time), weight]).filter(([ms]) => ms >= start);
  const peak = Math.max(...minutes.map(([, w]) => w));
  const levels = new Map(chancesNow(fall, now).map((c) => [c.id, levelOver(c)]));
  const top = new Map<number, { share: number; level: Level }>(); // by the moment's end
  for (const [until, id, share] of fall.moments) {
    const ms = Date.parse(until);
    if (share > (top.get(ms)?.share ?? 0)) top.set(ms, { share, level: (id && levels.get(id)) || 0 });
  }
  const ends = [...top.keys()].sort((a, b) => a - b);
  let m = 0, e = 0;
  return Array.from({ length: count }, (_, i) => {
    const at = start + ((i + 0.5) / count) * length;
    while (m < minutes.length - 1 && minutes[m + 1][0] <= at) m++;
    while (e < ends.length && ends[e] < at) e++;
    const share = minutes.length && Math.abs(minutes[m][0] - at) < 2 * 60_000 ? minutes[m][1] / peak : 0;
    return { share, level: share ? (top.get(ends[e])?.level ?? 0) : 0 };
  });
}
