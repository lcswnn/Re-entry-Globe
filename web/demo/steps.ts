// The fall of the Long March 5B core stage, 4 November 2022, told from published sources.
import { type Body, type Dot, dotted, follow } from "@/globe/body";
import type { View } from "@/globe/camera";
import type { Mode } from "@/globe/Globe";
import { lookOf } from "@/globe/parts";
import type { Fall } from "@/lib/types";
import { HINDCAST } from "@/lib/results";
import hindcast from "./hindcast.json";

type Track = Fall["track"];

export interface Source { label: string; url: string }
export interface Step {
  title: string;
  text: string;
  sources: Source[];
  minute: number; // after 09:00 UTC; its path crosses Spain at 08:58
  view: [mode: Exclude<Mode, "home">, view: View];
  kind: "story" | "choice" | "reveal" | "why";
}

const SPACENEWS = { label: "SpaceNews", url: "https://spacenews.com/long-march-5b-stage-reenters-over-pacific-ocean-after-forcing-airspace-closures-in-europe/" };
const EASA = { label: "EASA bulletin, since withdrawn", url: "https://ad.easa.europa.eu/blob/EASA_SIB_2022_09_withdrawn.pdf/SIB_2022-09_1" };
const AEROTIME = { label: "AeroTime", url: "https://www.aerotime.aero/articles/32577-spain-france-airspace-closure" };
const PAPER = { label: "Wright, Boley and Byers, 2025", url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC11757734/" };

/** A small chance as "1 in so many", to the nearest 5. */
export const oneIn = (p: number) => `1 in ${Math.round(1 / p / 5) * 5}`;

export const STEPS: Step[] = [
  { kind: "story", title: "A rocket stage with no way to steer", minute: -52, view: ["object", {}], text: "NOVEMBER 2022. THE CORE STAGE OF A LONG MARCH 5B ROCKET IS CIRCLING EARTH. IT WEIGHS ABOUT 21 TONNES. IT WILL FALL ON ITS OWN, AND NOBODY CONTROLS WHERE.", sources: [SPACENEWS] },
  { kind: "story", title: "Europe is warned", minute: -24, view: ["object", { az: -0.5, el: 0.4, dist: 0.4 }], text: "3 NOVEMBER. EUROPE'S AVIATION SAFETY AGENCY ISSUES A BULLETIN. IT ADVISES A BUFFER OF 70 TO 120 KM ON EACH SIDE OF THE EXPECTED PATH.", sources: [EASA] },
  { kind: "story", title: "The path crosses southern Europe", minute: -5, view: ["object", { az: 0.6, el: 0.55, dist: 0.4 }], text: "4 NOVEMBER. ONE POSSIBLE PATH RUNS OVER SPAIN AND THE MEDITERRANEAN. THE STAGE COULD FALL ANYWHERE ALONG IT, OR ANYWHERE ELSE ON ITS ORBIT.", sources: [EASA, SPACENEWS] },
  { kind: "story", title: "Spain and France restrict their skies", minute: -2, view: ["object", { az: 0.2, el: 0.65, dist: 0.45 }], text: "REPORTED TIMES: SPAIN, 09:38 TO 10:18 LOCAL. FRANCE, SOUTH OF CORSICA, ABOUT 09:30 TO 10:30. SOURCES DIFFER ON SOME DETAILS.", sources: [AEROTIME, SPACENEWS] },
  { kind: "choice", title: "Now it is your call", minute: -1, view: ["object", { az: 0.2, el: 0.6, dist: 0.35 }], text: "PLANES ARE IN THE AIR, AND THE STAGE IS ABOUT TO PASS OVER SPAIN. CLOSE THE SKY AND DELAY HUNDREDS OF FLIGHTS, OR KEEP IT OPEN AND ACCEPT A SMALL RISK?", sources: [PAPER] },
  { kind: "reveal", title: "What happened", minute: 61, view: ["ground", { az: 0.4, el: 0.7, dist: 0.7 }], text: "THE STAGE FELL OVER THE SOUTH-CENTRAL PACIFIC AT 10:01 UTC, ABOUT 43 MINUTES AFTER SPAIN REOPENED. THE CLOSURES DELAYED 645 AIRCRAFT BY AN AVERAGE OF 29 MINUTES.", sources: [SPACENEWS, AEROTIME, PAPER] },
  { kind: "why", title: `Why close for ${oneIn(HINDCAST.spainWhileClosed)}?`, minute: 61, view: ["ground", { az: 0.4, el: 0.7, dist: 0.7 }], text: "THE STAGE WOULD CROSS SPAIN IN ABOUT TWO MINUTES, AND IT COULD HAVE FALLEN AT ANY TIME OVER SEVEN HOURS. SPAIN AND FRANCE CLOSED BECAUSE THE HARM COULD HAVE BEEN SEVERE, NOT BECAUSE A HIT WAS LIKELY.", sources: [SPACENEWS, AEROTIME, EASA] },
];

const START = Date.UTC(2022, 10, 4, 9);
export const demoTime = (minute: number) => START + minute * 60_000;
export const DEMO_LANDS = demoTime(61);

/** The stage's real orbit, with its fall set to the reported time. */
export const demoBody: Body = {
  id: "demo",
  name: "Long March 5B core stage",
  look: lookOf("stage", "CZ-5B R/B"),
  landsAt: DEMO_LANDS,
  ...follow(hindcast.track as Track, DEMO_LANDS),
};

/** The path drawn at a step. Until the reveal it stops a few minutes ahead, so it cannot give the ending away. */
export function demoPath(step: number): Dot[] {
  const { kind, minute } = STEPS[step];
  return kind === "reveal" || kind === "why"
    ? dotted(demoBody, demoTime(-60), DEMO_LANDS)
    : dotted(demoBody, demoTime(-60), demoTime(minute + 12));
}
