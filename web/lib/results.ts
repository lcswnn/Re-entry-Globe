// Results worked out ahead of time and published with the site.
import hindcast from "@/demo/hindcast.json";

/** The physics model against falls it had no part in shaping; see docs/backtest-physics-5.md. */
export const BACKTEST = {
  objects: 91, predictions: 491, insideWindow: 0.961, medianErrorPct: 8.7, withinRule: 0.768,
  // withinRule: the share of guesses within 20% of the time left
  marks: [
    { hours: 240, insideWindow: 0.951, medianErrorPct: 6.6, medianErrorH: 15.9, withinRule: 0.852 },
    { hours: 72, insideWindow: 0.987, medianErrorPct: 7.0, medianErrorH: 5.0, withinRule: 0.947 },
    { hours: 24, insideWindow: 0.965, medianErrorPct: 8.2, medianErrorH: 2.0, withinRule: 0.849 },
    { hours: 12, insideWindow: 0.978, medianErrorPct: 7.3, medianErrorH: 0.87, withinRule: 0.787 },
    { hours: 6, insideWindow: 0.944, medianErrorPct: 10.5, medianErrorH: 0.63, withinRule: 0.73 },
    { hours: 3, insideWindow: 0.944, medianErrorPct: 20.0, medianErrorH: 0.6, withinRule: 0.5 },
  ],
};

const MINUTE = 60_000;
const toMinute = (when: string) => Math.round(Date.parse(when) / MINUTE) * MINUTE;

/** The model run on the 2022 rocket stage's last orbit published before 08:00 UTC, 4 November; see hindcast.py. */
export const HINDCAST = {
  spain: hindcast.spain,
  france: hindcast.france,
  spainWhileClosed: hindcast.spainWhileClosed, // between 08:38 and 09:18 UTC only
  orbitAt: toMinute(hindcast.orbitAt),
  guess: toMinute(hindcast.nominalAt),
  low: toMinute(hindcast.lowAt),
  high: toMinute(hindcast.highAt),
};

/** EASA's bulletin of 3 November 2022: a window, and when the stage would be over each airspace. It gave no chances. */
const EASA_WINDOW_MIN = 634; // 08:03 to 18:37 UTC
const EASA_OVER_SPAIN_S = 126 + 104 + 201; // Madrid and Barcelona from 08:59 and from 10:30, Canarias from 13:31
export const EUROPE = { windowH: EASA_WINDOW_MIN / 60, spain: EASA_OVER_SPAIN_S / 60 / EASA_WINDOW_MIN };
