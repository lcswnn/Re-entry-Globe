import { expect, test } from "vitest";
import * as THREE from "three";
import { build } from "./model";
import { lookOf } from "./parts";

// Names as the catalogue writes them.
test.each([
  ["CZ-5B R/B", "core"],
  ["FALCON 9 R/B", "upper"], ["ELECTRON R/B", "upper"], ["ELECTRON R/B (1)", "upper"], ["FIREFLY ALPHA R/B", "upper"], ["ZHUQUE-2E R/B", "upper"], ["ZQ-2E R/B", "upper"], ["CZ-6C R/B", "upper"], ["CZ-12A R/B", "upper"], ["H-2A R/B", "upper"], ["ATLAS CENTAUR R/B", "upper"], ["DELTA 2 R/B(1)", "upper"],
  ["CZ-3B R/B", "twin"], ["CZ-4C R/B", "twin"], ["CZ-5 R/B", "twin"], ["CZ-7A R/B", "twin"], ["PSLV R/B", "twin"], ["CZ-12 R/B", "twin"],
  ["SL-4 R/B", "quad"], ["SOYUZ 2.1B R/B", "quad"], ["SL-6 R/B(1)", "quad"], ["CZ-7 R/B", "quad"],
  ["CZ-2C R/B", "vernier"], ["CZ-2D R/B", "vernier"], ["CZ-2F R/B", "vernier"], ["ZQ-2 R/B", "vernier"], ["ZHUQUE-2 R/B", "vernier"],
  ["SL-3 R/B", "stub"], ["SL-6 R/B(2)", "stub"], ["BLOCK DM-SL R/B", "stub"],
  ["ELECTRON KICK STAGE R/B", "kick"], ["ELECTRON R/B (2)", "kick"], ["KZ-1A R/B", "kick"], ["KZ-11 R/B", "kick"], ["VOLGA R/B", "kick"], ["YZ-1S R/B", "kick"], ["CERES-1 R/B", "kick"],
  ["FREGAT R/B", "fregat"],
  ["PEGASUS R/B", "solid"], ["MINOTAUR 4 R/B", "solid"], ["MINOTAUR-C R/B", "solid"], ["CZ-11H R/B", "solid"], ["ZK-1A R/B", "solid"], ["JIELONG-3 R/B", "solid"], ["JIELONG 3 R/B", "solid"], ["DELTA 2 R/B(2)", "solid"], ["LEASAT 2 PKM", "solid"], ["SQX-1 R/B", "solid"],
])("%s is drawn as its %s stage", (name, part) => expect(lookOf("stage", name).part).toBe(part));

test("a rocket nobody has listed is drawn as an ordinary upper stage", () => {
  expect(lookOf("stage", "NEW ROCKET R/B").part).toBe("upper");
  expect(lookOf("stage", "").part).toBe("upper");
});

test.each([
  ["satellite", "COSMOS 1743", "drum"], ["satellite", "METEOR 2-10", "drum"], ["satellite", "COSMOS 2500", "satellite"], ["satellite", "USA 193", "satellite"],
  ["satellite", "PROGRESS-M 27M", "ship"], ["satellite", "SZ-19 MODULE", "ship"], ["satellite", "TIANZHOU 8", "ship"],
  ["burns_up", "STARLINK-1043", "starlink"], ["iss", "ISS (ZARYA)", "iss"],
] as const)("%s %s is drawn as %s", (kind, name, part) => expect(lookOf(kind, name).part).toBe(part));

const sizeOf = (name: string) => new THREE.Box3().setFromObject(build(lookOf("stage", name))).getSize(new THREE.Vector3());

test("a stage has its rocket's real proportions, and a longer one is drawn longer", () => {
  const [electron, falcon, core] = ["ELECTRON R/B", "FALCON 9 R/B", "CZ-5B R/B"].map(sizeOf);
  expect(electron.x / electron.z).toBeCloseTo(2.4 / 1.2, 0);
  expect(falcon.x / falcon.z).toBeCloseTo(13.8 / 3.7, 0);
  expect(electron.x).toBeLessThan(falcon.x);
  expect(falcon.x).toBeLessThan(core.x);
});

test("rockets that carry the same stage share a drawing", () => {
  expect(lookOf("stage", "CZ-7A R/B")).toBe(lookOf("stage", "CZ-3B R/B"));
  expect(lookOf("stage", "MINOTAUR 4 R/B")).toBe(lookOf("stage", "PEGASUS R/B"));
});

// Every sort of stage that differs in life, and every sort of spacecraft.
const NAMES = ["CZ-5B", "FALCON 9", "ELECTRON", "FIREFLY ALPHA", "ZHUQUE-2E", "ZQ-3", "CZ-6C", "CZ-12A", "ZK-2", "H-2A", "H-3", "DELTA 4", "ATLAS CENTAUR", "ARIANE 44L", "ARIANE 5", "LVM3", "GSLV", "DELTA 2",
  "CZ-3B", "CZ-8A", "CZ-4B", "CZ-5", "CZ-12", "PSLV", "ATLAS 2 CENTAUR", "SL-4", "CZ-7", "CZ-2C", "CZ-2D", "CZ-2F", "ZQ-2", "SL-3", "BLOCK DM-SL", "FREGAT", "VOLGA", "BREEZE-M", "VEGA", "KZ-1A", "ELECTRON KICK STAGE", "PEGASUS", "SS3", "EPSILON"].map((n) => `${n} R/B`)
  .concat("DELTA 2 R/B(2)", "SL-6 R/B(2)", "NEW ROCKET R/B");
const looks = [...NAMES.map((name) => [name, lookOf("stage", name)] as const), ...(["satellite", "drum", "ship", "starlink", "iss"] as const).map((part) => [part, { part }] as const)];

test("no two different stages are drawn alike", () => {
  const drawings = looks.map(([, look]) => JSON.stringify(look));
  expect(new Set(drawings).size).toBe(looks.length);
});

test.each(looks)("%s fits the square drawn around it, and fills enough of it", (_, look) => {
  const box = new THREE.Box3().setFromObject(build(look));
  const reach = Math.max(...[box.min, box.max].flatMap((v) => v.toArray()).map(Math.abs));
  expect(reach).toBeGreaterThan(0.6);
  expect(reach).toBeLessThan(1.35);
});
