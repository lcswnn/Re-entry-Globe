import { expect, test } from "vitest";
import { type Check, type ScoredFall, missOf, shareOf, summarise } from "./score";

const fall = (name: string, ...checks: (Check | null)[]): ScoredFall => ({ norad: 1, name, at: "2026-12-24T06:59:00Z", source: "GCAT", checks });
const check = (lateH: number, inside = true): Check => ({ lateH, inside });

test("a miss is a share of the time that was left", () => {
  expect(shareOf(check(6), 24)).toBe(0.25);
  expect(shareOf(check(-6), 24)).toBe(0.25);
});

test("adds up the falls, and finds the worst miss for the time left", () => {
  const s = summarise([
    fall("A", null, null, check(5.3), check(2), check(1.8)),
    fall("B", check(-9), check(2.4), check(1.2), check(0.6), check(-6, false)),
  ]);
  expect(s).toMatchObject({ falls: 2, checks: 8, held: 7, withinRule: 4 });
  expect(s.worst).toEqual({ name: "B", check: check(-6, false), hours: 3 });
});

test("nothing scored has no worst miss", () => {
  expect(summarise([])).toEqual({ falls: 0, checks: 0, held: 0, withinRule: 0, worst: null });
});

test("a miss in words", () => {
  expect(missOf(5.31)).toBe("5.3 h late");
  expect(missOf(-0.5)).toBe("30 min early");
  expect(missOf(0.999)).toBe("1 h late");
  expect(missOf(-26)).toBe("26 h early");
  expect(missOf(0.004)).toBe("on time");
});
