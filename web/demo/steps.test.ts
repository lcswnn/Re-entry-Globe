import { expect, test } from "vitest";
import { STEPS, demoBody, demoTime } from "./steps";

test("six steps: four of story, the choice, the reveal", () => {
  expect(STEPS.map((s) => s.kind)).toEqual(["story", "story", "story", "story", "choice", "reveal"]);
});
test("every story and reveal step has a source", () => {
  for (const s of STEPS.filter((s) => s.kind !== "choice")) {
    expect(s.sources.length).toBeGreaterThan(0);
    for (const { label, url } of s.sources) { expect(label).toBeTruthy(); expect(url).toMatch(/^https:/); }
  }
});
test("the fall time is stated", () => expect(STEPS[5].text).toContain("10:01 UTC"));
test("the drawn path passes Spain at 09:00 UTC and ends in the Pacific", () => {
  const [lon, lat] = demoBody.at(demoTime(0));
  expect(lon).toBeGreaterThan(-10); expect(lon).toBeLessThan(5);
  expect(lat).toBeGreaterThan(36); expect(lat).toBeLessThan(44);
  const [x, y] = demoBody.at(demoTime(61));
  expect(x).toBeCloseTo(-122.46, 2); expect(y).toBeCloseTo(-9.47, 2); // the real orbit, not the draft's sketch
});
