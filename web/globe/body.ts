// Turns an item into what the globe draws: where it is at any moment, and the scene around it when selected.
import type { Fall, Item, Level, OrbitData } from "@/lib/types";
import { PLACEABLE_MARGIN_H, chancesNow, headline, isPast, levelOver, stage } from "@/lib/view";
import { EARTH_RADIUS, type LonLat, apart, between, heightAt, periodMs, positionAt } from "./orbit";
import { type Look, lookOf } from "./parts";

const MINUTE = 60_000;
const FINAL_LAP = 88 * MINUTE;
const DOT_GAP = 4_400; // milliseconds between dots on a path
const DESCENT = 14 * MINUTE; // how long the drawn drop to the ground takes
const BREAKUP_KM = 80; // where the predictor counts a fall

/** Where something is at any moment: the place below it, and its true height in Earth radii. */
export interface Course { at(ms: number): LonLat; height(ms: number): number }
export interface Body extends Course {
  id: string;
  name: string;
  look: Look; // what it is drawn as
  landsAt: number | null; // when it reaches the ground, if that is being drawn
  level?: Level; // colours its star
}

export interface Dot { lon: number; lat: number; height: number } // height in Earth radii
export interface Glow { lon: number; lat: number; weight: number } // weight: 1 where a fall is likeliest
/** ribbon: everywhere it could come down. likeliest: the lap of it around the likeliest moment. laps: how many laps the ribbon makes. pulse: where it is likeliest to fall, or fell. guess: for a past fall, where we had said. */
export interface Scene { dots: Dot[]; ribbon: Glow[]; likeliest: Glow[]; laps: number; lit: { id: string; level: Level }[]; pulse: LonLat | null; guess: LonLat | null }

/** The course through time-ordered [time, lon, lat, km up] rows, staying at either end beyond them, and down to the ground at landsAt. */
export function follow(rows: Fall["track"], landsAt: number): Course {
  const times = rows.map((r) => Date.parse(r[0]));
  const read = <T,>(ms: number, value: (row: Fall["track"][number]) => T, mix: (a: T, b: T, k: number) => T): T => {
    const i = times.findIndex((t) => t > ms);
    if (i === 0) return value(rows[0]);
    if (i < 0) return value(rows[rows.length - 1]);
    return mix(value(rows[i - 1]), value(rows[i]), (ms - times[i - 1]) / (times[i] - times[i - 1]));
  };
  return {
    at: (ms) => read<LonLat>(ms, (r) => [r[1], r[2]], between),
    height: (ms) => {
      const left = Math.min(1, Math.max(0, (landsAt - ms) / DESCENT));
      return (read(ms, (r) => r[3], (a, b, k) => a + (b - a) * k) / EARTH_RADIUS) * Math.sin((left * Math.PI) / 2);
    },
  };
}

const inOrbit = (o: OrbitData): Course => ({
  at: (ms) => positionAt(o, new Date(ms)),
  height: (ms) => Math.max(BREAKUP_KM, heightAt(o, new Date(ms))) / EARTH_RADIUS,
});

export function bodyOf(item: Item, now: Date): Body {
  const { fall } = item;
  const base = { id: String(item.norad), name: item.name, look: lookOf(item.kind, item.name) };
  const orbiting = inOrbit(item.orbit);
  if (!fall) return { ...base, ...orbiting, landsAt: null };
  if (stage(item, now) === "overdue") {
    const spot: LonLat = [fall.lon, fall.lat];
    return { ...base, at: () => spot, height: () => BREAKUP_KM / EARTH_RADIUS, landsAt: null };
  }
  const landsAt = Date.parse(fall.nominalAt);
  if (!fall.track.length || landsAt <= now.getTime()) return { ...base, ...orbiting, landsAt: null };
  const top = stage(item, now) === "located" ? headline(chancesNow(fall, now)) : undefined;
  return { ...base, ...follow(fall.track, landsAt), landsAt, level: top ? levelOver(top) : 0 };
}

/** Where the time dial ends: the most likely fall, or one lap for an object with no fall to show. */
export function dialEnd(item: Item, now: Date): number {
  const s = stage(item, now);
  if (s === "located") return Date.parse(item.fall!.nominalAt);
  return s === "overdue" || s === "passed" || isPast(item, now) ? now.getTime() : now.getTime() + periodMs(item.orbit);
}

/** Dots along a course. */
export function dotted(course: Course, from: number, to: number): Dot[] {
  const count = Math.max(1, Math.ceil((to - from) / DOT_GAP));
  return Array.from({ length: count + 1 }, (_, i) => {
    const ms = from + ((to - from) * i) / count;
    const [lon, lat] = course.at(ms);
    return { lon, lat, height: course.height(ms) };
  });
}

/** One lap from now, along its orbit. */
export const lap = (item: Item, now: Date) => dotted(inOrbit(item.orbit), now.getTime(), now.getTime() + periodMs(item.orbit));

const NOTHING: Scene = { dots: [], ribbon: [], likeliest: [], laps: 0, lit: [], pulse: null, guess: null };

/** Where our prediction said it was likeliest to fall, if it was narrow enough to say. */
export const guessSpot = ({ fall }: Item): LonLat | null => (fall && fall.marginH <= PLACEABLE_MARGIN_H ? [fall.lon, fall.lat] : null);

/** The place to look down on to see every mark of a past fall. If they are too far apart for one view, where it fell. */
export function overlook({ pulse, guess }: Pick<Scene, "pulse" | "guess">): LonLat | null {
  if (!pulse || !guess) return pulse ?? guess;
  return apart(pulse, guess) < 130 ? between(pulse, guess, 0.5) : pulse;
}

export function scene(item: Item, now: Date): Scene {
  const { fall } = item;
  const s = stage(item, now);
  if (isPast(item, now)) {
    const report = item.down?.report;
    return { ...NOTHING, pulse: report ? [report.lon, report.lat] : null, guess: guessSpot(item) };
  }
  if (!fall || s === "too_early") return { ...NOTHING, dots: lap(item, now) };
  if (!fall.track.length) return NOTHING;

  const lands = Date.parse(fall.nominalAt);
  const placed: Scene = s === "passed" ? { ...NOTHING, dots: lap(item, now) } : {
    ...NOTHING,
    dots: dotted(follow(fall.track, lands), Math.max(Date.parse(fall.track[0][0]), lands - FINAL_LAP), lands),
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
  const lit = chancesNow(fall, now).map((c) => ({ id: c.id, level: levelOver(c) })).filter((c) => c.level > 0);
  const period = periodMs(item.orbit);
  const start = Date.parse(ahead[0]?.[0] ?? fall.nominalAt);
  const minute = (ms: number) => Math.max(0, Math.round(((ms - start) / MINUTE) * FILL));
  return {
    ...placed, ribbon, lit,
    likeliest: ribbon.slice(minute(lands - period / 2), minute(lands + period / 2) + 1),
    laps: Math.ceil((Date.parse(fall.highAt) - start) / period),
  };
}
