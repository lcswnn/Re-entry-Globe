"use client";
import { useEffect, useRef, useState } from "react";
import { DEMO_LANDS, STEPS, oneIn } from "@/demo/steps";
import { EUROPE, HINDCAST } from "@/lib/results";
import { ADVICE, levelOf, oneDecimalPct } from "@/lib/view";
import { PixelText } from "./pixels";
import * as snd from "./sound";

export type Call = "OPEN" | "CLOSE";

/** Text that types itself out. */
function Teletype({ text, still }: { text: string; still: boolean }) {
  const [shown, setShown] = useState(0);
  useEffect(() => {
    if (still) return;
    let i = 0;
    const timer = setInterval(() => {
      i += 2;
      setShown(i);
      if (i % 4 === 0) snd.type();
      if (i >= text.length) clearInterval(timer);
    }, 34);
    return () => clearInterval(timer);
  }, [text, still]);
  return (
    <p className="tele">
      <span className="hear">{text}</span>
      {/* The rest is there but unseen, so the panel is full size from the start. */}
      <span aria-hidden="true">{still ? text : <>{text.slice(0, shown)}<span className="unseen">{text.slice(shown)}</span></>}</span>
    </p>
  );
}

const { spain, france, spainWhileClosed, orbitAt, guess, low, high } = HINDCAST;
const clock = (when: number) => new Date(when).toISOString().slice(11, 16);
const lateMin = Math.round((guess - DEMO_LANDS) / 60_000);
const orbitAgeH = Math.round((DEMO_LANDS - orbitAt) / 3_600_000);

interface Props { step: number; call: Call | null; still: boolean; onStep: (step: number) => void; onCall: (call: Call) => void; onExit: () => void }

export function Demo({ step, call, still, onStep, onCall, onExit }: Props) {
  const s = STEPS[step];
  const last = step === STEPS.length - 1;
  const title = useRef<HTMLHeadingElement>(null);
  const panel = useRef<HTMLElement>(null);
  useEffect(() => {
    title.current?.focus({ preventScroll: true });
    panel.current?.scrollTo(0, 0); // the last step may have been scrolled down
  }, [step]);
  return (
    <section id="demo" aria-label="Demo" ref={panel}>
      <button className="exit" onClick={onExit}>Exit demo</button>
      <h2 tabIndex={-1} ref={title}>{s.title}</h2>
      {s.kind === "reveal" && call && (
        <div className="verdicts">
          <div><p>You said</p><PixelText text={call} level={call === "CLOSE" ? 2 : 0} /></div>
          <div><p>Spain and France</p><PixelText text="CLOSE" level={2} /></div>
          <div><p>Model said (UTC)</p><PixelText text={clock(guess)} level={0} /></div>
          <div><p>Really fell (UTC)</p><PixelText text={clock(DEMO_LANDS)} level={0} /></div>
        </div>
      )}
      <Teletype key={step} text={s.text} still={still} />
      {s.kind === "choice" && (
        <div className="odds">
          <PixelText text={oneIn(spainWhileClosed).toUpperCase()} level={levelOf(spainWhileClosed)} />
          <p>The model&rsquo;s chance that it falls over Spain on this pass. The UK considers closing airspace at 1 in 20 (5%). {ADVICE}</p>
        </div>
      )}
      {s.kind === "reveal" && (
        <p className="why">The model was {lateMin} minutes late, from an orbit {orbitAgeH} hours old. Its window: {clock(low)} to {clock(high)}. This is only one fall, and still a quarter of a lap out: too far to say where. {ADVICE}</p>
      )}
      {s.kind === "why" && (
        <p className="why">The model&rsquo;s chances from 08:00 UTC on, using the last orbit published by then: Spain {oneDecimalPct(spain)}, France {oneDecimalPct(france)}. Europe&rsquo;s warning gave a {EUROPE.windowH.toFixed(1)}-hour window and no chances. Spread evenly, that is about {oneDecimalPct(EUROPE.spain)} for Spain, by our sum. {ADVICE}</p>
      )}
      {s.sources.length > 0 && (
        <p className="src">
          Source: {s.sources.map(({ label, url }, i) => <span key={url}>{i > 0 && ", "}<a href={url} target="_blank" rel="noopener">{label}</a></span>)}. Path drawn from the stage&rsquo;s real orbit (Space-Track.org).
        </p>
      )}
      <div className={`row ${s.kind === "choice" ? "choice" : ""}`}>
        {s.kind === "choice" ? (
          <>
            <button onClick={() => onCall("OPEN")}>OPEN</button>
            <button onClick={() => onCall("CLOSE")}>CLOSE</button>
          </>
        ) : (
          <>
            {step > 0 && <button onClick={() => onStep(step - 1)}>Back</button>}
            <button className="strong" onClick={() => (last ? onExit() : onStep(step + 1))}>{last ? "Finish" : "Next"}</button>
          </>
        )}
        <span className="count">Step {step + 1} of {STEPS.length}</span>
      </div>
    </section>
  );
}
