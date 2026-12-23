// Results worked out ahead of time and published with the site. null until each has been run.

/** The physics model against past falls; see docs/backtest-physics-1.md. */
export const BACKTEST: { objects: number; predictions: number; insideWindow: number; medianErrorPct: number } | null = null;

/** The model run on the rocket stage's last orbit published before 08:00 UTC, 4 November 2022. */
export const HINDCAST: { spain: number; france: number; orbitAt: string; model: string; runOn: string } | null = null;
