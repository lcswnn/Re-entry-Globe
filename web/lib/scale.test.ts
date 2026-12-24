import { expect, test } from "vitest";
import { NOW as now, item, iss } from "@/test/items";
import { MARKS, along, reach, slots } from "./scale";

const at = (min: number) => new Date(now.getTime() + min * 60_000).toISOString();

test("the list's scale runs from now to its end, and never past it", () => {
  expect([along(-5), along(0), along(960), along(5000)]).toEqual([0, 0, 1, 1]);
  const marks = MARKS.map(([h]) => along(h));
  expect(marks).toEqual(marks.toSorted((a, b) => a - b));
  for (let i = 1; i < marks.length; i++) expect(marks[i] - marks[i - 1]).toBeGreaterThan(0.15); // room for the words
});

test("a window that has opened starts at now", () => {
  const r = reach(item({ inHours: 2, marginH: 4 }), now)!;
  expect(r.from).toBe(0);
  expect(r.best).toBe(along(2));
  expect(r.to).toBe(along(6));
  expect(reach(iss, now)).toBeNull();
});

test("the chart is empty before the window, tallest at the likeliest moment, and coloured by the airspace", () => {
  const path = Array.from({ length: 121 }, (_, i): [string, number, number, number] => [at(60 + i), 0, 0, 61 - Math.abs(i - 60)]);
  const falling = item({ inHours: 2, marginH: 1, fall: {
    path, chances: [{ id: "A", name: "A", p: 0.06 }, { id: "B", name: "B", p: 0.001 }],
    moments: [[at(90), null, 0.45], [at(120), "A", 0.06], [at(120), "B", 0.01], [at(180), null, 0.48]],
  } });
  const got = slots(falling, now, 18); // 10 minutes each
  expect(got.slice(0, 6).every((s) => s.share === 0 && s.level === 0)).toBe(true);
  expect(Math.max(...got.map((s) => s.share))).toBeGreaterThan(0.9);
  expect([11, 12]).toContain(got.findIndex((s) => s.share === Math.max(...got.map((x) => x.share))));
  expect(got[7].level).toBe(0);
  expect(got[10].level).toBeGreaterThan(0);
  expect(got[14].level).toBe(0);
});

test("with no path there is no chart", () => expect(slots(item(), now, 20)).toEqual([]));
