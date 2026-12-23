// The fall of the Long March 5B core stage, 4 November 2022, told from published sources.
import { type Body, type Dot, dotted, follow } from "@/globe/body";
import type { Mode, View } from "@/globe/Globe";
import type { Fall } from "@/lib/types";
import hindcast from "./hindcast.json";

type Track = Fall["track"];

export interface Source { label: string; url: string }
export interface Step {
  title: string;
  text: string;
  sources: Source[];
  minute: number; // after 09:00 UTC; its path crosses Spain at 08:58
  view: [mode: Exclude<Mode, "home">, view: View];
  kind: "story" | "choice" | "reveal";
}

const SPACENEWS = { label: "SpaceNews", url: "https://spacenews.com/long-march-5b-stage-reenters-over-pacific-ocean-after-forcing-airspace-closures-in-europe/" };
const EASA = { label: "EASA bulletin, since withdrawn", url: "https://ad.easa.europa.eu/blob/EASA_SIB_2022_09_withdrawn.pdf/SIB_2022-09_1" };
const AEROTIME = { label: "AeroTime", url: "https://www.aerotime.aero/articles/32577-spain-france-airspace-closure" };
const PAPER = { label: "Wright, Boley and Byers, 2025", url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC11757734/" };

export const STEPS: Step[] = [
  { kind: "story", title: "A rocket stage with no way to steer", minute: -52, view: ["object", {}], text: "NOVEMBER 2022. THE CORE STAGE OF A LONG MARCH 5B ROCKET IS CIRCLING EARTH. IT WEIGHS ABOUT 21 TONNES. IT WILL FALL ON ITS OWN, AND NOBODY CONTROLS WHERE.", sources: [SPACENEWS] },
  { kind: "story", title: "Europe is warned", minute: -24, view: ["object", { az: -0.5, el: 0.4, dist: 1.15 }], text: "3 NOVEMBER. EUROPE'S AVIATION SAFETY AGENCY ISSUES A BULLETIN. IT ADVISES A BUFFER OF 70 TO 120 KM ON EACH SIDE OF THE EXPECTED PATH.", sources: [EASA] },
  { kind: "story", title: "The path crosses southern Europe", minute: -5, view: ["object", { az: 0.6, el: 0.55, dist: 0.95 }], text: "4 NOVEMBER. ONE POSSIBLE PATH RUNS OVER SPAIN AND THE MEDITERRANEAN. THE STAGE COULD FALL ANYWHERE ALONG IT, OR ANYWHERE ELSE ON ITS ORBIT.", sources: [EASA, SPACENEWS] },
  { kind: "story", title: "Spain and France restrict their skies", minute: -2, view: ["object", { az: 0.2, el: 0.95, dist: 0.85 }], text: "REPORTED TIMES: SPAIN, 09:38 TO 10:18 LOCAL. FRANCE, SOUTH OF CORSICA, ABOUT 09:30 TO 10:30. SOURCES DIFFER ON SOME DETAILS.", sources: [AEROTIME, SPACENEWS] },
  { kind: "choice", title: "Now it is your call", minute: -1, view: ["object", { az: 0.2, el: 0.6, dist: 0.8 }], text: "PLANES ARE IN THE AIR. THE STAGE MAY OR MAY NOT COME DOWN HERE. CLOSE THE SKY AND DELAY HUNDREDS OF FLIGHTS, OR KEEP IT OPEN AND ACCEPT A SMALL RISK?", sources: [] },
  { kind: "reveal", title: "What happened", minute: 61, view: ["ground", { az: 0.4, el: 0.7, dist: 1.3 }], text: "THE STAGE CAME DOWN OVER THE SOUTH-CENTRAL PACIFIC AT 10:01 UTC. THAT WAS 11:01 IN SPAIN, ABOUT 43 MINUTES AFTER IT REOPENED. THE CLOSURES DELAYED 645 AIRCRAFT BY AN AVERAGE OF 29 MINUTES.", sources: [SPACENEWS, AEROTIME, PAPER] },
];

const START = Date.UTC(2022, 10, 4, 9);
export const demoTime = (minute: number) => START + minute * 60_000;
export const DEMO_LANDS = demoTime(61);

/** The stage's real orbit, with its fall set to the reported time. */
export const demoBody: Body = {
  id: "demo",
  name: "Long March 5B core stage",
  shape: "stage",
  landsAt: DEMO_LANDS,
  at: follow(hindcast.track as Track),
};

/** The path drawn at a step. Until the reveal it stops a few minutes ahead, so it cannot give the ending away. */
export function demoPath(step: number): Dot[] {
  const { kind, minute } = STEPS[step];
  return kind === "reveal"
    ? dotted(demoBody.at, demoTime(-60), DEMO_LANDS, DEMO_LANDS)
    : dotted(demoBody.at, demoTime(-60), demoTime(minute + 12));
}
