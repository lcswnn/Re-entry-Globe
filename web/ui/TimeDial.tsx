"use client";
// The time dial: moves the selected object through the time ahead, under a chart of when it is likely to fall.
import { type CSSProperties, useEffect, useRef, useState } from "react";
import { periodMs } from "@/globe/orbit";
import { slots } from "@/lib/scale";
import type { Item } from "@/lib/types";
import { chancesNow, headline, levelOver, stage, timing, utc } from "@/lib/view";
import { COLORS } from "./pixels";

export const DIAL_MAX = 1000;
const DOT = 3, STEP = DOT + 1, ROWS = 11;

function dialText(item: Item, now: Date, dial: number, end: number): [string, string?] {
  const ms = now.getTime() + (dial / DIAL_MAX) * (end - now.getTime());
  const when = dial === 0 ? "Now" : utc(ms);
  const s = stage(item, now);
  if (s === "overdue") return [timing(item, now)];
  if (s === "passed") return [when, "Its likeliest moment has passed."];
  if (s !== "located") return [when, `One lap takes about ${Math.round(periodMs(item.orbit) / 60000)} minutes.`];
  if (dial === DIAL_MAX) return [when, "Most likely moment."];
  return [when, ms >= Date.parse(item.fall!.lowAt) ? "It could be falling here." : `Window opens ${utc(item.fall!.lowAt)}.`];
}

/** Lit pixels stacked by how likely a fall is at each moment, amber or red-orange where that is over an airspace at that level. */
function Chart({ item, now }: { item: Item; now: Date }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const box = ref.current!.parentElement!;
    const seen = new ResizeObserver(() => setWidth(box.clientWidth));
    seen.observe(box);
    return () => seen.disconnect();
  }, []);
  useEffect(() => {
    const c = ref.current!, x = c.getContext("2d");
    if (!x || !width) return;
    const r = devicePixelRatio;
    c.width = width * r;
    c.height = ROWS * STEP * r;
    x.scale(r, r);
    slots(item, now, Math.floor(width / STEP)).forEach(({ share, level }, i) => {
      x.fillStyle = COLORS[level];
      const tall = share ? Math.max(1, Math.round(share * ROWS)) : 0;
      for (let j = 0; j < tall; j++) x.fillRect(i * STEP, (ROWS - 1 - j) * STEP, DOT, DOT);
    });
  }, [item, now, width]);
  return <canvas ref={ref} style={{ height: ROWS * STEP }} role="img" aria-label="Chart of when it is likely to fall, from now until the window closes" />;
}

const clock = (ms: number) => new Date(ms).toISOString().slice(11, 16);

/** The words under the chart. Where two would touch, the more important one stays. */
function marks(item: Item, now: Date, end: number): { at: number; text: string }[] {
  const start = now.getTime();
  if (stage(item, now) !== "located") return [{ at: 0, text: "Now" }, { at: 1, text: "One lap later" }];
  const low = Date.parse(item.fall!.lowAt), high = Date.parse(item.fall!.highAt);
  const kept: { at: number; text: string }[] = [];
  for (const [ms, text] of [[end, "Likeliest"], [high, "Closes"], [low, "Opens"], [start, "Now"]] as const) {
    const at = (ms - start) / (high - start);
    if (at >= 0 && kept.every((k) => Math.abs(k.at - at) > 0.16)) kept.push({ at, text: text === "Now" ? text : `${text} ${clock(ms)}` });
  }
  return kept;
}

interface Props { item: Item; now: Date; dial: number; dialEnd: number; small: boolean; onDial: (v: number) => void }

/** Under the globe on a computer, and on the object's card on a phone. */
export function TimeDial({ item, now, dial, dialEnd, small, onDial }: Props) {
  const fixed = dialEnd <= now.getTime();
  const lines = dialText(item, now, dial, dialEnd);
  const located = stage(item, now) === "located";
  const top = located ? headline(chancesNow(item.fall!, now)) : undefined;
  // The dial ends on the likeliest moment, and the chart carries on until the window closes.
  const reach = !small && located ? (dialEnd - now.getTime()) / (Date.parse(item.fall!.highAt) - now.getTime()) : 1;
  return (
    <section className="dialbox" aria-label="Time dial">
      <h2>Time dial</h2>
      {!small && located && <p className="key">Taller is likelier.{["", " Amber is watch level.", " Orange is high level."][top ? levelOver(top) : 0]}</p>}
      {!fixed && (
        <div className="scope" style={{ "--reach": reach } as CSSProperties}>
          {!small && (located ? <Chart item={item} now={now} /> : <div className="lap" aria-hidden="true" />)}
          <input id="dial" type="range" min={0} max={DIAL_MAX} value={dial} aria-label="Move through time"
            aria-valuetext={lines.join(". ")} onChange={(e) => onDial(+e.target.value)} />
        </div>
      )}
      {!fixed && !small && (
        <div className="ends" aria-hidden="true">
          {marks(item, now, dialEnd).map(({ at, text }) => (
            <span key={text} style={at < 0.08 ? { left: 0 } : at > 0.92 ? { right: 0 } : { left: pctOf(at), translate: "-50% 0" }}>{text}</span>
          ))}
        </div>
      )}
      <output><span>{lines[0]}</span>{lines[1] && <span>{lines[1]}</span>}</output>
    </section>
  );
}
const pctOf = (x: number) => `${(x * 100).toFixed(2)}%`;
