// The scorecard: how far off the site was for each fall it had predicted.
import type { FallReport } from "./types";

/** Each fall is scored on what the site said this many hours before it. Counting every saved prediction instead
 *  would let one slow object, predicted every hour for weeks, drown out the rest. */
export const SCORE_HOURS = [72, 24, 12, 6, 3] as const;
/** The usual rule of thumb: a re-entry guess is good to 20% of the time left. */
export const RULE = 0.2;

/** One guess against what happened. lateH: how many hours after the fall we had expected it; negative if before. inside: the fall came within our window. */
export interface Check { lateH: number; inside: boolean }
/** checks: one for each of SCORE_HOURS; null if the site had made no prediction by then. */
export interface ScoredFall { norad: number; name: string; at: string; source: FallReport["source"]; checks: (Check | null)[] }
/** waiting: down, but nobody has published a time that may be shown. */
export interface Scorecard { falls: ScoredFall[]; waiting: { norad: number; name: string; day: string | null }[] }

/** The miss, as a share of the time that was left. */
export const shareOf = (check: Check, hours: number) => Math.abs(check.lateH) / hours;

export interface Summary { falls: number; checks: number; held: number; withinRule: number; worst: { name: string; check: Check; hours: number } | null }

export function summarise(falls: ScoredFall[]): Summary {
  const all = falls.flatMap((f) => f.checks.flatMap((check, i) => (check ? [{ name: f.name, check, hours: SCORE_HOURS[i] }] : [])));
  return {
    falls: falls.length, checks: all.length,
    held: all.filter((c) => c.check.inside).length,
    withinRule: all.filter((c) => shareOf(c.check, c.hours) <= RULE).length,
    worst: all.toSorted((a, b) => shareOf(b.check, b.hours) - shareOf(a.check, a.hours))[0] ?? null,
  };
}

/** A length of time kept short for a table, such as "5.3 h". */
export function shortly(hours: number): string {
  const min = Math.round(Math.abs(hours) * 60);
  return min < 60 ? `${min} min` : `${+(min / 60).toFixed(1)} h`;
}
/** A miss in words, such as "5.3 h late". */
export const missOf = (lateH: number) => (Math.abs(lateH) * 60 < 0.5 ? "on time" : `${shortly(lateH)} ${lateH > 0 ? "late" : "early"}`);
