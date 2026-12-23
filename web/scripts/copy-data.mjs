// The airspace map lives in ../data, shared with the predictor. The site serves a copy.
import { copyFileSync } from "node:fs";
copyFileSync(new URL("../../data/airspaces.geojson", import.meta.url), new URL("../public/airspaces.geojson", import.meta.url));
