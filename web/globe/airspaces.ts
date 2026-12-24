// Which airspace a place is in, and the levels along a path.
import type { Level } from "@/lib/types";
import type { Glow } from "./body";

type Ring = number[][];
interface Collection {
  features: { properties: { id: string; area_km2: number }; geometry: { coordinates: Ring[][] } }[];
}

function inside(x: number, y: number, ring: Ring): boolean {
  let hit = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit;
  }
  return hit;
}

export class Airspaces {
  private parts: { id: string; rings: Ring[]; west: number; east: number; south: number; north: number }[];

  constructor(data: Collection) {
    // Smallest first, as in the predictor's airspace.py: where airspaces overlap, the smallest counts.
    this.parts = data.features.toSorted((a, b) => a.properties.area_km2 - b.properties.area_km2).flatMap((f) =>
      f.geometry.coordinates.map((rings) => {
        const lons = rings[0].map((p) => p[0]), lats = rings[0].map((p) => p[1]);
        return { id: f.properties.id, rings, west: Math.min(...lons), east: Math.max(...lons), south: Math.min(...lats), north: Math.max(...lats) };
      }));
  }

  /** The airspace over a place, or null. */
  at(lon: number, lat: number): string | null {
    return this.parts.find(({ rings: [outer, ...holes], west, east, south, north }) =>
      lon >= west && lon <= east && lat >= south && lat <= north && inside(lon, lat, outer) && !holes.some((h) => inside(lon, lat, h)))?.id ?? null;
  }
}

/** The level of the airspace under each point of the possible path. */
export function levelsAlong(path: Glow[], lit: { id: string; level: Level }[], airspaces: Airspaces): Level[] {
  const levels = new Map(lit.map((l) => [l.id, l.level]));
  return path.map(({ lon, lat }) => (levels.size && levels.get(airspaces.at(lon, lat) ?? "")) || 0);
}
