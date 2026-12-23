import { airspaceName } from "@/lib/places";
import type { Item } from "@/lib/types";
import { ADVICE, LEVEL_WORDS, ago, chancesNow, headline, levelOver, stage, timing } from "@/lib/view";
import { LevelMark } from "./pixels";

export type Filter = "all" | "stage" | "satellite";
const FILTERS: [Filter, string][] = [["all", "All"], ["stage", "Rockets"], ["satellite", "Satellites"]];

/** Whether an item is listed, and drawn, with these filters. */
export const isShown = (item: Item, filter: Filter, showBurn: boolean) =>
  (item.kind !== "burns_up" || showBurn) && (filter === "all" || (filter === "stage") === (item.kind === "stage"));

function Row({ item, now, selected, onPick }: { item: Item; now: Date; selected: boolean; onPick: () => void }) {
  const s = stage(item, now);
  const top = s === "located" ? headline(chancesNow(item.fall!, now)) : undefined;
  return (
    <li>
      <button aria-pressed={selected} onClick={onPick}>
        <LevelMark level={top ? levelOver(top) : 0} />
        <span>
          <b>{item.name}</b>
          {timing(item, now)}
          {s === "located" && <><br />{top ? `${LEVEL_WORDS[levelOver(top)]} over ${airspaceName(top)}` : "Outside every airspace"}</>}
          {s === "too_early" && <><br />Too early to say where</>}
        </span>
      </button>
    </li>
  );
}

interface Props {
  open: boolean; items: Item[]; failed: boolean; stale: boolean; updatedAt: string | null; leftOut: number; now: Date; selected: number | null;
  filter: Filter; showBurn: boolean;
  onFilter: (f: Filter) => void; onBurn: () => void; onPick: (norad: number) => void; onHome: () => void;
}

export function LeftBar({ open, items, failed, stale, updatedAt, leftOut, now, selected, filter, showBurn, onFilter, onBurn, onPick, onHome }: Props) {
  const shown = items.filter((i) => isShown(i, filter, showBurn));
  const falling = items.some((i) => i.kind === "stage" || i.kind === "satellite");
  return (
    <aside id="left" className={`panel ${open ? "open" : ""}`} aria-label="Objects and filters">
      <h2>Falling soon</h2>
      <div className="filters" role="group" aria-label="Filter objects">
        {FILTERS.map(([f, label]) => <button key={f} aria-pressed={filter === f} onClick={() => onFilter(f)}>{label}</button>)}
      </div>
      {failed && <p className="empty">Live objects could not be loaded. Play the demo while we retry.</p>}
      {!failed && !falling && (
        <p className="empty">
          {stale ? `No current predictions.${updatedAt ? ` Last updated ${ago(updatedAt, now)}.` : ""}`
            : "Nothing we track is predicted to fall in the next 30 days."} Play the demo to see how it works.
        </p>
      )}
      {falling && !shown.length && <p className="empty">Nothing of this kind right now.</p>}
      <ul id="list">
        {shown.map((i) => <Row key={i.norad} item={i} now={now} selected={i.norad === selected} onPick={() => onPick(i.norad)} />)}
      </ul>
      {!failed && !stale && leftOut > 0 && <p className="note">{leftOut === 1 ? "1 object" : `${leftOut} objects`} could not be predicted.</p>}
      {falling && <p className="note">{ADVICE}</p>}
      <button id="burn" aria-pressed={showBurn} onClick={onBurn}>{showBurn ? "Hide" : "Show"} objects designed to burn up</button>
      <button id="home" onClick={onHome}>Whole Earth view</button>
    </aside>
  );
}
