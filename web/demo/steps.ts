// The fall of the Long March 5B core stage, 4 November 2022, told from published sources.
import type { Body } from "@/globe/body";
import type { Mode, View } from "@/globe/Globe";
import type { LonLat } from "@/globe/orbit";

export interface Source { label: string; url: string }
export interface Step {
  title: string;
  text: string;
  sources: Source[];
  minute: number; // after 09:00 UTC, when the redrawn path crosses Spain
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
  { kind: "story", title: "The path crosses southern Europe", minute: -3, view: ["object", { az: 0.6, el: 0.55, dist: 0.95 }], text: "4 NOVEMBER. ONE POSSIBLE PATH RUNS OVER SPAIN AND THE MEDITERRANEAN. THE STAGE COULD FALL ANYWHERE ALONG IT, OR ANYWHERE ELSE ON ITS ORBIT.", sources: [EASA, SPACENEWS] },
  { kind: "story", title: "Spain and France restrict their skies", minute: 0, view: ["object", { az: 0.2, el: 0.95, dist: 0.85 }], text: "REPORTED TIMES: SPAIN, 09:38 TO 10:18 LOCAL. FRANCE, SOUTH OF CORSICA, ABOUT 09:30 TO 10:30. SOURCES DIFFER ON SOME DETAILS.", sources: [AEROTIME, SPACENEWS] },
  { kind: "choice", title: "Now it is your call", minute: 1, view: ["object", { az: 0.2, el: 0.6, dist: 0.8 }], text: "PLANES ARE IN THE AIR. THE STAGE MAY OR MAY NOT COME DOWN HERE. CLOSE THE SKY AND DELAY HUNDREDS OF FLIGHTS, OR KEEP IT OPEN AND ACCEPT A SMALL RISK?", sources: [] },
  { kind: "reveal", title: "What happened", minute: 61, view: ["ground", { az: 0.4, el: 0.7, dist: 1.3 }], text: "THE STAGE CAME DOWN OVER THE SOUTH-CENTRAL PACIFIC AT 10:01 UTC. THAT WAS 11:01 IN SPAIN, ABOUT 43 MINUTES AFTER IT REOPENED. THE CLOSURES DELAYED 645 AIRCRAFT BY AN AVERAGE OF 29 MINUTES.", sources: [SPACENEWS, AEROTIME, PAPER] },
];

// An approximate path until the real orbit replaces it: 41.5° orbit, over Spain about 09:00 UTC,
// down in the Pacific at 10:01 UTC.
const RAD = Math.PI / 180;
const START = Date.UTC(2022, 10, 4, 9);
const INC = 41.5 * RAD;
const LAP_MIN = 88.5;
export const demoTime = (minute: number) => START + minute * 60_000;
export const DEMO_LANDS = demoTime(61);
const END_ANGLE = 339.5 * RAD;
const along = (u: number) => Math.atan2(Math.cos(INC) * Math.sin(u), Math.cos(u)) / RAD;

export const demoBody: Body = {
  id: "demo",
  name: "Long March 5B core stage",
  shape: "stage",
  landsAt: DEMO_LANDS,
  at(ms): LonLat {
    const dt = (ms - DEMO_LANDS) / 60_000;
    const u = END_ANGLE + (dt / LAP_MIN) * 2 * Math.PI;
    const lon = -121 + along(u) - along(END_ANGLE) - dt * 0.2507; // the Earth turns beneath it
    return [((((lon + 180) % 360) + 360) % 360) - 180, Math.asin(Math.sin(INC) * Math.sin(u)) / RAD];
  },
};
