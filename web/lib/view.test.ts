import { expect, test } from "vitest";
import { NOW as now, item, iss, starlink } from "@/test/items";
import { MOST_SURE, WAIT_H, ago, chancesNow, dayVerdict, downChance, downWords, headline, isPast, levelOf, levelOver, oneDecimalPct, ownerName, piecesWhy, piecesWords, place, span, stage, timing, verdict, weight } from "./view";

test("levels", () => {
  expect([0.0099, 0.01, 0.0499, 0.05].map(levelOf)).toEqual([0, 1, 1, 2]);
});

test("a huge airspace needs a chance well above what its size alone gives to be red-orange", () => {
  // KZAK covers about 9.2% of the Earth, so its bar is about 46%. KZNY covers 1.8%, so its bar is 8.8%.
  const over = (id: string, ...ps: number[]) => ps.map((p) => levelOver({ id, p }));
  expect(over("KZAK", 0.0099, 0.0815, 0.45, 0.47)).toEqual([0, 1, 1, 2]);
  expect(over("KZNY", 0.054, 0.087, 0.09)).toEqual([1, 1, 2]);
  expect(over("LECM", 0.0099, 0.01, 0.0499, 0.05)).toEqual([0, 1, 1, 2]);
});

test("the headline airspace is the one at the highest level, then the likeliest", () => {
  const c = (id: string, p: number) => ({ id, name: id, p });
  expect(headline([c("KZAK", 0.09), c("LECM", 0.06), c("LFFF", 0.055)])?.id).toBe("LECM");
  expect(headline([c("KZAK", 0.09), c("LECM", 0.03)])?.id).toBe("KZAK");
  expect(headline([])).toBeUndefined();
});

test("stage", () => {
  expect(stage(item({ marginH: 12.1 }), now)).toBe("too_early");
  expect(stage(item({ marginH: 12 }), now)).toBe("located");
  expect(stage(item({ highInHours: -0.01 }), now)).toBe("overdue");
  expect(stage(item({ marginH: 20, highInHours: -1 }), now)).toBe("overdue");
  expect(stage(iss, now)).toBe("no_prediction");
  expect(stage(item({ inHours: -1, highInHours: 3 }), now)).toBe("passed");
  expect(stage(item({ inHours: -1, highInHours: 13, marginH: 13 }), now)).toBe("too_early");
});

test("timing in words", () => {
  expect(timing(item({ inHours: 132, marginH: 47 }), now)).toBe("In 5.5 days, ± 2 days");
  expect(timing(item({ inHours: 1.6, marginH: 0.3 }), now)).toBe("In 1.6 hours, ± 18 min");
  expect(timing(item({ inHours: 1, marginH: 0.3 }), now)).toBe("In 60 min, ± 18 min");
  expect(timing(item({ highInHours: -1 }), now)).toBe("Expected to have fallen. Waiting for confirmation.");
  expect(timing(iss, now)).toBe("Not falling");
  expect(timing(starlink, now)).toBe("Designed to burn up");
});

test("never a negative countdown once the estimate has passed", () => {
  expect(timing(item({ inHours: -1, highInHours: 3 }), now)).toBe("About 70% likely to be down already");
  expect(timing(item({ inHours: 0, highInHours: 4 }), now)).toBe("About 50% likely to be down already");
});

test("the chance that it is down already grows through the window, and stops short of certain", () => {
  // 100 hours from its orbit to the likeliest moment, with the predictor's spread of 0.17
  const from = Date.parse(item().orbit.epoch), at = (h: number) => new Date(from + h * 3600_000);
  const [low, high] = [-1.96, 1.96].map((z) => at(100 * Math.exp(0.17 * z)).toISOString());
  const it = item({ fall: { nominalAt: at(100).toISOString(), lowAt: low, highAt: high } });
  const p = (h: number) => downChance(it, at(h));
  expect(p(-1)).toBe(0);
  expect(p(0)).toBe(0);
  expect(p(50)).toBeLessThan(0.001);
  expect(downChance(it, new Date(low))).toBeCloseTo(0.025, 3);
  expect(p(100)).toBeCloseTo(0.5, 3);
  expect(p(100 * Math.exp(0.17))).toBeCloseTo(0.8413, 3);
  expect(p(200)).toBe(MOST_SURE);
});

test("no chance of being down for what is not predicted, or is known to be down", () => {
  expect(downChance(iss, now)).toBe(0);
  expect(downChance(item({ inHours: -1, down: { report: null, day: null } }), now)).toBe(0);
});

test("the chance of being down is given to the nearest 5%", () => {
  expect([0.05, 0.62, 0.63, 0.9].map(downWords)).toEqual(["about 5% likely", "about 60% likely", "about 65% likely", "about 90% likely"]);
});

test("spans read naturally at the edges", () => {
  expect([0.001, 1.49, 1.5, 35.9, 36, 48].map(span)).toEqual(["1 min", "89 min", "1.5 hours", "35.9 hours", "1.5 days", "2 days"]);
});

test("percentages never round a level away", () => {
  expect([0, 0.0004, 0.0099, 0.01, 0.0499, 0.05, 0.0953].map(oneDecimalPct)).toEqual(["<0.1%", "<0.1%", "0.9%", "1.0%", "4.9%", "5.0%", "9.5%"]);
});

test("places, owners and ages", () => {
  expect(place(-3.7, 40.4)).toBe("40.4° N, 3.7° W");
  expect(ownerName("CIS")).toBe("Russia or former USSR");
  expect(ownerName("XYZ")).toBe("XYZ");
  expect(ownerName(null)).toBe("Unknown");
  expect(ago("2026-12-23T11:00:00Z", now)).toBe("7 hours ago");
  expect(ago("2026-12-23T17:48:00Z", now)).toBe("12 min ago");
  expect(ago("2026-12-23T17:00:00Z", now)).toBe("60 min ago");
  expect(ago("2026-12-23T18:00:05Z", now)).toBe("just now");
});

test("falls whose time has passed no longer count", () => {
  const at = (min: number) => new Date(now.getTime() + min * 60_000).toISOString();
  const { fall } = item({ fall: {
    chances: [{ id: "A", name: "Alpha", p: 0.3 }, { id: "B", name: "Beta", p: 0.2 }],
    moments: [[at(-10), "A", 0.25], [at(0), null, 0.25], [at(10), "A", 0.05], [at(10), "B", 0.2], [at(20), null, 0.25]],
  } });
  const got = chancesNow(fall!, now);
  expect(got.map((c) => c.name)).toEqual(["Beta", "Alpha"]);
  expect(got.map((c) => +c.p.toFixed(6))).toEqual([0.4, 0.1]);
});

test("without times, the saved chances are used as they are", () => {
  const { fall } = item({ fall: { chances: [{ id: "A", name: "Alpha", p: 0.3 }] } });
  expect(chancesNow(fall!, now)).toEqual(fall!.chances);
});

const report = { at: "2026-12-23T14:59:00Z", windowMin: 1, spot: [-9.5, -12.5] as [number, number], source: "Space-Track" as const };

test("an object reported down is fallen, whatever its last prediction said", () => {
  expect(stage(item({ down: { report, day: null } }), now)).toBe("fallen");
  expect(stage({ ...item(), fall: null, down: { report: null, day: null } }, now)).toBe("fallen");
  expect(timing(item({ down: { report, day: null } }), now)).toBe("Fell 23 Dec, 14:59 UTC");
  expect(timing({ ...item(), fall: null, down: { report: null, day: null } }, now)).toBe("Reported to have fallen");
});

test("the verdict says how far off the guess was, and whether the window held it", () => {
  const at = (nominalAt: string, lowAt: string, highAt: string) => verdict(item({ fall: { nominalAt, lowAt, highAt } }).fall!, report);
  expect(at("2026-12-23T16:59:00Z", "2026-12-23T14:59:00Z", "2026-12-23T20:00:00Z")).toEqual({ missedBy: "2 hours too late", held: true });
  expect(at("2026-12-23T14:29:00Z", "2026-12-23T12:00:00Z", "2026-12-23T14:58:00Z")).toEqual({ missedBy: "30 min too early", held: false });
  expect(at("2026-12-23T14:59:30Z", "2026-12-23T12:00:00Z", "2026-12-23T20:00:00Z").missedBy).toBe("Under a minute");
});

test("a closed window alone never counts as a fall", () => {
  const waiting = item({ highInHours: 1 - WAIT_H }), late = item({ highInHours: -1 - WAIT_H });
  expect([stage(waiting, now), isPast(waiting, now)]).toEqual(["overdue", false]);
  expect([stage(late, now), isPast(late, now)]).toEqual(["unconfirmed", true]);
  expect(timing(late, now)).toBe("No fall confirmed");
});

test("the catalogue's day is given without a time, and an exact report comes first", () => {
  expect(timing(item({ down: { report: null, day: "2026-12-23" } }), now)).toBe("Fell 23 Dec");
  expect(timing(item({ down: { report, day: "2026-12-23" } }), now)).toBe("Fell 23 Dec, 14:59 UTC");
});

test("against a day, the verdict claims no more than the day can show", () => {
  const at = (nominalAt: string, lowAt: string, highAt: string) => dayVerdict(item({ fall: { nominalAt, lowAt, highAt } }).fall!, "2026-12-23");
  expect(at("2026-12-23T11:00:00Z", "2026-12-23T06:00:00Z", "2026-12-23T20:00:00Z")).toEqual({ missedBy: "Right day", held: null });
  expect(at("2026-12-24T00:00:00Z", "2026-12-22T23:00:00Z", "2026-12-24T05:00:00Z")).toEqual({ missedBy: "1 day too late", held: true });
  expect(at("2026-12-21T23:59:00Z", "2026-12-21T06:00:00Z", "2026-12-22T20:00:00Z")).toEqual({ missedBy: "2 days too early", held: false });
});

test("whether pieces land is put as a guess, before the fall and after it", () => {
  const of = (chance: "unlikely" | "possible" | "likely") => ({ chance, massKg: 100, found: null });
  const fallen = { down: { report: null, day: "2026-12-23" } };
  expect((["unlikely", "possible", "likely"] as const).map((c) => [piecesWords(item({ pieces: of(c) }), now), piecesWords(item({ pieces: of(c), ...fallen }), now)])).toEqual([
    ["Will probably burn up", "Probably burned up"], ["Some pieces may land", "Some pieces may have landed"], ["Pieces will probably land", "Pieces probably landed"]]);
  expect(piecesWords(item(), now)).toBeNull();
  expect(piecesWords(item({ pieces: of("likely"), highInHours: -1 - WAIT_H }), now)).toBeNull(); // nobody says that it fell
});

test("the guess says what it rests on", () => {
  const why = (chance: "unlikely" | "possible" | "likely", massKg: number | null, found: { where: string; year: number; sure: boolean } | null = null) => piecesWhy({ chance, massKg, found });
  expect(why("unlikely", 43)).toBe("It weighs about 43 kg without fuel. The lightest stage we know to have left pieces weighed 132 kg.");
  expect(why("possible", 250)).toContain("about 250 kg");
  expect(why("possible", null)).toContain("could not find its weight");
  expect(why("likely", 1440)).toContain("at least a tenth");
  expect(why("likely", 5000, { where: "Indonesia", year: 2026, sure: false })).toBe("Pieces thought to be from this kind of stage were found in Indonesia in 2026.");
  expect([43, 924, 12345].map(weight)).toEqual(["about 43 kg", "about 924 kg", "about 12,300 kg"]);
});
