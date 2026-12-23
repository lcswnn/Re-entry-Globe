"use client";
// Scan lines and grain, drawn at whole device pixels: a line every 3 CSS pixels on any display.
import { useEffect, useRef } from "react";

export function OldScreen({ on }: { on: boolean }) {
  const lines = useRef<HTMLElement>(null);
  const grain = useRef<HTMLElement>(null);
  useEffect(() => {
    const draw = () => {
      const r = devicePixelRatio;
      const tile = (el: HTMLElement | null, w: number, h: number, paint: (x: CanvasRenderingContext2D) => void) => {
        const c = document.createElement("canvas");
        c.width = w;
        c.height = h;
        const x = c.getContext("2d");
        if (!el || !x) return;
        paint(x);
        el.style.background = `url(${c.toDataURL()}) 0 0 / ${w / r}px ${h / r}px`;
      };
      const gap = Math.max(3, Math.round(3 * r));
      tile(lines.current, 1, gap, (x) => {
        x.fillStyle = "rgb(2 10 52 / .17)";
        x.fillRect(0, 0, 1, Math.max(1, Math.round(gap / 3)));
      });
      const cell = Math.max(1, Math.round(1.25 * r));
      const n = 180;
      tile(grain.current, n * cell, n * cell, (x) => {
        for (let i = 0; i < n * n; i++) {
          const v = Math.random();
          x.fillStyle = v < 0.5 ? `rgb(2 10 52 / ${(v * 0.12).toFixed(3)})` : `rgb(235 241 255 / ${((v - 0.5) * 0.09).toFixed(3)})`;
          x.fillRect((i % n) * cell, Math.floor(i / n) * cell, cell, cell);
        }
      });
    };
    draw();
    // Redraw when the display density changes; the pattern does not depend on the window's size.
    let density = devicePixelRatio;
    const check = () => { if (devicePixelRatio !== density) { density = devicePixelRatio; draw(); } };
    addEventListener("resize", check);
    return () => removeEventListener("resize", check);
  }, []);
  return (
    <div id="old" className={on ? "" : "off"} aria-hidden="true">
      <i className="grain" ref={grain} />
      <i className="lines" ref={lines} />
    </div>
  );
}
