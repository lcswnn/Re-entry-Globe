// Results worked out ahead of time and published with the site.
import hindcast from "@/demo/hindcast.json";

/** The physics model against falls it had no part in shaping; see docs/backtest-physics-5.md. */
export const BACKTEST = { objects: 91, predictions: 491, insideWindow: 0.961, medianErrorPct: 8.7 };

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
