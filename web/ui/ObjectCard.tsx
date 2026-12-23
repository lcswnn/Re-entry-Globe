import type { Ref } from "react";
import { heightAt, speedAt } from "@/globe/orbit";
import type { Item } from "@/lib/types";
import { ADVICE, LEVEL_WORDS, levelOf, oneDecimalPct, ownerName, place, span, stage, timing, utc } from "@/lib/view";
import { PixelText } from "./pixels";

const WHAT: Record<Item["kind"], string> = {
  stage: "Used rocket stage. Nobody can steer it, and heavy parts may survive the fall.",
  satellite: "Large satellite. Dense parts may survive the fall.",
  burns_up: "Designed to burn up. Little should reach the ground.",
  iss: "Not falling. NASA plans to steer it into a remote stretch of ocean, targeted for late 2030 or early 2031.",
};

interface Props {
  item: Item; now: Date; ground: boolean; canFly: boolean; ref: Ref<HTMLElement>;
  onClose: () => void; onCalculation: () => void; onView: () => void;
}

export function ObjectCard({ item, now, ground, canFly, ref, onClose, onCalculation, onView }: Props) {
  const { fall } = item;
  const s = stage(item, now);
  const top = s === "located" ? fall!.chances[0] : undefined;
  const stats: [string, string][] = [];
  if (fall && s !== "overdue") stats.push(["Estimated re-entry", utc(fall.nominalAt)], ["Margin", `± ${span(fall.marginH)}`]);
  if (s === "located") stats.push(["Most likely spot", place(fall!.lon, fall!.lat)]);
  if (s !== "overdue") {
    stats.push(["Speed", `about ${speedAt(item.orbit, now).toFixed(1)} km/s`], ["Height", `about ${Math.round(heightAt(item.orbit, now) / 5) * 5} km`]);
  }
  stats.push(
    ["Size", item.rcs === null ? "Unknown" : `about ${item.rcs < 10 ? item.rcs.toFixed(1) : Math.round(item.rcs)} m² by radar`],
    ["Mass", "Unknown"],
    ["Owner", ownerName(item.owner)],
    ["Launched", item.launched?.slice(0, 4) ?? "Unknown"],
  );
  return (
    <article id="card" ref={ref} aria-live="polite">
      <button className="close" aria-label="Close card" onClick={onClose}>X</button>
      <h2>{item.name}</h2>
      <p>{WHAT[item.kind]}</p>
      {s === "too_early" && <p className="state"><b>Too early to say where.</b> The margin is still over 12 hours, which is many laps of the Earth.</p>}
      {(s === "overdue" || item.kind === "iss") && <p className="state"><b>{timing(item, now)}</b></p>}
      {top && (
        <div className="call">
          <PixelText text={oneDecimalPct(top.p)} level={levelOf(top.p)} />
          <p><b>{LEVEL_WORDS[levelOf(top.p)]}.</b> Chance it falls over {top.name}, the likeliest airspace.</p>
        </div>
      )}
      {s === "located" && (
        <div className="row">
          <button onClick={onCalculation}>Show the calculation</button>
          {canFly && <button onClick={onView}>{ground ? "Back to object" : "See likely spot"}</button>}
        </div>
      )}
      <dl>{stats.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
      {fall && <p className="note">{ADVICE}</p>}
    </article>
  );
}
