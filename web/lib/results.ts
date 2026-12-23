// Results worked out ahead of time and published with the site.
import hindcast from "@/demo/hindcast.json";

/** The physics model against falls it had no part in shaping; see docs/backtest-physics-3.md. */
export const BACKTEST = { objects: 91, predictions: 491, insideWindow: 0.967, medianErrorPct: 9.8 };

/** The model run on the 2022 rocket stage's last orbit published before 08:00 UTC, 4 November; see hindcast.py. */
export const HINDCAST = { spain: hindcast.spain, france: hindcast.france };
