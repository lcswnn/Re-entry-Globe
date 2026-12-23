import type { ReactNode } from "react";
import { periodMs } from "@/globe/orbit";
import type { Item } from "@/lib/types";
import { stage, timing, utc } from "@/lib/view";

export const DIAL_MAX = 1000;

function dialText(item: Item | null, now: Date, dial: number, end: number): [string, string?] {
  if (!item) return ["Select an object to move it through time."];
  const ms = now.getTime() + (dial / DIAL_MAX) * (end - now.getTime());
  const when = dial === 0 ? "Now" : utc(ms);
  const s = stage(item, now);
  if (s === "overdue") return [timing(item, now)];
  if (s === "passed") return [when, "It could be falling now."];
  if (s !== "located") return [when, `One lap takes about ${Math.round(periodMs(item.orbit) / 60000)} minutes.`];
  if (dial === DIAL_MAX) return [when, "Most likely moment."];
  return [when, ms >= Date.parse(item.fall!.lowAt) ? "Inside the window. It could be falling here." : `Window opens ${utc(item.fall!.lowAt)}.`];
}

interface DialProps { item: Item | null; now: Date; dial: number; dialEnd: number; hint: string; onDial: (v: number) => void; onDialPress: () => void }

/** In the right bar on a computer, and on the object's card on a phone. */
export function TimeDial(p: DialProps) {
  const fixed = !p.item || p.dialEnd <= p.now.getTime();
  const lines = dialText(p.item, p.now, p.dial, p.dialEnd);
  return (
    <section className="dialbox">
      <h2>Time dial</h2>
      <input id="dial" type="range" min={0} max={DIAL_MAX} value={fixed ? 0 : p.dial} aria-disabled={fixed} aria-label="Move through time"
        aria-valuetext={lines.join(". ")} onPointerDown={p.onDialPress} onChange={(e) => p.onDial(+e.target.value)} />
      <div className="scale" aria-hidden="true" />
      <p id="dialhint" role="status">{p.hint}</p>
      <output><span>{lines[0]}</span>{lines[1] && <span>{lines[1]}</span>}</output>
    </section>
  );
}

interface Props {
  open: boolean; detail: ReactNode; onBack: () => void;
  small: boolean; timeDial: ReactNode;
  sound: boolean; still: boolean; old: boolean; onSound: () => void; onStill: () => void; onOld: () => void;
  onPlay: () => void; onHow: () => void;
}

export function RightBar(p: Props) {
  return (
    <aside id="right" className={`panel ${p.open ? "open" : ""}`} aria-label={p.small ? "Settings" : "Demo, tools and settings"}>
      {p.detail ? (
        <div id="detail"><button onClick={p.onBack}>Back</button>{p.detail}</div>
      ) : (
        <div id="tools">
          {!p.small && (
            <>
              <button id="play" className="strong" onClick={p.onPlay}>Play Demo</button>
              <p className="hint">Spain and France, November 2022. Would you have closed the sky?</p>
              {p.timeDial}
            </>
          )}
          <section>
            <h2>Settings</h2>
            <div className="settings">
              <button aria-pressed={p.sound} onClick={p.onSound}>Sound: {p.sound ? "on" : "off"}</button>
              <button aria-pressed={p.still} onClick={p.onStill}>Reduce motion: {p.still ? "on" : "off"}</button>
              <button aria-pressed={p.old} onClick={p.onOld}>Old screen: {p.old ? "on" : "off"}</button>
            </div>
          </section>
          <button id="how" onClick={p.onHow}>How it works</button>
        </div>
      )}
    </aside>
  );
}
