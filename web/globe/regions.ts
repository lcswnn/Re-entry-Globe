// Puts a place into words: over a country, off its coast, or over an ocean.
import { feature } from "topojson-client";
import atlas from "world-atlas/countries-50m.json";
import type { LonLat } from "./orbit";
import { apart } from "./orbit";
import type { World } from "./smooth";

const OFF_COAST = 4.5; // degrees, about 500 km

// The map's shortened names, and those that need "the".
const FULL: Record<string, string> = {
  "United States of America": "the United States", "United Kingdom": "the United Kingdom", "United Arab Emirates": "the United Arab Emirates",
  Philippines: "the Philippines", Netherlands: "the Netherlands", Maldives: "the Maldives", Bahamas: "the Bahamas", Seychelles: "the Seychelles",
  "Marshall Is.": "the Marshall Islands", "N. Mariana Is.": "the Northern Mariana Islands", "U.S. Virgin Is.": "the US Virgin Islands",
  "S. Geo. and the Is.": "South Georgia", "Br. Indian Ocean Ter.": "the Chagos Islands", "Pitcairn Is.": "the Pitcairn Islands",
  "Falkland Is.": "the Falkland Islands", "Cayman Is.": "the Cayman Islands", "British Virgin Is.": "the British Virgin Islands",
  "Turks and Caicos Is.": "the Turks and Caicos Islands", "S. Sudan": "South Sudan", "Solomon Is.": "the Solomon Islands",
  "St. Vin. and Gren.": "St Vincent and the Grenadines", "Cook Is.": "the Cook Islands", "W. Sahara": "Western Sahara",
  Macedonia: "North Macedonia", "Wallis and Futuna Is.": "Wallis and Futuna", "Fr. Polynesia": "French Polynesia",
  "Fr. S. Antarctic Lands": "the French Southern Lands", "Eq. Guinea": "Equatorial Guinea", "Dominican Rep.": "the Dominican Republic",
  "Faeroe Is.": "the Faroe Islands", "N. Cyprus": "Cyprus", "Dem. Rep. Congo": "DR Congo", "Central African Rep.": "the Central African Republic",
  "Bosnia and Herz.": "Bosnia and Herzegovina", "Indian Ocean Ter.": "Christmas Island", "Heard I. and McDonald Is.": "Heard Island",
  "Ashmore and Cartier Is.": "Australia", "Antigua and Barb.": "Antigua and Barbuda", "Siachen Glacier": "the Himalayas",
};

type Ring = number[][];
/** An outline that crosses the date line jumps from 180° to -180°. This lets it run on past 180° instead.
 *  One that goes all the way round, as Antarctica's does, is closed through the pole. */
function unwrapped(ring: Ring): Ring {
  let turn = 0;
  const line = ring.map(([x, y], i) => {
    const step = i ? x - ring[i - 1][0] : 0;
    if (Math.abs(step) > 180) turn -= Math.sign(step) * 360;
    return [x + turn, y];
  });
  const pole = 90 * Math.sign(ring[0][1]);
  return turn ? [...line, [line[line.length - 1][0], pole], [line[0][0], pole]] : line;
}

const world = atlas as unknown as World;
const parts = feature(world, world.objects.countries).features.flatMap(({ geometry, properties }) => {
  const short = (properties as { name: string }).name, name = FULL[short] ?? short;
  const shapes = geometry.type === "Polygon" ? [geometry.coordinates] : geometry.type === "MultiPolygon" ? geometry.coordinates : [];
  return shapes.map((shape) => {
    const rings = shape.map(unwrapped);
    const points = rings.flat(), lats = points.map((p) => p[1]); // every ring: Antarctica's coast is stored as a hole
    return { name, rings, points, south: Math.min(...lats), north: Math.max(...lats) };
  });
});

const crossings = (lon: number, lat: number, ring: Ring) => ring.reduce((n, [x, y], i) => {
  const [px, py] = ring[i ? i - 1 : ring.length - 1];
  return n + Number(y > lat !== py > lat && lon < ((px - x) * (lat - y)) / (py - y) + x);
}, 0);

function ocean([lon, lat]: LonLat): string {
  if (lat > 66) return "the Arctic Ocean";
  if (lat < -60) return "the Southern Ocean";
  const half = lat < 0 ? "South" : "North";
  if (lon >= 20 && lon < (lat < 0 ? 146 : 100)) return "the Indian Ocean";
  return lon < 20 && lon >= (lat > 10 ? -100 : -70) ? `the ${half} Atlantic` : `the ${half} Pacific`;
}

/** Such as "over Morocco", "off Morocco" or "over the South Pacific". */
export function regionOf(spot: LonLat): string {
  const [lon, lat] = spot;
  const over = parts.find(({ rings, south, north }) => lat >= south && lat <= north && [lon - 360, lon, lon + 360].some((x) => rings.reduce((n, r) => n + crossings(x, lat, r), 0) % 2));
  if (over) return `over ${over.name}`;
  let nearest = OFF_COAST, name = "";
  for (const { name: country, points, south, north } of parts) {
    if (lat < south - nearest || lat > north + nearest) continue;
    for (const [x, y] of points) {
      if (Math.abs(y - lat) > nearest) continue;
      const far = apart(spot, [x, y]);
      if (far < nearest) { nearest = far; name = country; }
    }
  }
  return name ? `off ${name}` : `over ${ocean(spot)}`;
}
