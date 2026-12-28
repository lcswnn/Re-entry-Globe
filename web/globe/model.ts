// Draws each object as a simple outlined shape. A rocket stage has its real proportions. Sizes are squeezed:
// a long stage is drawn longer than a short one, but by much less than it really is, so that all can be seen.
import * as THREE from "three";
import type { Craft, Look, Stage } from "./parts";

export const LINE = new THREE.Color("#f1f5ff");
export const BLUE = new THREE.Color("#1337a5");

type Place = [x: number, y?: number, z?: number];

/** How long its longest side is drawn: 1.45 for a stage of 1 metre, 2.35 for one of 33. */
const drawn = (metres: number) => 1.45 + (0.9 * Math.log(Math.max(1, metres))) / Math.log(33);

/** Points spaced evenly around the x axis. */
const around = (count: number, r: number, turn = 0) =>
  Array.from({ length: count }, (_, i) => [r * Math.cos(turn + (i * 2 * Math.PI) / count), r * Math.sin(turn + (i * 2 * Math.PI) / count)]);

/** Collects outlined shapes. */
class Kit {
  group = new THREE.Group();
  add(geo: THREE.BufferGeometry, [x, y = 0, z = 0]: Place = [0]) {
    const fill = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: BLUE, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 }));
    const edge = new THREE.LineSegments(new THREE.EdgesGeometry(geo, 12), new THREE.LineBasicMaterial({ color: LINE }));
    for (const m of [fill, edge]) { m.position.set(x, y, z); this.group.add(m); }
  }
  box(w: number, h: number, d: number, at?: Place) { this.add(new THREE.BoxGeometry(w, h, d), at); }
  ball(r: number, at: Place) { this.add(new THREE.SphereGeometry(r, 10, 6), at); }
  /** Lies along x from one place to another, as wide as given at each end. */
  tube(from: number, to: number, wide1: number, wide2 = wide1, [y, z] = [0, 0], sides = 14) {
    this.add(new THREE.CylinderGeometry(wide1 / 2, wide2 / 2, to - from, sides).rotateZ(Math.PI / 2), [(from + to) / 2, y, z]);
  }
}

/** Built 1 unit wide with its engine at +x, then scaled, and turned round so that the engine trails. */
function buildStage(look: Stage): THREE.Group {
  const kit = new Kit();
  const long = look.long / look.wide;
  const [nose, tail] = [-long / 2, long / 2];
  const { bell = 0.5, joint = 0.5, front = 0.78, waist } = look;

  if (look.part === "fregat") {
    for (const [y, z] of around(6, 0.32)) kit.ball(0.18, [0, y, z]);
    kit.tube(nose, nose + 0.1, 0.54, 0.64);
    kit.tube(0.05, tail + 0.12, 0.09, 0.25, [0, 0], 10);
  } else if (look.part === "kick") {
    const plate = long * 0.55; // the rest is its engine and what carried the cargo
    kit.tube(nose, nose + long * 0.15, 0.46, 0.6);
    kit.tube(nose + long * 0.15, nose + long * 0.15 + plate, 1, 1, [0, 0], 6);
    for (const [y, z] of around(3, 0.27)) kit.ball(0.13, [nose + long * 0.15 + plate, y, z]);
    kit.tube(nose + long * 0.15 + plate, tail + 0.06, 0.07, 0.22, [0, 0], 10);
  } else if (look.part === "solid") {
    const end = tail - long * 0.3;
    const [middle, dome] = [(nose + end) / 2, 0.24];
    const half = (end - nose) / 2 - dome;
    const curve = Array.from({ length: 5 }, (_, i) => [0.5 * Math.sin((i * Math.PI) / 8), half + dome * Math.cos((i * Math.PI) / 8)]);
    const outline = [...curve, ...curve.toReversed().map(([r, y]) => [r, -y])].reverse().map(([r, y]) => new THREE.Vector2(r, y));
    kit.add(new THREE.LatheGeometry(outline, 14).rotateZ(Math.PI / 2), [middle]);
    kit.tube(end - 0.03, tail, 0.2, bell);
  } else {
    const nozzle = Math.min(long * 0.28, look.part === "upper" || look.part === "stub" ? 0.25 + bell * 0.7 : 0.55);
    const cap = Math.min(0.22, long * 0.12);
    const [start, end] = [nose + cap, tail - nozzle];
    const meet = start + (end - start) * joint;
    kit.tube(nose, start, front, 1);
    if (waist) {
      kit.tube(start, meet, 1);
      kit.tube(meet, meet + 0.12, 1, waist);
      kit.tube(meet + 0.12, end, waist);
    } else if (look.part === "stub") {
      kit.tube(start, end - 0.12, 1);
      kit.tube(end - 0.12, end, 1, 0.7);
    } else {
      kit.tube(start, end, 1);
      if (look.part !== "core") kit.tube(meet - 0.05, meet + 0.05, 1.03);
    }
    const at = (places: number[][], wide: number, length = nozzle) => {
      for (const place of places) kit.tube(end, end + length, wide * 0.36, wide, place as [number, number], places.length > 1 ? 9 : 14);
    };
    switch (look.part) {
      case "core":
        for (const share of [0.3, 0.68]) kit.tube(start + (end - start) * share - 0.1, start + (end - start) * share + 0.1, 1.08);
        for (const [y, z] of around(4, 0.55, Math.PI / 4)) kit.box(0.45, 0.14, 0.14, [end - 0.5, y, z]); // where its boosters were
        at([[0, -0.25], [0, 0.25]], 0.44);
        break;
      case "twin": at([[0, -0.25], [0, 0.25]], bell); break;
      case "quad": at(around(4, 0.28, Math.PI / 4), 0.34); break;
      case "vernier":
        at([[0, 0]], bell);
        at(around(4, 0.41), 0.17, nozzle * 0.5);
        break;
      default: at([[0, 0]], bell);
    }
    if (look.packs) for (const [y, z] of around(3, 0.43, Math.PI / 6)) kit.box(0.24, 0.17, 0.17, [end + 0.12, y, z]);
  }
  kit.group.scale.setScalar(drawn(Math.max(look.long, look.wide)) / Math.max(long, 1));
  kit.group.rotation.y = Math.PI;
  return kit.group;
}

/** Flies towards +x. */
function buildCraft(part: Craft): THREE.Group {
  const kit = new Kit();
  switch (part) {
    case "satellite":
      kit.box(0.42, 0.42, 0.6);
      for (const s of [-1, 1]) for (const k of [0, 1, 2]) kit.box(0.27, 0.015, 0.44, [s * (0.4 + k * 0.29)]);
      break;
    case "drum":
      kit.add(new THREE.CylinderGeometry(0.24, 0.24, 0.95, 14), [0, 0.08]);
      kit.add(new THREE.CylinderGeometry(0.14, 0.24, 0.12, 14), [0, 0.615]);
      for (const s of [-1, 1]) for (const k of [0, 1]) kit.box(0.36, 0.62, 0.015, [s * (0.46 + k * 0.38), 0.12]);
      kit.box(0.9, 0.02, 0.02, [0, -0.44]); // its aerials
      kit.box(0.02, 0.02, 0.9, [0, -0.44]);
      break;
    case "ship":
      kit.ball(0.24, [0.58]);
      kit.tube(0, 0.4, 0.52, 0.34);
      kit.tube(-0.6, 0, 0.58, 0.52);
      for (const s of [-1, 1]) for (const k of [0, 1, 2]) kit.box(0.3, 0.015, 0.27, [-0.3, 0, s * (0.44 + k * 0.29)]);
      break;
    case "starlink":
      kit.box(0.8, 0.05, 0.42, [0, -0.5]);
      for (const k of [0, 1, 2, 3, 4]) kit.box(0.42, 0.26, 0.015, [-0.18, -0.32 + k * 0.28]);
      break;
    case "iss":
      kit.box(2, 0.09, 0.09);
      kit.add(new THREE.CylinderGeometry(0.11, 0.11, 0.9, 10).rotateX(Math.PI / 2));
      for (const x of [-0.95, -0.68, 0.68, 0.95]) kit.box(0.2, 0.015, 1.3, [x]);
      break;
  }
  return kit.group;
}

export const build = (look: Look): THREE.Group => ("long" in look ? buildStage(look) : buildCraft(look.part));
