import type { ReactNode } from "react";

interface SettingsProps { sound: boolean; still: boolean; old: boolean; onSound: () => void; onStill: () => void; onOld: () => void }

/** In the corner of the screen on a computer, and in the Settings menu on a phone. */
export function Settings(p: SettingsProps) {
  const all: [string, boolean, () => void][] = [["Sound", p.sound, p.onSound], ["Reduce motion", p.still, p.onStill], ["Old screen", p.old, p.onOld]];
  return (
    <div className="settings" role="group" aria-label="Settings">
      {all.map(([name, on, press]) => <button key={name} aria-pressed={on} onClick={press}><i aria-hidden="true" />{name}: {on ? "on" : "off"}</button>)}
    </div>
  );
}

interface Props { open: boolean; detail: ReactNode; wide: boolean; onClose: () => void; small: boolean; settings: ReactNode; onHow: () => void; onScores: () => void }

/** Longer reading on any screen. On a phone, it is the Settings menu too. */
export function RightBar({ open, detail, wide, onClose, small, settings, onHow, onScores }: Props) {
  if (!detail && !small) return null;
  return (
    <aside id="right" className={`panel ${open ? "open" : ""} ${wide ? "wide" : ""}`} aria-label={detail ? "Details" : "Settings"}>
      {detail ? (
        <div id="detail"><button autoFocus onClick={onClose}>Close</button>{detail}</div>
      ) : (
        <div id="tools">
          <h2>Settings</h2>
          {settings}
          <button className="more" onClick={onHow}>How it works</button>
          <button className="more" onClick={onScores}>How wrong were we?</button>
        </div>
      )}
    </aside>
  );
}
