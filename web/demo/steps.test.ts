import { expect, test } from "vitest";
import { apart } from "@/globe/orbit";
import { DEMO_LANDS, STEPS, demoBody, demoPath, demoTime } from "./steps";

test("seven steps: four of story, the choice, the reveal, the reason", () => {
  expect(STEPS.map((s) => s.kind)).toEqual(["story", "story", "story", "story", "choice", "reveal", "why"]);
});
test("every story and reveal step has a source", () => {
  for (const s of STEPS.filter((s) => s.kind !== "choice")) {
    expect(s.sources.length).toBeGreaterThan(0);
    for (const { label, url } of s.sources) { expect(label).toBeTruthy(); expect(url).toMatch(/^https:/); }
  }
});
test("the fall time is stated", () => expect(STEPS[5].text).toContain("10:01 UTC"));
test("the drawn path passes Spain when Spain closes its sky and ends in the Pacific", () => {
  const [lon, lat] = demoBody.at(demoTime(STEPS[3].minute));
  expect(lon).toBeGreaterThan(-10); expect(lon).toBeLessThan(5);
  expect(lat).toBeGreaterThan(36); expect(lat).toBeLessThan(44);
  const [x, y] = demoBody.at(demoTime(61));
  expect(x).toBeCloseTo(-118.21, 2); expect(y).toBeCloseTo(-5.82, 2); // the real orbit, not the draft's sketch
});

test("the path does not give away the ending before the reveal", () => {
  const end = demoBody.at(DEMO_LANDS);
  STEPS.forEach((s, i) => {
    const last = demoPath(i).at(-1)!;
    if (s.kind === "reveal" || s.kind === "why") {
      expect(last.height).toBeCloseTo(0, 5);
      expect(apart([last.lon, last.lat], end)).toBeLessThan(0.1);
    } else {
      expect(last.height).toBeGreaterThan(110 / 6378); // still up in orbit
      expect(apart([last.lon, last.lat], end)).toBeGreaterThan(30);
      expect(apart([last.lon, last.lat], demoBody.at(demoTime(s.minute)))).toBeGreaterThan(30); // still leads the eye on
    }
  });
});
