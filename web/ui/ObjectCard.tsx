import type { ReactNode, Ref } from "react";
import { guessSpot } from "@/globe/body";
import { EARTH_RADIUS, type LonLat, apart, heightAt, speedAt } from "@/globe/orbit";
import { HUGE, earthShare } from "@/lib/places";
import type { Item } from "@/lib/types";
import { ACT, ADVICE, LEVEL_WORDS, ago, chancesNow, dayOf, dayVerdict, downChance, downWords, headline, levelOver, oneDecimalPct, ownerName, piecesWhy, piecesWords, place, span, stage, timing, utc, verdict, weight } from "@/lib/view";
import type { RegionOf } from "./LeftBar";
import { PixelText } from "./pixels";

const WHAT: Record<Item["kind"], string> = {
  stage: "Used rocket stage. Nobody can steer it.",
  satellite: "Large satellite.",
  burns_up: "Designed to burn up. Little should reach the ground.",
  iss: "Not falling. NASA plans to steer it into a remote stretch of ocean, targeted for late 2030 or early 2031.",
};

const SOURCES = { "Space-Track": "Space-Track", GCAT: "GCAT, a public catalogue" };

/** Kilometres between two places, no finer than the estimate deserves. */
const distance = (a: LonLat, b: LonLat) => (Math.round((apart(a, b) * Math.PI * EARTH_RADIUS) / 180 / 100) * 100).toLocaleString("en-GB");

interface Props {
  item: Item; now: Date; regionOf: RegionOf | null; ground: boolean; canFly: boolean; ref: Ref<HTMLElement>; hidden: boolean;
  timeDial: ReactNode; // on phones, where there is no room for it under the globe
  onClose: () => void; onCalculation: () => void; onView: () => void;
}

export function ObjectCard({ item, now, regionOf, ground, canFly, ref, hidden, timeDial, onClose, onCalculation, onView }: Props) {
  const { fall } = item;
  const report = item.down?.report;
  const day = item.down?.day;
  const s = stage(item, now);
  const chances = s === "located" ? chancesNow(fall!, now) : [];
  const downBy = downChance(item, now);
  const maybeDown = downBy >= 0.05 && (s === "located" || s === "too_early");
  const lands = piecesWords(item, now);
  const guess = s === "fallen" && !report?.spot && guessSpot(item);
  const over = (spot: LonLat) => (regionOf ? `${regionOf(spot)}, ` : "");
  const top = headline(chances);
  const likeliest = chances[0];
  const huge = top && HUGE[top.id];
  const about: string[] = [];
  if (top && top.id !== likeliest.id) about.push(`${likeliest.name} is likelier, at ${oneDecimalPct(likeliest.p)}, but that is normal for its size.`);
  if (huge) about.push(`${top.name} covers ${huge.area} million km² of ${huge.where}, about ${earthShare(huge.area)}% of the Earth's surface.`);
  if (top && top.p >= ACT && levelOver(top) === 1) about.push("For an area that big, this chance is not unusual.");
  const stats: [string, string][] = [];
  if (fall && s === "passed") stats.push(["Estimated re-entry", utc(fall.nominalAt)], ["Window ends", utc(fall.highAt)]);
  if (fall && (s === "located" || s === "too_early")) stats.push(["Estimated re-entry", utc(fall.nominalAt)], ["Margin", `± ${span(fall.marginH)}`]);
  if (maybeDown) stats.push(["Down already", downWords(downBy)]);
  if (s === "located") stats.push(["Most likely spot", place(fall!.lon, fall!.lat)]);
  if (report && fall) {
    const { missedBy, held } = verdict(fall, report);
    stats.push(["Our last guess", utc(fall.nominalAt)], ["Missed by", missedBy], ["Inside our window", held ? "Yes" : "No"]);
    const spot = guessSpot(item);
    if (spot) stats.push(["Our likeliest spot", place(...spot)]);
    if (spot && report.spot) stats.push(["Distance apart", `about ${distance(spot, report.spot)} km`]);
  } else if (fall && (s === "fallen" || s === "unconfirmed")) {
    const spot = guessSpot(item);
    stats.push(["Our estimate", utc(fall.nominalAt)], ["Margin", `± ${span(fall.marginH)}`]);
    if (spot) stats.push(["Our likeliest spot", place(...spot)]);
    if (day) {
      const { missedBy, held } = dayVerdict(fall, day);
      stats.push(["How close", missedBy], ["Inside our window", held === null ? "Time not known" : held ? "Yes" : "No"]);
    }
  }
  if (s === "located" || s === "too_early" || s === "no_prediction") {
    stats.push(["Speed", `about ${speedAt(item.orbit, now).toFixed(1)} km/s`], ["Height", `about ${Math.round(heightAt(item.orbit, now) / 5) * 5} km`]);
  }
  stats.push(
    ["Size", item.rcs === null ? "Unknown" : `about ${item.rcs < 10 ? item.rcs.toFixed(1) : Math.round(item.rcs)} m² by radar`],
    ["Mass", item.pieces?.massKg ? `${weight(item.pieces.massKg)} empty` : "Unknown"],
    ["Owner", ownerName(item.owner)],
    ["Launched", item.launched?.slice(0, 4) ?? "Unknown"],
  );
  return (
    <article id="card" ref={ref} hidden={hidden} aria-live="polite">
      <button className="close" aria-label="Close card" onClick={onClose}>X</button>
      <h2>{item.name}</h2>
      <p className="what">{WHAT[item.kind]}</p>
      {s === "too_early" && <p className="state"><b>Too early to say where.</b> The margin is still over 12 hours, which is many laps of the Earth.</p>}
      {s === "passed" && <p className="state"><b>{timing(item, now)}.</b> Its likeliest moment has passed, but no fall has been reported yet. Reports often come hours later. This estimate will hardly move until a newer orbit arrives.</p>}
      {report?.spot && <p className="state"><b>{timing(item, now)}</b>, {report.windowMin !== null && `± ${span(report.windowMin / 60)}, `}{over(report.spot)}near {place(...report.spot, report.source === "GCAT" ? 0 : 1)}, says {SOURCES[report.source]}. Surviving pieces can land hundreds of kilometres further along its path.</p>}
      {report && !report.spot && <p className="state"><b>{timing(item, now)}</b>, says {SOURCES[report.source]}. It gives no place.</p>}
      {item.down && !report && day && <p className="state"><b>{timing(item, now)}</b>, says the public satellite catalogue. It gives only the day, not the time or the place.</p>}
      {item.down && !report && !day && <p className="state"><b>{timing(item, now)}.</b> It gets no more predictions.</p>}
      {guess && <p className="state"><b>Our best guess for where: {over(guess)}near {place(...guess)}.</b> It covers nearly 8 km every second, so with a margin of ± {span(fall!.marginH)} it could have been far from there.</p>}
      {s === "unconfirmed" && <p className="state"><b>No fall confirmed.</b> Our window closed on {utc(fall!.highAt)}, but no report or catalogue says it came down, so it does not count as a fall.</p>}
      {(s === "overdue" || item.kind === "iss") && <p className="state"><b>{timing(item, now)}</b></p>}
      {top && (
        <div className="call">
          <PixelText text={oneDecimalPct(top.p)} level={levelOver(top)} dot={timeDial ? 3 : 6} />
          <p><b>{LEVEL_WORDS[levelOver(top)]}.</b> Chance it falls over {top.name}{top.id === likeliest.id && ", the likeliest airspace"}{maybeDown && ", if it is still up"}.</p>
        </div>
      )}
      {timeDial}
      {about.length > 0 && <p className="about">{about.join(" ")}</p>}
      {s === "located" && (
        <div className="row">
          <button onClick={onCalculation}>Show the calculation</button>
          {canFly && <button onClick={onView}>{ground ? "Back to object" : "See likely spot"}</button>}
        </div>
      )}
      {lands && <p className="state pieces"><b>{lands}.</b> {piecesWhy(item.pieces!)} This is our estimate, not a report.</p>}
      <dl>{stats.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
      {report && fall && <p className="note">Our last guess was made {span((Date.parse(report.at) - Date.parse(fall.madeAt)) / 3600_000)} before it fell. {ADVICE}</p>}
      {fall && !report && item.down && <p className="note">This is our last estimate from before {dayOf(day!)} began, made {utc(fall.madeAt)}. {ADVICE}</p>}
      {fall && !item.down && <p className="note">Predicted {ago(fall.madeAt, now)}.{fall.outdated && " The newest orbit could not be used, so this may be out of date."} {ADVICE}</p>}
    </article>
  );
}
