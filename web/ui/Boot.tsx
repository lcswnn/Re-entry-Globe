"use client";
import { useEffect, useRef } from "react";

export const SECTIONS = 12;

export function Boot({ lit, ready, done, onEnter }: { lit: number; ready: boolean; done: boolean; onEnter: (sound: boolean) => void }) {
  const power = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (ready) power.current?.focus({ focusVisible: false } as FocusOptions); }, [ready]);
  return (
    <div id="boot" className={done ? "done" : ""}>
      {ready ? (
        <div>
          <button id="on" className="strong" ref={power} onClick={() => onEnter(true)}>POWER ON</button>
          <button id="quiet" className="plain" onClick={() => onEnter(false)}>Enter without sound</button>
        </div>
      ) : (
        <div>
          <p id="loadtext">Loading...</p>
          <div id="bar" role="progressbar" aria-label="Loading" aria-valuemin={0} aria-valuemax={SECTIONS} aria-valuenow={lit}>
            {Array.from({ length: SECTIONS }, (_, i) => <i key={i} className={i < lit ? "lit" : ""} />)}
          </div>
        </div>
      )}
    </div>
  );
}
