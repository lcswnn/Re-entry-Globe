// The wording rules: how predictions are put into words and levels.
import { chanceFromSize } from "./places";
import type { Chance, Fall, FallReport, Item, Level } from "./types";

export const WATCH = 0.01;
export const ACT = 0.05;
export const SIZE_FACTOR = 5; // how far above its size alone a red-orange airspace must be. This only matters above 1% of the Earth.
export const PLACEABLE_MARGIN_H = 12;
export const RUNS = 4000; // simulated falls behind each prediction

export const LEVEL_WORDS = ["Below 1%", "Watch level", "High level"] as const;
export const ADVICE = "Educational estimate. Not aviation advice.";

const HOUR = 3600_000;

export const levelOf = (p: number): Level => (p >= ACT ? 2 : p >= WATCH ? 1 : 0);
/** An airspace's level. A huge one gets a big chance from its size alone, so it needs more than that for the top level. */
export const levelOver = ({ id, p }: Pick<Chance, "id" | "p">): Level =>
  levelOf(p) === 2 && p < SIZE_FACTOR * chanceFromSize(id) ? 1 : levelOf(p);

/** The airspace to name first: the highest level, then the likeliest. */
export const headline = (chances: Chance[]): Chance | undefined =>
  chances.toSorted((a, b) => levelOver(b) - levelOver(a) || b.p - a.p)[0];

export type Stage = "no_prediction" | "too_early" | "located" | "passed" | "overdue" | "fallen";

export function stage({ fall, down }: Item, now: Date): Stage {
  if (down) return "fallen";
  if (!fall) return "no_prediction";
  if (now.getTime() > Date.parse(fall.highAt)) return "overdue";
  if (fall.marginH > PLACEABLE_MARGIN_H) return "too_early";
  return now.getTime() >= Date.parse(fall.nominalAt) ? "passed" : "located";
}

/** The chance over each airspace, highest first, counting only falls whose time has not passed. */
export function chancesNow(fall: Fall, now: Date): Chance[] {
  const left = fall.moments.filter(([until]) => Date.parse(until) > now.getTime());
  const total = left.reduce((sum, [, , share]) => sum + share, 0);
  if (!total) return fall.chances;
  const over = new Map<string | null, number>();
  for (const [, id, share] of left) over.set(id, (over.get(id) ?? 0) + share / total);
  return fall.chances.flatMap((c) => (over.has(c.id) ? [{ ...c, p: over.get(c.id)! }] : [])).sort((a, b) => b.p - a.p);
}

export const MOST_SURE = 0.9; // the odd orbit is badly behaved, so on past falls anything surer was wrong too often
const WINDOW_SIGMAS = 1.96; // the window holds the middle 95% of the falls

/** The share of a bell curve below z, to within 0.0002. */
const below = (z: number) => 1 / (1 + Math.exp(-1.5976 * z - 0.07056 * z ** 3));

/** The chance that it has already fallen, though no report has come: the share of the model's falls that are before now. */
export function downChance({ orbit, fall, down }: Item, now: Date): number {
  const since = (ms: number) => ms - Date.parse(orbit.epoch);
  if (!fall || down || since(now.getTime()) <= 0) return 0;
  const [low, best, high] = [fall.lowAt, fall.nominalAt, fall.highAt].map((t) => since(Date.parse(t)));
  const sigma = Math.log(high / low) / (2 * WINDOW_SIGMAS);
  return Math.min(MOST_SURE, below(Math.log(since(now.getTime()) / best) / sigma));
}
/** To the nearest 5%, which is as fine as past falls can vouch for. */
export const downWords = (p: number) => `about ${Math.round(p * 20) * 5}% likely`;

const trim = (n: number) => String(+n.toFixed(1));

/** A length of time, given in hours. */
export function span(h: number): string {
  if (h < 1.5) return `${Math.max(1, Math.round(h * 60))} min`;
  return h < 36 ? `${trim(h)} hours` : `${trim(h / 24)} days`;
}

const capital = (s: string) => s[0].toUpperCase() + s.slice(1);

/** When it falls, and the margin if there is one. */
export function countdown(item: Item, now: Date): [when: string, margin?: string] {
  if (item.kind === "iss") return ["Not falling"];
  if (item.down) return [item.down.report ? `Fell ${utc(item.down.report.at)}` : "Reported to have fallen"];
  if (!item.fall) return ["Designed to burn up"];
  if (stage(item, now) === "overdue") return ["Expected to have fallen. Waiting for confirmation."];
  const left = (Date.parse(item.fall.nominalAt) - now.getTime()) / HOUR;
  if (left <= 0) return [`${capital(downWords(downChance(item, now)))} to be down already`];
  return [`In ${span(left)}`, `± ${span(item.fall.marginH)}`];
}
export const timing = (item: Item, now: Date) => countdown(item, now).join(", ");

/** How far off a prediction was, and whether its window held the true time. */
export function verdict(fall: Fall, { at }: FallReport): { missedBy: string; held: boolean } {
  const fell = Date.parse(at), late = (Date.parse(fall.nominalAt) - fell) / HOUR;
  return {
    missedBy: Math.abs(late) * 60 < 1 ? "Under a minute" : `${span(Math.abs(late))} too ${late > 0 ? "late" : "early"}`,
    held: Date.parse(fall.lowAt) <= fell && fell <= Date.parse(fall.highAt),
  };
}

/** Rounded down, so a figure never reads as a higher level than it is. */
export function oneDecimalPct(p: number): string {
  return p < 0.001 ? "<0.1%" : `${(Math.floor(p * 1000 + 1e-9) / 10).toFixed(1)}%`;
}

export function utc(when: string | number): string {
  const d = new Date(when);
  const day = d.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
  return `${day}, ${d.toISOString().slice(11, 16)} UTC`;
}

export const place = (lon: number, lat: number) =>
  `${Math.abs(lat).toFixed(1)}° ${lat < 0 ? "S" : "N"}, ${Math.abs(lon).toFixed(1)}° ${lon < 0 ? "W" : "E"}`;

export function ago(when: string, now: Date): string {
  const h = (now.getTime() - Date.parse(when)) / HOUR;
  if (h * 60 < 1) return "just now";
  if (h < 1.5) return `${Math.round(h * 60)} min ago`;
  return h < 36 ? `${Math.round(h)} hours ago` : `${Math.round(h / 24)} days ago`;
}

// The catalogue's owner codes, for the owners likeliest to appear.
const OWNERS: Record<string, string> = {
  CIS: "Russia or former USSR", US: "United States", PRC: "China", FR: "France", JPN: "Japan", IND: "India",
  UK: "United Kingdom", ESA: "European Space Agency", NZ: "New Zealand", IRAN: "Iran", ISRA: "Israel",
  SKOR: "South Korea", NKOR: "North Korea", GER: "Germany", IT: "Italy", SPN: "Spain", CA: "Canada",
  BRAZ: "Brazil", TURK: "Turkey", UAE: "United Arab Emirates", ISS: "International",
};
export const ownerName = (code: string | null) => (code ? (OWNERS[code] ?? code) : "Unknown");
