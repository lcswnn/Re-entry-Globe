// Sample objects and the simplified maths behind their numbers.
// The objects, traffic and fragment counts are invented; the percentages are really calculated from them.
import { feature } from "topojson-client";
import world from "world-atlas/countries-110m.json";

const RAD = Math.PI / 180;
export const R_KM = 6371;

// lon/lat in degrees to a unit vector (y is north)
export const vec = (lon, lat) => [
  Math.cos(lat * RAD) * Math.sin(lon * RAD),
  Math.sin(lat * RAD),
  Math.cos(lat * RAD) * Math.cos(lon * RAD),
];

// ---------- countries, standing in for airspaces ----------
export const countries = feature(world, world.objects.countries).features.map((f) => {
  const polys = f.geometry.type === "Polygon" ? [f.geometry.coordinates] : f.geometry.coordinates;
  let box = [180, 90, -180, -90];
  let area = 0;
  for (const poly of polys)
    poly.forEach((ring, k) => {
      let a = 0;
      for (let i = 0; i < ring.length; i++) {
        const [x, y] = ring[i];
        const [x2, y2] = ring[(i + 1) % ring.length];
        a += (x2 - x) * RAD * (2 + Math.sin(y * RAD) + Math.sin(y2 * RAD));
        box = [Math.min(box[0], x), Math.min(box[1], y), Math.max(box[2], x), Math.max(box[3], y)];
      }
      area += (k ? -1 : 1) * Math.abs((a * R_KM * R_KM) / 2);
    });
  return { name: f.properties.name, polys, box, area };
});

const inRing = (x, y, ring) => {
  let hit = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit;
  }
  return hit;
};
export const countryAt = (lon, lat) =>
  countries.findIndex(
    ({ box, polys }) =>
      lon >= box[0] && lon <= box[2] && lat >= box[1] && lat <= box[3] &&
      polys.some((p) => inRing(lon, lat, p[0]) && !p.slice(1).some((h) => inRing(lon, lat, h))),
  );

// ---------- orbits ----------
const PERIOD = 88.5; // minutes per lap
const wrap = (d) => ((((d + 180) % 360) + 360) % 360) - 180;
const ra = (u, inc) => Math.atan2(Math.cos(inc * RAD) * Math.sin(u * RAD), Math.cos(u * RAD)) / RAD;

// Position over the turning Earth, t minutes from now. The orbit is pinned to be at
// angle u0 and longitude lon0 at the most likely time.
export function track(o, t) {
  const dt = t - o.at;
  const u = o.u0 + (dt / PERIOD) * 360;
  const lat = Math.asin(Math.sin(o.inc * RAD) * Math.sin(u * RAD)) / RAD;
  const lon = wrap(o.lon0 + ra(u, o.inc) - ra(o.u0, o.inc) - dt * 0.2507);
  return [lon, lat];
}

// ---------- sample objects ----------
// at: most likely minutes from now. pm: the plus-or-minus margin, treated as two standard deviations.
export const objects = [
  { id: "k41", name: "Upper stage K-41", type: "stage", what: "Spent rocket upper stage. Its engine and tanks may survive.", inc: 51.6, u0: 62, lon0: 3, at: 96, pm: 18, alt: 138, size: "11 m × 3.4 m", mass: "about 4,000 kg", frags: 80 },
  { id: "r19", name: "Rocket stage R-19", type: "stage", what: "Empty second stage with a heavy steel engine.", inc: 34, u0: 200, lon0: -142, at: 151, pm: 24, alt: 142, size: "9 m × 2.9 m", mass: "about 2,300 kg", frags: 45 },
  { id: "w12", name: "Weather satellite W-12", type: "sat", what: "Retired weather satellite with no fuel left to steer.", inc: 82, u0: 38, lon0: 78, at: 372, pm: 55, alt: 156, size: "4.2 m × 2.6 m", mass: "about 1,500 kg", frags: 25 },
  { id: "t7", name: "Rocket stage T-7", type: "stage", what: "Large core stage left in orbit after launch.", inc: 65, u0: 140, lon0: -96, at: 860, pm: 180, alt: 171, size: "17 m × 3.9 m", mass: "about 8,300 kg", frags: 130 },
  { id: "s3", name: "Science satellite S-3", type: "sat", what: "Old space telescope with dense glass and metal parts.", inc: 28.5, u0: 20, lon0: 40, at: 1980, pm: 540, alt: 188, size: "6.1 m × 2.2 m", mass: "about 2,800 kg", frags: 30 },
  { id: "b5", name: "Broadband satellite B-5", type: "burn", what: "Designed to burn up. Little should reach the ground.", inc: 53, u0: 110, lon0: 12, at: 640, pm: 120, alt: 164, size: "4.1 m × 2.7 m", mass: "about 740 kg", frags: 1 },
  { id: "iss", name: "International Space Station", type: "iss", what: "Not falling. NASA plans to steer it into a remote stretch of ocean, targeted for late 2030 or early 2031.", inc: 51.6, u0: 300, lon0: -30, at: 0, pm: 0, alt: 415, size: "109 m × 73 m", mass: "about 420,000 kg", frags: 0 },
];

// Invented planes in the air per country; anything unlisted uses a thin default.
const PLANES = { "United States of America": 4200, China: 1500, France: 170, Spain: 140, Germany: 160, Italy: 120, "United Kingdom": 150, India: 420, Russia: 260, Canada: 340, Brazil: 230, Turkey: 130, Poland: 60, Ukraine: 0, Australia: 210, Mexico: 180, Japan: 190, Indonesia: 210, "Saudi Arabia": 120, Iran: 80, Kazakhstan: 45 };
const EXPOSED = 0.0007; // km² swept per plane and fragment: a rough placeholder
export const WATCH = 0.01;
export const ACT = 0.05;
export const STRIKE = 1e-6;

export function analyse(o) {
  if (o.type === "iss") return { spaces: [], samples: [], strike: 0 };
  const sd = o.pm / 2;
  const n = 3600;
  const samples = [];
  let total = 0;
  for (let i = 0; i <= n; i++) {
    const t = o.at + (i / n - 0.5) * 6 * sd;
    if (t < 0) continue;
    const w = Math.exp(-0.5 * ((t - o.at) / sd) ** 2);
    total += w;
    const [lon, lat] = track(o, t);
    samples.push({ t, w, lon, lat });
  }
  const share = new Map();
  for (const s of samples) {
    s.w /= total;
    s.c = countryAt(s.lon, s.lat);
    if (s.c >= 0) share.set(s.c, (share.get(s.c) ?? 0) + s.w);
  }
  const spaces = [...share]
    .map(([c, p]) => {
      const { name, area } = countries[c];
      const planes = PLANES[name] ?? Math.round(area / 40000);
      const strike = (p * planes * o.frags * EXPOSED) / area;
      const level = p >= ACT ? 2 : p >= WATCH ? 1 : 0;
      // Planes already there, plus arrivals over the window at an assumed 70 minutes each.
      const flights = Math.round(planes * (1 + (2 * o.pm) / 70));
      return { c, name, area, p, planes, strike, level, flights, close: level === 2 && strike >= STRIKE };
    })
    .sort((a, b) => b.close - a.close || b.p - a.p);
  return { spaces, samples };
}

// ---------- cities ----------
export const cities = { "Accra": [-0.2, 5.6], "Athens": [23.7, 38], "Auckland": [174.8, -36.9], "Bangkok": [100.5, 13.8], "Barcelona": [2.2, 41.4], "Berlin": [13.4, 52.5], "Buenos Aires": [-58.4, -34.6], "Cairo": [31.2, 30], "Cape Town": [18.4, -33.9], "Chicago": [-87.6, 41.9], "Delhi": [77.2, 28.6], "Istanbul": [29, 41], "Jakarta": [106.8, -6.2], "Lagos": [3.4, 6.5], "London": [-0.1, 51.5], "Los Angeles": [-118.2, 34], "Madrid": [-3.7, 40.4], "Mexico City": [-99.1, 19.4], "Miami": [-80.2, 25.8], "Mumbai": [72.9, 19.1], "Nairobi": [36.8, -1.3], "New York": [-74, 40.7], "Paris": [2.4, 48.9], "Perth": [115.9, -32], "Rome": [12.5, 41.9], "São Paulo": [-46.6, -23.6], "Seoul": [127, 37.6], "Singapore": [103.8, 1.4], "Sydney": [151.2, -33.9], "Tokyo": [139.7, 35.7], "Toronto": [-79.4, 43.7], "Vancouver": [-123.1, 49.3] };

const km = (a, b) => {
  const [p, q] = [vec(...a), vec(...b)];
  return R_KM * Math.acos(Math.min(1, p[0] * q[0] + p[1] * q[1] + p[2] * q[2]));
};
// Chance of coming down within 10 km, scaled down from the chance within 200 km.
export function cityOdds(o, city) {
  let near = 0;
  let closest = Infinity;
  for (const s of o.calc.samples) {
    const d = km([s.lon, s.lat], city);
    if (d < closest) closest = d;
    if (d <= 200) near += s.w;
  }
  return { p: near * (10 / 200) ** 2, closest };
}
export const nearestCity = (lon, lat) =>
  Object.entries(cities)
    .map(([name, c]) => ({ name, d: km([lon, lat], c) }))
    .sort((a, b) => a.d - b.d)[0];

// ---------- the 2022 demo ----------
// An approximate path: 41.5° orbit, over Spain about 09:00 UTC, down in the Pacific at 10:01 UTC.
export const demoObject = { id: "demo", name: "Long March 5B core stage", type: "stage", inc: 41.5, u0: 339.5, lon0: -121, at: 61, pm: 0 };
