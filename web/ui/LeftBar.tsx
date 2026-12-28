import type { CSSProperties, ReactNode } from "react";
import { airspaceName } from "@/lib/places";
import { MARKS, along, reach } from "@/lib/scale";
import type { Item } from "@/lib/types";
import { ADVICE, LEVEL_WORDS, ago, chancesNow, countdown, headline, isPast, levelOver, stage, utc } from "@/lib/view";
import { LevelMark } from "./pixels";

export type Filter = "all" | "stage" | "satellite";
const FILTERS: [Filter, string][] = [["all", "All"], ["stage", "Rockets"], ["satellite", "Satellites"]];

/** Whether an item is listed, and drawn, with these filters. */
export const isShown = (item: Item, filter: Filter, showBurn: boolean) =>
  (item.kind !== "burns_up" || showBurn) && (filter === "all" || (filter === "stage") === (item.kind === "stage"));

const pct = (x: number) => `${(x * 100).toFixed(2)}%`;

interface RowProps { item: Item; now: Date; selected: boolean; onPick: () => void; onHover: (over: boolean) => void }

function Row({ item, now, selected, onPick, onHover }: RowProps) {
  const s = stage(item, now);
  const top = s === "located" ? headline(chancesNow(item.fall!, now)) : undefined;
  const level = top ? levelOver(top) : 0;
  const [when, margin] = countdown(item, now);
  const span = margin && reach(item, now);
  const past = isPast(item, now);
  return (
    <li>
      <button aria-pressed={selected} onClick={onPick} onFocus={() => onHover(true)} onBlur={() => onHover(false)}
        onPointerEnter={(e) => { if (e.pointerType === "mouse") onHover(true); }} onPointerLeave={() => onHover(false)}>
        <LevelMark level={level} />
        <span className={margin ? "facts" : past ? "facts plain past" : "facts plain"}>
          <b>{item.name}</b>
          <span className="when">{when}{margin && <span className="hear">, </span>}</span>
          {s === "located" && <span className="where">{top ? `${LEVEL_WORDS[level]} over ${airspaceName(top)}` : "Outside every airspace"}</span>}
          {past && <span className="where">{item.fall ? `We estimated ${utc(item.fall.nominalAt)}` : "No estimate to compare yet"}</span>}
          {margin && <span className="margin">{margin}</span>}
          {span && (
            <span className={`window level${level}`} aria-hidden="true" style={{ "--from": pct(span.from), "--to": pct(span.to), "--best": pct(span.best) } as CSSProperties}>
              <i /><i />
            </span>
          )}
        </span>
      </button>
    </li>
  );
}

interface Props {
  open: boolean; items: Item[]; failed: boolean; stale: boolean; updatedAt: string | null; leftOut: number; now: Date; selected: number | null;
  filter: Filter; showBurn: boolean;
  onFilter: (f: Filter) => void; onBurn: () => void; onPick: (norad: number) => void; onHover: (norad: number | null) => void; onHome: () => void;
}

export function LeftBar({ open, items, failed, stale, updatedAt, leftOut, now, selected, filter, showBurn, onFilter, onBurn, onPick, onHover, onHome }: Props) {
  const shown = items.filter((i) => isShown(i, filter, showBurn));
  const falling = items.some((i) => !isPast(i, now) && (i.kind === "stage" || i.kind === "satellite"));
  const early = shown.filter((i) => stage(i, now) === "too_early");
  const past = shown.filter((i) => isPast(i, now));
  const staying = shown.filter((i) => !i.fall && !i.down);
  const soon = shown.filter((i) => !early.includes(i) && !staying.includes(i) && !past.includes(i));
  const rows = (some: Item[], title?: ReactNode) => some.length > 0 && (
    <>
      {title && <li className="group">{title}</li>}
      {some.map((i) => <Row key={i.norad} item={i} now={now} selected={i.norad === selected} onPick={() => onPick(i.norad)} onHover={(over) => onHover(over ? i.norad : null)} />)}
    </>
  );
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
      {soon.length + early.length > 0 && (
        <div className="marks" aria-hidden="true">{MARKS.map(([h, label]) => <span key={h} style={{ left: pct(along(h)) }}>{label}</span>)}</div>
      )}
      <ul id="list">
        {rows(soon)}
        {rows(early, "Too early to say where")}
        {rows(staying, "Also in orbit")}
        {rows(past, "Past falls")}
      </ul>
      <div className="foot">
        {!failed && !stale && leftOut > 0 && <p className="note">{leftOut === 1 ? "1 object" : `${leftOut} objects`} could not be predicted.</p>}
        {falling && <p className="note">{ADVICE}</p>}
        <button id="burn" aria-pressed={showBurn} onClick={onBurn}><i aria-hidden="true" />Show objects designed to burn up</button>
        {selected !== null && <button id="home" onClick={onHome}>Whole Earth view</button>}
      </div>
    </aside>
  );
}
