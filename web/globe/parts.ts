// Works out which part of a rocket, or which sort of spacecraft, an object is, so the globe can draw it.
// The catalogue names the rocket but not the stage. Each rocket leaves the same stage in orbit, so its name is enough.
import type { Kind } from "@/lib/types";

export type StagePart =
  | "core" // a rocket's huge main stage, with two engines
  | "upper" // a second or third stage with one big engine
  | "twin" // an upper stage with two engines
  | "quad" // an upper stage with four nozzles
  | "vernier" // an upper stage with one big engine and four small ones for steering
  | "stub" // a short, wide last stage
  | "kick" // a small liquid stage that gives the last push
  | "fregat" // Russia's Fregat: a ring of round tanks
  | "solid"; // a solid motor: a rounded case and one long nozzle
export type Craft = "satellite" | "drum" | "ship" | "starlink" | "iss";

/** The rest are shares: of its width, or for the joint, of its length. */
interface Details {
  bell?: number; // how wide its main nozzle is
  joint?: number; // how far back its two tanks meet, which depends on the fuel
  front?: number; // how wide its front end is, where the cargo sat
  waist?: number; // how wide its rear tank is, if narrower than the front one
  packs?: boolean; // battery packs beside the engine
}
/** Sizes in metres, engine included. */
export interface Stage extends Details { part: StagePart; long: number; wide: number }
export type Look = Stage | { part: Craft };

const stage = (part: StagePart, long: number, wide: number, details: Details = {}): Stage => ({ part, long, wide, ...details });

// The first match counts. Sizes are published ones, mostly from each rocket's Wikipedia page, unless marked "estimated".
// Nozzles, joints and the like are judged by eye, or from the fuel.
const ORION_38 = stage("solid", 1.34, 0.97, { bell: 0.54 });
const CZ_3 = stage("twin", 12.38, 3, { bell: 0.46, joint: 0.66 }); // hydrogen, so the front tank is much the bigger
const STAGES: [RegExp, Stage][] = [
  [/^CZ-5B\b/, stage("core", 33.16, 5)],

  // One big engine
  [/^FALCON\b/, stage("upper", 13.8, 3.7, { bell: 0.8, joint: 0.58, front: 0.45 })],
  [/^ELECTRON R\/B(?! ?\(2\))/, stage("upper", 2.4, 1.2, { bell: 0.72, joint: 0.55, packs: true })],
  [/^FIREFLY/, stage("upper", 5.37, 1.82, { bell: 0.6, joint: 0.55, front: 1.2 })], // its nose cone was wider than the rocket
  [/^(ZQ|ZHUQUE)-2E\b/, stage("upper", 10, 3.35, { bell: 0.5, joint: 0.48, front: 0.7 })], // length estimated
  [/^(ZQ|ZHUQUE)-3\b/, stage("upper", 12, 4.5, { bell: 0.4, joint: 0.48 })], // length estimated
  [/^CZ-6C\b/, stage("upper", 9, 2.9, { bell: 0.35, joint: 0.55 })], // length estimated
  [/^CZ-12A\b/, stage("upper", 12, 3.8, { bell: 0.42, joint: 0.48 })], // length estimated
  [/^ZK-2\b/, stage("upper", 12, 3.35, { bell: 0.55, joint: 0.55 })], // length estimated
  [/^H-2A\b/, stage("upper", 9.2, 4, { bell: 0.42, joint: 0.5, waist: 0.7 })],
  [/^H-?3\b/, stage("upper", 12, 5.2, { bell: 0.33, joint: 0.55, waist: 0.65 })],
  [/^DELTA 4\b/, stage("upper", 12, 4, { bell: 0.52, joint: 0.45, waist: 0.75 })],
  [/^ATLAS (5 )?CENTAUR/, stage("upper", 12.68, 3.05, { bell: 0.4, joint: 0.66, front: 0.6 })],
  [/^ARIANE 4/, stage("upper", 11.53, 2.66, { bell: 0.38, joint: 0.64 })],
  [/^ARIANE 5\b/, stage("upper", 4.71, 5.4, { bell: 0.2, joint: 0.35, waist: 0.5, front: 0.6 })],
  [/^LVM3\b/, stage("upper", 13.55, 4, { bell: 0.4, joint: 0.45, waist: 0.95 })],
  [/^GSLV\b/, stage("upper", 9.9, 2.8, { bell: 0.4, joint: 0.6 })],
  [/^DELTA [12] R\/B(?! ?\(2\))/, stage("upper", 6, 2.44, { bell: 0.6, waist: 0.6, joint: 0.3 })],

  // Two engines
  [/^CZ-(3[ABC]|7A|8)\b/, CZ_3], // all three rockets carry the same stage
  [/^CZ-8A\b/, { ...CZ_3, wide: 3.35 }],
  [/^CZ-4[ABC]\b/, stage("twin", 14.79, 2.9, { bell: 0.22, joint: 0.5 })],
  [/^CZ-5\b/, stage("twin", 11.54, 5, { bell: 0.3, joint: 0.5, waist: 0.67 })],
  [/^CZ-12\b/, stage("twin", 12, 3.8, { bell: 0.3, joint: 0.55 })], // length estimated
  [/^PSLV\b/, stage("twin", 2.6, 2.02, { bell: 0.33 })], // sources differ
  [/^ATLAS 2 CENTAUR/, stage("twin", 10.1, 3.05, { bell: 0.35, joint: 0.66, front: 0.6 })], // length estimated

  // Four nozzles
  [/^SL-6 R\/B ?\(2\)/, stage("stub", 3.2, 2.4, { bell: 0.4 })], // estimated
  [/^(SL-4|SL-6|SL-26|SOYUZ)\b/, stage("quad", 6.7, 2.66, { joint: 0.45 })],
  [/^CZ-7\b/, stage("quad", 11.5, 3.35, { joint: 0.55 })], // length estimated: sources say 8 and 15.4

  // One engine and four small ones
  [/^CZ-2C\b/, stage("vernier", 7.76, 3.35, { joint: 0.45 })],
  [/^CZ-2D\b/, stage("vernier", 10.9, 3.35, { joint: 0.45 })],
  [/^CZ-2F\b/, stage("vernier", 15.52, 3.35, { joint: 0.45 })],
  [/^(ZQ|ZHUQUE)-2\b/, stage("vernier", 10, 3.35, { joint: 0.48, bell: 0.45 })], // length estimated

  // Short last stages
  [/^SL-3\b/, stage("stub", 2.84, 2.56, { bell: 0.3 })],
  [/^BLOCK DM/, stage("stub", 6.28, 3.7, { bell: 0.35, waist: 0.6 })],

  // Small liquid stages
  [/^FREGAT/, stage("fregat", 1.5, 3.35)],
  [/^VOLGA\b/, stage("kick", 1.03, 3.2)],
  [/^(BREEZE|BRIZ)/, stage("kick", 2.61, 4)],
  [/^(VEGA|AVUM)\b/, stage("kick", 2.04, 2.18)],
  [/^KZ-(1A|11)\b/, stage("kick", 1.2, 1.2)], // length estimated
  [/KICK STAGE|^ELECTRON R\/B ?\(2\)|^(YZ-1S?|CERES-1|VTM)\b/, stage("kick", 0.7, 1.2)], // estimated

  // Solid motors
  [/^(PEGASUS|MINOTAUR|TAURUS)\b/, ORION_38], // all of these end with the same motor
  [/^DELTA \d R\/B ?\(2\)/, stage("solid", 2.03, 1.24, { bell: 0.7 })],
  [/^SS3\b/, stage("solid", 2.8, 1.7, { bell: 0.5 })],
  [/PKM$|^(SCOUT|JIELONG|ZK-1A|GRAVITY-1|CZ-11H?|EPSILON|M-5|SHAVIT|IRIS|QASED|SQX-1)\b/, stage("solid", 2.4, 1.3, { bell: 0.6 })], // estimated
];
const ORDINARY = stage("upper", 8, 2.8, { bell: 0.6 });

const SPACECRAFT: [RegExp, Craft][] = [
  [/^(COSMOS (1?\d{1,3}|2[0-3]\d\d)|METEOR)\b/, "drum"], // Soviet satellites were mostly sealed drums
  [/^(PROGRESS|SOYUZ|SHENZHOU|SZ-|TIANZHOU|CYGNUS)/, "ship"],
];

const match = <T,>(rules: [RegExp, T][], name: string) => rules.find(([pattern]) => pattern.test(name))?.[1];

export function lookOf(kind: Kind, name: string): Look {
  if (kind === "stage") return match(STAGES, name) ?? ORDINARY;
  if (kind === "iss") return { part: "iss" };
  return { part: kind === "burns_up" ? "starlink" : match(SPACECRAFT, name) ?? "satellite" };
}
