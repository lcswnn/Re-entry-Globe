// Turns an item into what the globe draws: where it is at any moment, and the scene around it when selected.
import type { Item, Level } from "@/lib/types";
import { chancesNow, levelOf, stage } from "@/lib/view";
import { type LonLat, between, periodMs, positionAt } from "./orbit";

const MINUTE = 60_000;
const FINAL_LAP = 88 * MINUTE;
const DOT_GAP = 13_200; // milliseconds between dots on a path
export const DESCENT = 14 * MINUTE; // how long the drawn drop to the ground takes

export interface Body {
  id: string;
  name: string;
  shape: "stage" | "satellite" | "iss";
  at(ms: number): LonLat;
  landsAt: number | null; // when it reaches the ground, if that is being drawn
}

export interface Dot { lon: number; lat: number; height: number } // height: 1 in orbit, 0 on the ground
export interface Glow { lon: number; lat: number; weight: number } // weight: 1 where a fall is likeliest
export interface Scene { dots: Dot[]; ribbon: Glow[]; lit: { id: string; level: Level }[]; pulse: LonLat | null }

/** Reads a place off time-ordered [time, lon, lat] rows, staying at either end beyond them. */
export function follow(rows: [string, number, number, number][]) {
  const times = rows.map((r) => Date.parse(r[0]));
  return (ms: number): LonLat => {
    const i = times.findIndex((t) => t > ms);
    const spot = (n: number): LonLat => [rows[n][1], rows[n][2]];
    if (i === 0) return spot(0);
    if (i < 0) return spot(rows.length - 1);
    return between(spot(i - 1), spot(i), (ms - times[i - 1]) / (times[i] - times[i - 1]));
  };
}

export function bodyOf(item: Item, now: Date): Body {
  const { fall } = item;
  const base = { id: String(item.norad), name: item.name, shape: item.kind === "burns_up" ? "satellite" : item.kind } as const;
  const orbiting = (ms: number) => positionAt(item.orbit, new Date(ms));
  if (!fall) return { ...base, at: orbiting, landsAt: null };
  if (stage(item, now) === "overdue") {
    const spot: LonLat = [fall.lon, fall.lat];
    return { ...base, at: () => spot, landsAt: null };
  }
  const landsAt = Date.parse(fall.nominalAt);
  if (!fall.track.length || landsAt <= now.getTime()) return { ...base, at: orbiting, landsAt: null };
  return { ...base, at: follow(fall.track), landsAt };
}

/** Where the time dial ends: the most likely fall, or one lap for an object with no fall to show. */
export function dialEnd(item: Item, now: Date): number {
  const s = stage(item, now);
  if (s === "located") return Date.parse(item.fall!.nominalAt);
  return s === "overdue" || s === "passed" ? now.getTime() : now.getTime() + periodMs(item.orbit);
}

/** Dots along a path. With landsAt, the path comes down to the ground there. */
export function dotted(at: (ms: number) => LonLat, from: number, to: number, landsAt: number | null = null): Dot[] {
  const count = Math.max(1, Math.ceil((to - from) / DOT_GAP));
  return Array.from({ length: count + 1 }, (_, i) => {
    const ms = from + ((to - from) * i) / count;
    const [lon, lat] = at(ms);
    const left = landsAt === null ? 1 : Math.min(1, Math.max(0, (landsAt - ms) / DESCENT));
    return { lon, lat, height: Math.sin((left * Math.PI) / 2) };
  });
}

const NOTHING: Scene = { dots: [], ribbon: [], lit: [], pulse: null };

export function scene(item: Item, now: Date): Scene {
  const { fall } = item;
  const s = stage(item, now);
  if (!fall || s === "too_early") {
    const at = (ms: number) => positionAt(item.orbit, new Date(ms));
    return { ...NOTHING, dots: dotted(at, now.getTime(), now.getTime() + periodMs(item.orbit)) };
  }
  if (!fall.track.length) return NOTHING;

  const lands = Date.parse(fall.nominalAt);
  const lap = (ms: number) => positionAt(item.orbit, new Date(ms));
  const placed: Scene = s === "passed" ? { ...NOTHING, dots: dotted(lap, now.getTime(), now.getTime() + periodMs(item.orbit)) } : {
    ...NOTHING,
    dots: dotted(follow(fall.track), Math.max(Date.parse(fall.track[0][0]), lands - FINAL_LAP), lands, lands),
    pulse: [fall.lon, fall.lat],
  };
  if (s === "overdue") return placed;

  const ahead = fall.path.filter(([time]) => Date.parse(time) >= now.getTime());
  const peak = Math.max(...ahead.map((p) => p[3]));
  const FILL = 4; // extra points between minutes, so the ribbon bends smoothly
  const ribbon = ahead.flatMap(([, lon, lat, w], i): Glow[] => {
    const next = ahead[i + 1];
    if (!next) return [{ lon, lat, weight: w / peak }];
    return Array.from({ length: FILL }, (_, k) => {
      const [x, y] = between([lon, lat], [next[1], next[2]], k / FILL);
      return { lon: x, lat: y, weight: (w + (next[3] - w) * (k / FILL)) / peak };
    });
  });
  if (s === "passed") return { ...placed, ribbon };
  const lit = chancesNow(fall, now).map((c) => ({ id: c.id, level: levelOf(c.p) })).filter((c) => c.level > 0);
  return { ...placed, ribbon, lit };
}
