// Builds data/airspaces.geojson from the VAT-Spy Data Project (CC BY-SA 4.0).
// Usage: node scripts/build-airspaces.mjs
import { writeFileSync } from "node:fs";

const COMMIT = "40db44c1bf67738cf99bbe38c6b1540a93103bbb";
const BASE = `https://raw.githubusercontent.com/vatsimnetwork/vatspy-data-project/${COMMIT}/`;
const RADIUS_KM = 6371.0088;

async function get(file) {
  const r = await fetch(BASE + file);
  if (!r.ok) throw new Error(`${file} answered ${r.status}`);
  return r.text();
}

const rad = (d) => (d * Math.PI) / 180;
function ringArea(ring) {
  let sum = 0;
  for (let i = 1; i < ring.length; i++) {
    const [x1, y1] = ring[i - 1], [x2, y2] = ring[i];
    sum += rad(x2 - x1) * (2 + Math.sin(rad(y1)) + Math.sin(rad(y2)));
  }
  return Math.abs((sum * RADIUS_KM ** 2) / 2);
}
const polygonArea = ([outer, ...holes]) => ringArea(outer) - holes.reduce((s, h) => s + ringArea(h), 0);

const round = (n) => Math.round(n * 1000) / 1000;
const roundRing = (ring) =>
  ring.map(([x, y]) => [round(x), round(y)]).filter((p, i, all) => !i || p[0] !== all[i - 1][0] || p[1] !== all[i - 1][1]);

const [boundaries, dat] = await Promise.all([get("Boundaries.geojson").then(JSON.parse), get("VATSpy.dat")]);

// Rows are ICAO|NAME|CALLSIGN PREFIX|FIR BOUNDARY; the first row for a boundary is its main one.
const tidy = (name) =>
  name
    .replace(/\([^)]*\)/g, "")
    .split(" - ")[0]
    .replace(/\s+[\d.*]+\s*$/, "")
    .replace(/\s+(ACC|Radio|Radar|Control|Center|Centre)\s*$/i, "")
    .replace(/\s+/g, " ")
    .trim();
const names = new Map();
const firs = dat.split(/\r?\n/);
for (let i = firs.indexOf("[FIRs]") + 1; i < firs.length && !firs[i].startsWith("["); i++) {
  if (!firs[i] || firs[i].startsWith(";")) continue;
  const [icao, name, , boundary] = firs[i].split("|");
  const id = (boundary || icao).trim();
  if (!names.has(id)) names.set(id, tidy(name));
}

const regions = new Map();
for (const f of boundaries.features) {
  const { id } = f.properties;
  if (id.includes("-")) continue; // a sector inside a main region
  const polygons = f.geometry.type === "Polygon" ? [f.geometry.coordinates] : f.geometry.coordinates;
  regions.set(id, [...(regions.get(id) ?? []), ...polygons.map((p) => p.map(roundRing).filter((r) => r.length >= 4))]);
}

// Some countries' regions share a name, so those also carry their code.
const uses = Object.groupBy(regions.keys(), (id) => names.get(id) || id);
const label = (id) => {
  const name = names.get(id) || id;
  return uses[name].length > 1 ? `${name} (${id})` : name;
};

const features = [...regions].map(([id, coordinates]) => ({
  type: "Feature",
  properties: { id, name: label(id), area_km2: Math.round(coordinates.reduce((s, p) => s + polygonArea(p), 0)) },
  geometry: { type: "MultiPolygon", coordinates: coordinates.filter((p) => p.length) },
}));
features.sort((a, b) => (a.properties.id < b.properties.id ? -1 : 1));

const out = new URL("../data/airspaces.geojson", import.meta.url);
writeFileSync(out, `{"type":"FeatureCollection","features":[\n${features.map((f) => JSON.stringify(f)).join(",\n")}\n]}\n`);
console.log(`${features.length} regions; ${features.filter((f) => f.properties.name === f.properties.id).length} without a name`);
