// Dots that fill an airspace, used to light it up on the globe.
import type { LonLat } from "./orbit";

type Ring = number[][];
interface Collection {
  features: { properties: { id: string }; geometry: { coordinates: Ring[][] } }[];
}

const POINTS = 90000; // spread evenly over the whole Earth

function inside(x: number, y: number, ring: Ring): boolean {
  let hit = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit;
  }
  return hit;
}

export class Airspaces {
  private shapes: Map<string, Ring[][]>;
  private made = new Map<string, LonLat[]>();

  constructor(data: Collection) {
    this.shapes = new Map(data.features.map((f) => [f.properties.id, f.geometry.coordinates]));
  }

  dots(id: string): LonLat[] {
    let dots = this.made.get(id);
    if (!dots) this.made.set(id, (dots = this.fill(this.shapes.get(id) ?? [])));
    return dots;
  }

  private fill(polygons: Ring[][]): LonLat[] {
    return polygons.flatMap(([outer, ...holes]) => {
      const lons = outer.map((p) => p[0]), lats = outer.map((p) => p[1]);
      const west = Math.min(...lons), east = Math.max(...lons);
      // Points run from north to south, so only a slice of them can be in range.
      const index = (lat: number) => ((1 - Math.sin((lat * Math.PI) / 180)) / 2) * POINTS;
      const found: LonLat[] = [];
      for (let i = Math.max(0, Math.floor(index(Math.max(...lats)))); i < Math.min(POINTS, index(Math.min(...lats))); i++) {
        const lon = ((((i * 137.50776405) % 360) + 360) % 360) - 180;
        if (lon < west || lon > east) continue;
        const lat = (Math.asin(1 - (2 * (i + 0.5)) / POINTS) * 180) / Math.PI;
        if (inside(lon, lat, outer) && !holes.some((h) => inside(lon, lat, h))) found.push([lon, lat]);
      }
      return found;
    });
  }
}
