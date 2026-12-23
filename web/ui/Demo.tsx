"use client";
import { useEffect, useRef, useState } from "react";
import { STEPS } from "@/demo/steps";
import { HINDCAST } from "@/lib/results";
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

const { spain, france } = HINDCAST;
const top = Math.max(spain, france);

interface Props { step: number; call: Call | null; still: boolean; onStep: (step: number) => void; onCall: (call: Call) => void; onExit: () => void }

export function Demo({ step, call, still, onStep, onCall, onExit }: Props) {
  const s = STEPS[step];
  const last = step === STEPS.length - 1;
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => title.current?.focus({ preventScroll: true }), [step]);
  return (
    <section id="demo" aria-label="Demo">
      <button className="exit" onClick={onExit}>Exit demo</button>
      <h2 tabIndex={-1} ref={title}>{s.title}</h2>
      {s.kind === "reveal" && call && (
        <div className="verdicts">
          <div><p>You said</p><PixelText text={call} level={call === "CLOSE" ? 2 : 0} /></div>
          <div><p>Spain and France</p><PixelText text="CLOSE" level={2} /></div>
          <div><p>The model</p><PixelText text={oneDecimalPct(top)} level={levelOf(top)} /></div>
        </div>
      )}
      <Teletype key={step} text={s.text} still={still} />
      {s.kind === "reveal" && <p className="why">The model&rsquo;s figure is the chance that it fell over Spain. {ADVICE}</p>}
      {s.kind === "why" && (
        <p className="why">Run on the last orbit published before 08:00 UTC that day, when the stage was still up. Chance it falls there: Spain {oneDecimalPct(spain)}, France {oneDecimalPct(france)}. Its full OPEN or CLOSE call arrives when flight data is added. {ADVICE}</p>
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
