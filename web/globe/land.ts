// Cuts the map's land into small triangles, so it can be filled in on the globe.
import { BufferGeometry, Float32BufferAttribute, ShapeUtils, Vector2 } from "three";
import { merge } from "topojson-client";
import { type LonLat, vec } from "./orbit";
import { type World, onCut } from "./smooth";

export type Triangle = [LonLat, LonLat, LonLat];
const STEP = 5; // degrees; a longer side would cut through the Earth instead of following its curve

/** Halves the longest side until all are short. Neighbours halve a shared side alike, so no gaps open between them. */
function split([a, b, c]: Triangle, out: Triangle[]) {
  const long = (p: LonLat, q: LonLat) => Math.max(Math.abs(p[0] - q[0]), Math.abs(p[1] - q[1]));
  const ab = long(a, b), bc = long(b, c), ca = long(c, a), most = Math.max(ab, bc, ca);
  if (most <= STEP) { out.push([a, b, c]); return; }
  const [p, q, r] = most === ab ? [a, b, c] : most === bc ? [b, c, a] : [c, a, b];
  const mid: LonLat = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
  split([p, mid, r], out);
  split([mid, q, r], out);
}

/** An outline ready to fill. It runs on past 180° where it crosses the date line, and one that goes all the way round, as Antarctica's does, is closed through the pole. */
function outline(ring: number[][]): Vector2[] {
  let turn = 0;
  const line = ring.map(([x, y], i) => {
    const step = i ? x - ring[i - 1][0] : 0;
    if (Math.abs(step) > 180) turn -= Math.sign(step) * 360;
    return new Vector2(x + turn, y);
  });
  const pole = 90 * Math.sign(ring[0][1]);
  return turn ? [...line, new Vector2(line[line.length - 1].x, pole), new Vector2(line[0].x, pole)] : line;
}

/** All the land, without borders. Longitudes run on past 180° where it crosses the date line. */
export function land(world: World): Triangle[] {
  const out: Triangle[] = [];
  const countries = world.objects.countries.geometries.filter((g) => g.type === "Polygon" || g.type === "MultiPolygon");
  for (const shape of merge(world, countries).coordinates) {
    // The data also has a ring right at the pole, where its own flat map was cut.
    const rings = shape.filter((ring) => !ring.every((p) => onCut(p) && p[1] < -89)).map(outline);
    if (!rings.length) continue;
    const [edge, ...holes] = rings;
    const faces = ShapeUtils.triangulateShape(edge, holes); // also drops each ring's repeated last point
    const all = rings.flat().map((p): LonLat => [p.x, p.y]);
    for (const [a, b, c] of faces) split([all[a], all[b], all[c]], out);
  }
  return out;
}

/** The land as a surface on a globe of radius 1. Triangles share their corners, so each is worked out only once. */
export function surface(world: World): BufferGeometry {
  const at = new Map<string, number>(), places: number[] = [], corners: number[] = [];
  for (const spot of land(world).flat()) {
    const key = spot.join();
    if (!at.has(key)) { at.set(key, at.size); places.push(...vec(...spot)); }
    corners.push(at.get(key)!);
  }
  return new BufferGeometry().setAttribute("position", new Float32BufferAttribute(places, 3)).setIndex(corners);
}
