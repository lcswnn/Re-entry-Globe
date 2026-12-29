"use client";
// The whole terminal: loads the parts, holds what is selected, and keeps the globe and panels in step.
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { DEMO_LANDS, STEPS, demoBody, demoPath, demoTime } from "@/demo/steps";
import { Airspaces } from "@/globe/airspaces";
import { bodyOf, dialEnd, lap, overlook, scene } from "@/globe/body";
import type { Globe } from "@/globe/Globe";
import type { Feed, Item } from "@/lib/types";
import { ago, isPast, span, stage } from "@/lib/view";
import { Boot, SECTIONS } from "./Boot";
import { type Call, Demo } from "./Demo";
import { Calculation, HowItWorks } from "./Details";
import { type Filter, LeftBar, type RegionOf, isShown } from "./LeftBar";
import { ObjectCard } from "./ObjectCard";
import { OldScreen } from "./OldScreen";
import { RightBar, Settings } from "./RightBar";
import { Scorecard } from "./Scorecard";
import { DIAL_MAX, TimeDial } from "./TimeDial";
import * as snd from "./sound";

const REFRESH_MS = 300_000;
const RETRY_MS = 60_000;
const STALE_MS = 6 * 3600_000;
const DEMO_FLIGHT_MS = 2600;
const WAKE_MS = 2000; // as long as the .waking rules in globals.css
const FEED_WAIT_MS = 10_000;
const MAP_WAIT_MS = 30_000; // about 750 KB in all
const mapFile = (url: string) => fetch(url, { signal: AbortSignal.timeout(MAP_WAIT_MS) }).then((r) => r.json());

type Detail = "calculation" | "how" | "scores";

const SMALL = "(max-width: 1000px)"; // as in globals.css
const isSmall = () => matchMedia(SMALL).matches;
const onSmall = (changed: () => void) => {
  const m = matchMedia(SMALL);
  m.addEventListener("change", changed);
  return () => m.removeEventListener("change", changed);
};
/** The middle of the space between the title and whatever lies over the bottom of the globe. */
function clearMiddle(): number {
  const tops = [...document.querySelectorAll("#demo, .panel.open, #card")].map((e) => e.getBoundingClientRect()).filter((b) => b.height > 0).map((b) => b.top);
  const top = document.getElementById("top")!.getBoundingClientRect().bottom;
  return tops.length ? (top + Math.min(...tops)) / 2 : innerHeight / 2;
}

/** Where on the globe a label this wide can be read, clear of everything around it. */
function clearBox(width: number) {
  const box = (id: string) => document.getElementById(id)?.getBoundingClientRect();
  const small = isSmall();
  const beside = box("card")?.width ? box("card") : box("right");
  return {
    left: small ? 12 : (box("left")?.right ?? 0) + 12,
    right: (small ? innerWidth : beside?.left ?? innerWidth) - width - 30,
    top: (box("top")?.bottom ?? 0) + 34,
    bottom: (small ? beside?.top ?? innerHeight : box("band")?.top ?? innerHeight) - 14,
  };
}

async function loadFeed(): Promise<Feed> {
  const r = await fetch("/api/objects", { signal: AbortSignal.timeout(FEED_WAIT_MS) });
  if (!r.ok) throw new Error(`the feed answered ${r.status}`);
  return r.json();
}

/** An object with nowhere honest to draw it: a past fall has only marks on the ground, and an overdue one may have no known place. */
const isPlaceless = (item: Item, now: Date) => isPast(item, now) || (stage(item, now) === "overdue" && !item.fall?.track.length);

// Each digit sits in its own slot so the clock does not shuffle as it ticks.
function Clock() {
  const [time, setTime] = useState("");
  useEffect(() => {
    const tick = () => setTime(`${new Date().toISOString().slice(11, 19)} UTC`);
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, []);
  return <p id="clock">{[...time].map((c, i) => (/\d/.test(c) ? <i key={i}>{c}</i> : c))}</p>;
}

export function Terminal() {
  const [lit, setLit] = useState(0);
  const [phase, setPhase] = useState<"loading" | "power" | "ready">("loading");
  const [feed, setFeed] = useState<Feed | null>(null);
  const [failed, setFailed] = useState(false);
  const [globe, setGlobe] = useState<Globe | null>(null);
  const [airspaces, setAirspaces] = useState<Airspaces | null>(null);
  const [regionOf, setRegionOf] = useState<RegionOf | null>(null);
  const [now, setNow] = useState(() => new Date(0));
  const [picked, setPicked] = useState<number | null>(null);
  const [ground, setGround] = useState(false);
  const [dial, setDial] = useState(0);
  const [hovered, setHovered] = useState<number | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  const [showBurn, setShowBurn] = useState(false);
  const [detail, setDetail] = useState<Detail | null>(null);
  const [panel, setPanel] = useState<"left" | "right" | null>(null);
  const small = useSyncExternalStore(onSmall, isSmall, () => false);
  const [waking, setWaking] = useState(false);
  const [sound, setSoundOn] = useState(false);
  const [still, setStill] = useState(false);
  const [old, setOld] = useState(true);
  const [step, setStep] = useState<number | null>(null);
  const [call, setCall] = useState<Call | null>(null);

  const canvas = useRef<HTMLCanvasElement>(null);
  const labels = useRef(new Map<string, HTMLElement>());
  const pulseLabel = useRef<HTMLSpanElement>(null);
  const guessLabel = useRef<HTMLSpanElement>(null);
  const lapLabel = useRef<HTMLSpanElement>(null);
  const leader = useRef<SVGPathElement>(null);
  const frame = useRef<SVGRectElement>(null);
  const card = useRef<HTMLElement>(null);
  const lastTick = useRef(0);
  const demoFlight = useRef({ from: 0, to: 0, start: 0, at: demoTime(STEPS[0].minute) });

  const items = feed?.items ?? [];
  const selected = items.find((i) => i.norad === picked) ?? null;
  const inDemo = step !== null;
  const located = selected !== null && stage(selected, now) === "located";

  const changeSound = useCallback((on: boolean) => {
    snd.setSound(on);
    setSoundOn(on);
  }, []);

  // ---------- selecting ----------
  const select = useCallback((norad: number) => {
    setPicked(norad);
    setDial(0);
    setGround(false);
    setDetail(null);
    setPanel(null);
    snd.swing();
  }, []);
  const clearSelection = useCallback(() => {
    setPicked(null);
    setDial(0);
    setGround(false);
  }, []);
  const deselect = () => {
    clearSelection();
    setDetail(null);
  };

  // ---------- demo ----------
  const toStep = useCallback((next: number) => {
    const f = demoFlight.current;
    demoFlight.current = { from: f.at, to: demoTime(STEPS[next].minute), start: performance.now(), at: f.at };
    setStep(next);
  }, []);
  const startDemo = useCallback(() => {
    setPicked(null);
    setDial(0);
    setPanel(null);
    setDetail(null);
    setCall(null);
    demoFlight.current.at = demoTime(STEPS[0].minute);
    toStep(0);
    snd.swing();
  }, [toStep]);
  const exitDemo = () => { setStep(null); setCall(null); };

  const openDetail = useCallback((d: Detail) => {
    if (d !== "calculation") clearSelection();
    setDetail(d);
    if (isSmall()) setPanel("right");
  }, [clearSelection]);

  const closeDetail = () => {
    setDetail(null);
    setPanel(null);
  };

  // ---------- loading: 12 real jobs, one per section ----------
  useEffect(() => {
    let stopped = false;
    let made = null as Globe | null;
    let loaded = null as Feed | null;
    const hash = location.hash.slice(1);
    const jobs: (() => unknown)[] = [
      () => setStill(matchMedia("(prefers-reduced-motion: reduce)").matches),
      () => Promise.race([
        Promise.all([document.fonts.load("16px Panel", "A1"), document.fonts.load("16px Poster")]),
        new Promise((r) => setTimeout(r, FEED_WAIT_MS)),
      ]),
      async () => {
        // Without 3D, or without the globe's code, there is still the list and the cards.
        const { Globe } = await import("@/globe/Globe");
        if (!stopped) made = new Globe(canvas.current!);
      },
      () => made?.buildSphere(),
      () => made?.buildGrid(),
      () => made?.buildOutlines("coast"),
      () => made?.buildOutlines("border"),
      () => loadFeed().then((f) => { loaded = f; if (!stopped) setFeed(f); }, () => { if (!stopped) setFailed(true); }),
      () => Promise.all([
        import("@/globe/regions").then((m) => { if (!stopped) setRegionOf(() => m.regionOf); }, () => {}),
        ...(made ? [
        mapFile("/airspaces.geojson").then((d) => { if (!stopped) setAirspaces(new Airspaces(d)); }, () => {}),
        mapFile("/relief.json").then((d) => { if (!stopped) made?.buildRelief(d); }, () => {}),
        ] : []),
      ]),
      () => { made?.put(demoBody, demoTime(STEPS[0].minute)); made?.show("demo", false); },
      () => { made?.resize(); made?.go("home"); },
      () => { made?.frame(0, 0); },
    ];
    void (async () => {
      for (let i = 0; i < SECTIONS; i++) {
        // Hold each section briefly so the bar can be seen filling. A part that fails must not stop the rest.
        const job = Promise.resolve().then(jobs[i]).catch((e) => console.warn(`section ${i + 1} did not load:`, e));
        await Promise.all([new Promise((r) => setTimeout(r, hash ? 20 : 170)), job]);
        if (stopped) return;
        setLit(i + 1);
      }
      setNow(new Date());
      setGlobe(made);
      const linked = loaded?.items.find((i) => String(i.norad) === hash);
      if (hash === "demo" || hash === "scorecard" || linked) {
        setPhase("ready");
        if (linked) select(linked.norad); else if (hash === "demo") startDemo(); else openDetail("scores");
        return;
      }
      await new Promise((r) => setTimeout(r, 350));
      if (!stopped) setPhase("power");
    })();
    return () => { stopped = true; made?.dispose(); };
  }, [select, startDemo, openDetail]);

  const running = phase !== "loading";

  // A phone's own bars match the screen: black until it is on, then blue.
  useEffect(() => {
    if (phase === "ready") document.querySelector('meta[name="theme-color"]')?.setAttribute("content", "#1337a5");
  }, [phase]);

  // POWER ON: the screen warms up and its parts come in one at a time.
  const enter = (withSound: boolean) => {
    changeSound(withSound);
    setPhase("ready");
    setWaking(!still);
    snd.power();
  };
  useEffect(() => {
    if (!waking) return;
    const timer = setTimeout(() => setWaking(false), WAKE_MS);
    return () => clearTimeout(timer);
  }, [waking]);
  useEffect(() => snd.wireButtons(), []);

  // Keep the data and the wording current. A failed refresh keeps the last good data.
  useEffect(() => {
    if (!running) return;
    const tick = setInterval(() => setNow(new Date()), 15_000);
    const refresh = setInterval(() => {
      loadFeed().then((f) => { setFeed(f); setFailed(false); setNow(new Date()); }, () => {});
    }, failed ? RETRY_MS : REFRESH_MS);
    return () => { clearInterval(tick); clearInterval(refresh); };
  }, [running, failed]);

  // ---------- keeping the globe in step ----------
  useEffect(() => {
    if (!globe) return;
    for (const id of globe.markers.keys()) if (id !== "demo" && !items.some((i) => String(i.norad) === id)) globe.remove(id);
    for (const item of items) globe.put(bodyOf(item, now), Date.now());
  // eslint-disable-next-line react-hooks/exhaustive-deps -- items comes from feed
  }, [globe, feed, now]);

  useEffect(() => {
    if (!globe) return;
    globe.show("demo", inDemo);
    for (const item of items) {
      const alone = picked === null || picked === item.norad; // the rest would be stars with no names
      globe.show(String(item.norad), !inDemo && alone && isShown(item, filter, showBurn, now) && !isPlaceless(item, now));
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps -- items comes from feed
  }, [globe, feed, now, filter, showBurn, inDemo, picked]);

  // Redraw the selected object's scene when it is picked, when its data or stage changes, and every
  // 10 minutes, as the lap and the window ahead move on.
  const drawable = selected && !isPlaceless(selected, now) ? selected : null;
  const past = selected && isPast(selected, now) ? selected : null;
  const shown = drawable ?? past;
  const pastKey = past && [past.norad, past.down?.report?.at, past.fall?.madeAt].join();
  const sceneKey = past ? pastKey : drawable && [
    drawable.norad, drawable.fall?.madeAt, drawable.orbit.epoch, stage(drawable, now),
    drawable.fall && Date.parse(drawable.fall.nominalAt) <= now.getTime(), Math.floor(now.getTime() / 600_000),
  ].join();
  useEffect(() => {
    if (!globe || inDemo) return;
    if (shown) globe.select(scene(shown, now), airspaces); else globe.clearSelection();
  // eslint-disable-next-line react-hooks/exhaustive-deps -- sceneKey says when the scene really changes
  }, [globe, airspaces, sceneKey, inDemo]);

  const laps = useMemo(() => (drawable ? scene(drawable, now).laps : 0), [drawable, now]);

  const focusId = drawable ? String(drawable.norad) : null;
  useEffect(() => {
    if (!globe || inDemo) return;
    const over = past && overlook(scene(past, now));
    if (over) {
      globe.focusOn(null);
      globe.go("home", { lon: over[0], lat: over[1], dist: 4.4 });
      return;
    }
    if (!focusId) {
      const last = globe.focus;
      const at = last && last.body.id !== "demo" ? last.body.at(last.ms) : null;
      globe.go("home", { ...(at && { lon: at[0], lat: at[1] * 0.6 }), ...(last && { dist: 3.9 }) });
      globe.focusOn(null);
      return;
    }
    globe.focusOn(focusId);
    if (ground && located && globe.pulse) globe.go("ground", { az: 0.5, el: 0.75, dist: 0.7 }); else globe.go("object");
  // eslint-disable-next-line react-hooks/exhaustive-deps -- pastKey says when a past fall's marks really change
  }, [globe, focusId, pastKey, ground, located, inDemo]);

  useEffect(() => {
    if (!globe || step === null) return;
    const s = STEPS[step];
    globe.clearSelection();
    globe.focusOn("demo");
    globe.dotted(demoPath(step));
    if (s.kind === "reveal" || s.kind === "why") globe.addPulse(...demoBody.at(DEMO_LANDS));
    globe.go(...s.view);
  }, [globe, step]);

  useEffect(() => { globe?.setStill(still); }, [globe, still]);
  useEffect(() => { globe?.onPick((id) => { if (!inDemo) select(+id); }); }, [globe, inDemo, select]);

  // Pointing at an object in the list draws its next lap, while nothing is selected.
  const hoveredItem = !inDemo && picked === null ? items.find((i) => i.norad === hovered) : undefined;
  useEffect(() => {
    globe?.hint(hoveredItem && !isPlaceless(hoveredItem, new Date()) ? lap(hoveredItem, new Date()) : null);
  }, [globe, hoveredItem]);

  const hasSelection = selected !== null;
  const reading = detail !== null;
  useEffect(() => {
    if (!globe) return;
    const layout = () => {
      globe.resize();
      if (isSmall() || inDemo) return; // the frame loop keeps the globe in the clear part of the screen
      // Centred between whatever stands at the sides, and above the time dial.
      const left = document.getElementById("left")!.getBoundingClientRect().right;
      globe.shiftTo(hasSelection || reading ? 0 : -left / 2, hasSelection ? 72 : -14);
    };
    layout();
    addEventListener("resize", layout);
    return () => removeEventListener("resize", layout);
  }, [globe, inDemo, hasSelection, reading]);

  // ---------- every frame ----------
  useEffect(() => {
    if (!globe) return;
    let id = 0, last = 0, lastSweep = 0;
    const label = (el: HTMLElement | null | undefined, p: Parameters<Globe["project"]>[0] | null, dx = 12, dy = -10) => {
      if (!el) return;
      const s = p && globe.project(p);
      el.style.display = s?.visible ? "" : "none";
      if (s) el.style.transform = `translate(${Math.round(s.x + dx)}px, ${Math.round(s.y + dy)}px)`;
    };
    /** How far to move a past fall's label to centre it on its mark, clear of the panels. */
    const centred = (el: HTMLElement | null, p: Parameters<Globe["project"]>[0] | undefined | null, dy: number): [number, number] => {
      if (!el || !p) return [0, 0];
      const { x } = globe.project(p), clear = clearBox(el.offsetWidth);
      return [Math.max(clear.left, Math.min(clear.right, x - el.offsetWidth / 2)) - x, dy];
    };
    const loop = (t: number) => {
      if (isSmall()) globe.shiftTo(0, innerHeight / 2 - clearMiddle());
      else if (inDemo) globe.shiftTo(0, innerHeight / 2 - Math.min(innerHeight / 3, clearMiddle())); // a third of the way down, or higher if the text is tall
      const dt = Math.min(0.25, (t - last) / 1000); // real time even at 4 frames a second, but no leap after a pause
      last = t;
      const wall = Date.now();
      if (inDemo) {
        const f = demoFlight.current;
        const k = still ? 1 : Math.min(1, Math.max(0, (t - f.start) / DEMO_FLIGHT_MS));
        f.at = f.from + (f.to - f.from) * (k * k * (3 - 2 * k));
        globe.place("demo", f.at);
      } else {
        if (t - lastSweep > 500) {
          lastSweep = t;
          for (const [name, m] of globe.markers) if (m.group.visible && name !== focusId) globe.place(name, wall);
        }
        if (drawable) globe.place(String(drawable.norad), wall + (dial / DIAL_MAX) * Math.max(0, dialEnd(drawable, now) - wall));
      }
      globe.frame(t, dt);

      const open = !hasSelection && !inDemo;
      for (const [name, el] of labels.current) {
        const m = globe.markers.get(name);
        label(el, open && m?.group.visible ? m.group.position : null);
      }
      // In the close view the line to the card leaves to the right, so the label goes underneath. In the demo the text is underneath, so it goes to the right.
      label(pulseLabel.current, globe.pulse?.point ?? null, ...(inDemo ? [70, -80] : globe.mode === "ground" ? [-70, 62] : past ? centred(pulseLabel.current, globe.pulse?.point, -56) : [16, 14]));
      label(guessLabel.current, !inDemo && past ? globe.guess : null, ...centred(guessLabel.current, globe.guess, 26));

      label(lapLabel.current, located && !inDemo ? globe.lapSpot(clearBox(lapLabel.current!.offsetWidth)) : null, 14, 2);

      const at = globe.focus && globe.mode !== "home" ? globe.project(globe.focus.group.position) : null;
      const side = at?.visible ? globe.frameSize() : 0;
      const box = frame.current!, line = leader.current!;
      box.style.display = side ? "" : "none";
      if (at && side) for (const [k, v] of Object.entries({ x: at.x - side / 2, y: at.y - side / 2, width: side, height: side })) box.setAttribute(k, v.toFixed(1));

      const c = card.current;
      line.setAttribute("d", "");
      if (c && !c.hidden && !isSmall()) {
        const onGround = globe.mode === "ground" && globe.pulse;
        const s = onGround ? globe.project(globe.pulse!.point) : at;
        const x = c.offsetLeft, y = c.offsetTop, h = c.offsetHeight;
        const from = s && s.x + (onGround ? 26 : side / 2);
        if (s?.visible && from! < x - 34) {
          const ay = Math.min(y + h - 60, Math.max(y + 60, s.y - 40));
          line.setAttribute("d", `M${from} ${s.y} L${x - 34} ${ay} L${x} ${ay}`);
        }
      }
      id = requestAnimationFrame(loop);
    };
    id = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(id);
  }, [globe, inDemo, still, selected, drawable, past, focusId, dial, now, hasSelection, located]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (step !== null) exitDemo();
      else if (detail !== null) { setDetail(null); setPanel(null); }
      else if (picked !== null) clearSelection();
      else setPanel(null);
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [step, picked, detail, clearSelection]);

  // ---------- time dial ----------
  const onDial = (v: number) => {
    setDial(v);
    if (Math.abs(v - lastTick.current) > 14) { lastTick.current = v; snd.tick(v / DIAL_MAX); }
  };

  const toggle = (set: (f: (v: boolean) => boolean) => void) => () => set((v) => !v);
  const timeDial = selected && !past && <TimeDial item={selected} now={now} dial={dial} dialEnd={dialEnd(selected, now)} small={small} onDial={onDial} />;
  const settings = (
    <Settings sound={sound} still={still} old={old} onSound={() => { changeSound(!sound); if (!sound) snd.press(); }} onStill={toggle(setStill)} onOld={toggle(setOld)} />
  );
  const stale = !!feed && (!feed.updatedAt || now.getTime() - Date.parse(feed.updatedAt) > STALE_MS);

  return (
    <div id="terminal" data-state={inDemo ? "demo" : phase === "ready" ? "ready" : "loading"} className={still ? "still" : waking ? "waking" : ""}>
      <canvas id="globe" ref={canvas} onPointerDown={() => setPanel(null)} aria-label="3D outline globe. Drag to turn it, scroll to zoom. Use the object list to select an object." />
      {running && !globe && !inDemo && !selected && <p id="flat">{"This browser can't draw the globe. The list still works."}</p>}
      <div id="labels" aria-hidden="true">
        {/* No names on Starlinks: there can be a hundred, and they would cover each other. */}
        {items.filter((i) => i.kind !== "burns_up").map((i) => (
          <span key={i.norad} className="obj" style={{ display: "none" }} onClick={() => select(i.norad)}
            ref={(el) => { if (el) labels.current.set(String(i.norad), el); else labels.current.delete(String(i.norad)); }}>{i.name}</span>
        ))}
        <span className="pulse" style={{ display: "none" }} ref={pulseLabel}>
          {inDemo ? "10:01 UTC" : located && selected.fall ? <>Most likely, ± {span(selected.fall.marginH)}{laps > 1 && <><br />Likeliest of {laps} laps</>}</>
            : !selected?.down?.report ? "" : selected.down.report.windowMin === null ? "Fell about here" : `Fell here, ± ${span(selected.down.report.windowMin / 60)}`}
        </span>
        <span className="guess" style={{ display: "none" }} ref={guessLabel}>We estimated here</span>
        <span className="laps" style={{ display: "none" }} ref={lapLabel}>{laps > 1 ? `Likeliest of ${laps} laps` : ""}</span>
      </div>

      <header id="top">
        <h1>Re-entry Globe</h1>
        <Clock />
        {small && !inDemo && <button className="strong" onClick={startDemo}>Play Demo</button>}
        {!inDemo && feed?.updatedAt && <p id="tag" className={stale ? "stale" : ""}><span>Last updated </span>{ago(feed.updatedAt, now)}</p>}
        {!small && !inDemo && (
          <div id="actions">
            {([["scores", "How wrong were we?"], ["how", "How it works"]] as const).map(([d, label]) => (
              <button key={d} aria-expanded={detail === d} onClick={() => { if (detail === d) closeDetail(); else openDetail(d); }}>{label}</button>
            ))}
            <button id="play" className="strong" onClick={startDemo}>Play Demo</button>
            {!selected && !reading && <p>Spain and France, November 2022.<br />Would you have closed the sky?</p>}
          </div>
        )}
      </header>

      <LeftBar open={panel === "left"} items={items} failed={failed} stale={stale} updatedAt={feed?.updatedAt ?? null} leftOut={feed?.leftOut ?? 0} now={now} selected={picked} filter={filter} showBurn={showBurn} regionOf={regionOf}
        onFilter={(f) => { setFilter(f); }} onBurn={toggle(setShowBurn)} onPick={select} onHover={setHovered}
        onHome={() => { setPanel(null); deselect(); }} />
      <RightBar open={panel === "right"} onClose={closeDetail}
        wide={detail === "scores"}
        detail={detail === "scores" ? <Scorecard /> : detail === "how" ? <HowItWorks /> : detail === "calculation" && located ? <Calculation item={selected} now={now} /> : null}
        small={small} settings={settings} onHow={() => openDetail("how")} onScores={() => openDetail("scores")} />
      {!small && <div id="keys">{settings}</div>}
      {!small && timeDial && !inDemo && <div id="band">{timeDial}</div>}

      {selected && !inDemo && (
        <ObjectCard ref={card} hidden={small ? panel !== null : reading} timeDial={small && timeDial} item={selected} now={now} regionOf={regionOf} ground={ground} canFly={!!globe && !!selected.fall?.track.length}
          onClose={() => { deselect(); }} onCalculation={() => openDetail("calculation")}
          onView={() => { snd.swing(); setGround(!ground); }} />
      )}
      <svg id="leader" aria-hidden="true"><path ref={leader} /><rect ref={frame} style={{ display: "none" }} /></svg>

      {step !== null && (
        <Demo step={step} call={call} still={still} onExit={() => { exitDemo(); }}
          onStep={(s) => { toStep(s); }}
          onCall={(c) => { if (c === "CLOSE") snd.alarm(); else snd.swing(); setCall(c); toStep(step + 1); }} />
      )}

      <nav id="mobile" aria-label="Panels">
        {(["left", "right"] as const).map((side) => (
          <button key={side} aria-pressed={panel === side} onClick={() => { setDetail(null); setPanel(panel === side ? null : side); }}>
            {side === "left" ? "Objects" : "Settings"}
          </button>
        ))}
      </nav>

      <OldScreen on={old} />
      <Boot lit={lit} ready={phase !== "loading"} done={phase === "ready"} onEnter={enter} />
      <noscript>This site needs JavaScript to draw the globe.</noscript>
    </div>
  );
}
