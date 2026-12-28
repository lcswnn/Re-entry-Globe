"use client";
// Lit pixels: glowing square dots, usually 3 CSS pixels wide, sharp at any display density.
import { useEffect, useRef } from "react";
import type { Level } from "@/lib/types";

const FONT: Record<string, string> = {
  O: "01110100011000110001100011000101110", P: "11110100011000111110100001000010000", E: "11111100001000011110100001000011111",
  N: "10001110011010110011100011000110001", C: "01110100011000010000100001000101110", L: "10000100001000010000100001000011111",
  I: "01110001000010000100001000010001110", " ": "0".repeat(35),
  S: "01111100001000001110000010000111110",
  0: "01110100011001110101110011000101110", 1: "00100011000010000100001000010001110", 2: "01110100010000100010001000100011111",
  3: "11111000100010000010000011000101110", 4: "00010001100101010010111110001000010", 5: "11111100001111000001000011000101110",
  6: "00110010001000011110100011000101110", 7: "11111000010001000100010000100001000", 8: "01110100011000101110100011000101110",
  9: "01110100011000101111000010001001100", "%": "11000110010001000100010001001100011", "<": "00010001000100010000010000010000010",
};
export const COLORS = ["#f1f5ff", "#ffbe3d", "#ff8357"];
const LEVEL_ROWS = [["000", "010", "000"], ["010", "111", "010"], ["111", "111", "111"]];

function rowsFor(text: string): string[] {
  return Array.from({ length: 7 }, (_, j) =>
    [...text].map((ch) => (ch === "." ? (j === 6 ? "1" : "0") : ch === ":" ? (j === 2 || j === 4 ? "1" : "0") : FONT[ch].slice(j * 5, j * 5 + 5))).join("0"));
}

function Pixels({ rows, level, label, dot = 3 }: { rows: string[]; level: Level; label?: string; dot?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const step = dot + 1, pad = 4;
  const w = rows[0].length * step + pad * 2, h = rows.length * step + pad * 2;
  const picture = rows.join("/");
  useEffect(() => {
    const c = ref.current, x = c?.getContext("2d");
    if (!c || !x) return;
    const r = devicePixelRatio;
    c.width = w * r;
    c.height = h * r;
    x.scale(r, r);
    x.fillStyle = x.shadowColor = COLORS[level];
    x.shadowBlur = 5 * r;
    picture.split("/").forEach((row, j) => [...row].forEach((v, i) => {
      if (v === "1") x.fillRect(pad + i * step, pad + j * step, dot, dot);
    }));
  }, [picture, level, w, h, dot, step]);
  return <canvas ref={ref} style={{ width: w, height: h, flex: "none" }} {...(label ? { role: "img", "aria-label": label } : { "aria-hidden": true })} />;
}

/** Digits, spaces, %, ., :, < and the letters in OPEN, CLOSE and IN. */
export const PixelText = ({ text, level, dot }: { text: string; level: Level; dot?: number }) => <Pixels rows={rowsFor(text)} level={level} label={text} dot={dot} />;
export const LevelMark = ({ level }: { level: Level }) => <span className="mark"><Pixels rows={LEVEL_ROWS[level]} level={level} /></span>;
