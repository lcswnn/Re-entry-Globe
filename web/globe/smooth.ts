// Softens the map's outlines: small wiggles go, larger shapes stay.
import type { GeometryCollection, Topology } from "topojson-specification";
import type { LonLat } from "./orbit";

export type World = Topology<{ countries: GeometryCollection }>;

// The data cuts land along the date line and the South Pole. Those cuts must not move.
export const onCut = ([lon, lat]: number[]) => Math.abs(lon) > 179.99 || lat < -89.9;

const SLACK = 0.01; // degrees, about 1 km: less than a pixel, even close up

/** Averages a line along its length. The ends stay put, and a closed line stays closed. Width is in degrees of latitude. */
export function smoothArc(arc: LonLat[], width: number): LonLat[] {
  const over = (i: number) => i > 0 && Math.abs(arc[i][0] - arc[i - 1][0]) > 180; // the step from 180° east to 180° west
  const stops = arc.flatMap((p, i) => (i === 0 || i === arc.length - 1 || onCut(p) || over(i) || (i + 1 < arc.length && over(i + 1)) ? [i] : []));
  return stops.slice(1).flatMap((stop, i) => {
    const part = arc.slice(stops[i], stop + 1);
    const line = part.length === 2 && (over(stop) || part.every(onCut)) ? part : average(part, width);
    return i ? line.slice(1) : line; // each part starts where the last one ended
  });
}

function average(arc: LonLat[], width: number): LonLat[] {
  const far = [0];
  for (let i = 1; i < arc.length; i++) {
    const [a, b] = [arc[i - 1], arc[i]];
    far.push(far[i - 1] + Math.hypot((b[0] - a[0]) * Math.cos(((a[1] + b[1]) * Math.PI) / 360), b[1] - a[1]));
  }
  const length = far[far.length - 1];
  const end = arc[arc.length - 1];
  const closed = arc.length > 3 && arc[0][0] === end[0] && arc[0][1] === end[1];
  if (!length) return arc;

  // Evenly spaced points, so every stretch of coast counts the same.
  const n = Math.max(closed ? 12 : 1, Math.ceil(length / (width / 2)));
  const step = length / n;
  const even: LonLat[] = [];
  for (let i = 0, k = 1; i <= n; i++) {
    const d = i * step;
    while (k < arc.length - 1 && far[k] < d) k++;
    const f = Math.min(1, (d - far[k - 1]) / (far[k] - far[k - 1] || 1));
    even.push([arc[k - 1][0] + (arc[k][0] - arc[k - 1][0]) * f, arc[k - 1][1] + (arc[k][1] - arc[k - 1][1]) * f]);
  }

  const out = even.map((p, i): LonLat => {
    // Narrower near a fixed end, so the line runs into it, and on small islands, so they keep their size.
    const w = Math.min(width, closed ? length / 14 : (Math.min(i, n - i) * step) / 3);
    const reach = Math.floor((3 * w) / step);
    let x = 0, y = 0, sum = 0;
    for (let j = -reach; j <= reach; j++) {
      const q = even[closed ? (i + j + n) % n : i + j];
      const k = Math.exp(-((j * step) ** 2) / (2 * w * w));
      x += q[0] * k; y += q[1] * k; sum += k;
    }
    return reach ? [x / sum, y / sum] : p;
  });
  if (closed) out[n] = out[0];
  else { out[0] = arc[0]; out[n] = end; }
  return out;
}

/** The same map with softer lines. Neighbours still share each border, so nothing comes apart. */
export function smooth({ transform, ...world }: World, width: number): World {
  const { scale: [kx, ky], translate: [tx, ty] } = transform!;
  const arcs = world.arcs.map((arc) => {
    let x = 0, y = 0;
    return thin(smoothArc(arc.map(([dx, dy]): LonLat => [(x += dx) * kx + tx, (y += dy) * ky + ty]), width), SLACK);
  });
  return { ...world, arcs };
}

/** Leaves out points that hardly bend their line: those within `slack` degrees of a straight run. Long runs keep a point at least every 0.8 degrees, to follow the curve of the Earth. */
export function thin(arc: LonLat[], slack: number): LonLat[] {
  const [a, b] = [arc[0], arc[arc.length - 1]];
  const flat = Math.cos((a[1] * Math.PI) / 180); // a degree of longitude is shorter away from the equator
  const [dx, dy] = [(b[0] - a[0]) * flat, b[1] - a[1]];
  const length = dx * dx + dy * dy;
  let most = slack, turn = 0;
  for (let i = 1; i < arc.length - 1; i++) {
    const [x, y] = [(arc[i][0] - a[0]) * flat, arc[i][1] - a[1]];
    const k = length ? Math.max(0, Math.min(1, (x * dx + y * dy) / length)) : 0;
    const off = onCut(arc[i]) ? Infinity : Math.hypot(x - k * dx, y - k * dy);
    if (off > most) { most = off; turn = i; }
  }
  if (!turn && arc.length > 2 && Math.hypot(b[0] - a[0], b[1] - a[1]) > 0.8) turn = arc.length >> 1;
  return turn ? [...thin(arc.slice(0, turn + 1), slack), ...thin(arc.slice(turn), slack).slice(1)] : [a, b];
}
