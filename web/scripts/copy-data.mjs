// The maps live in ../data, where the airspaces are shared with the predictor. The site serves copies.
import { copyFileSync } from "node:fs";
for (const file of ["airspaces.geojson", "relief.json"])
  copyFileSync(new URL(`../../data/${file}`, import.meta.url), new URL(`../public/${file}`, import.meta.url));
