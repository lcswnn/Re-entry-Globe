// The terminal's sounds: data blips for buttons, relays, a servo and a small bell. All made on the fly, so there are no audio files.
let ctx: BaseAudioContext | undefined;
let master: AudioNode;
let on = false;

/** Sends the sounds to an audio context, through a limiter so that sounds on top of each other never crackle. */
export function connect(to: BaseAudioContext) {
  ctx = to;
  const gain = to.createGain();
  const limit = to.createDynamicsCompressor();
  gain.gain.value = 0.5;
  limit.threshold.value = -10;
  limit.ratio.value = 12;
  limit.attack.value = 0.001;
  gain.connect(limit).connect(to.destination);
  master = gain;
}

export function setSound(value: boolean) {
  on = value;
  if (on && !ctx) connect(new AudioContext());
  if (on && ctx instanceof AudioContext) void ctx.resume();
}

// When each part of the terminal comes in, in seconds. The .waking rules in globals.css use the same times.
const PARTS_AT = [0.85, 1.1, 1.35];

// No two knocks sound quite the same.
const vary = (x: number, by = 0.04) => x * (1 + (Math.random() * 2 - 1) * by);

function envelope(t: number, peak: number, len: number, attack: number) {
  const g = ctx!.createGain();
  g.gain.setValueAtTime(peak / 300, t);
  g.gain.exponentialRampToValueAtTime(peak, t + attack);
  g.gain.exponentialRampToValueAtTime(peak / 300, t + attack + len);
  g.connect(master);
  return g;
}

interface Tone { from: number; to?: number; len: number; peak: number; at?: number; attack?: number; type?: OscillatorType; muffle?: number }
function tone({ from, to = from, len, peak, at = 0, attack = 0.002, type = "sine", muffle }: Tone) {
  if (!on || !ctx) return;
  const t = ctx.currentTime + at;
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(from, t);
  o.frequency.exponentialRampToValueAtTime(to, t + attack + len);
  const out = envelope(t, peak, len, attack);
  if (muffle) {
    const f = ctx.createBiquadFilter();
    f.type = "lowpass";
    f.frequency.value = muffle;
    o.connect(f).connect(out);
  } else o.connect(out);
  o.start(t);
  o.stop(t + attack + len + 0.02);
}

/** A knock: a burst of noise ringing at one pitch. A higher ring sounds more like metal. */
function knock(freq: number, ring: number, len: number, peak: number, at = 0) {
  if (!on || !ctx) return;
  const t = ctx.currentTime + at;
  const b = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * (len + 0.01)), ctx.sampleRate);
  const d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const s = ctx.createBufferSource();
  const f = ctx.createBiquadFilter();
  s.buffer = b;
  f.type = "bandpass";
  f.frequency.value = vary(freq);
  f.Q.value = ring;
  // The filter lets through only a sliver of the noise, so make up for what it takes away.
  const passed = 0.58 * Math.sqrt((1.57 * freq) / ring / (ctx.sampleRate / 2));
  s.connect(f).connect(envelope(t, peak / passed, len, 0.001));
  s.start(t);
}

/** A struck bell. Its overtones are out of tune with each other, which is what makes it sound like metal. */
function bell(pitch: number, peak: number, len: number, at = 0) {
  for (const [ratio, loud, long] of [[1, 1, 1], [2.76, 0.5, 0.5], [5.4, 0.25, 0.22]])
    tone({ from: pitch * ratio, len: len * long, peak: peak * loud, at });
}

/** A main breaker closing, for POWER ON. */
function breaker() {
  knock(1922, 5, 0.03, 0.6);
  knock(775, 3, 0.09, 1.1, 0.016);
  tone({ from: vary(118), to: 43, len: 0.16, peak: 1.2, at: 0.016 });
}

/** A button: a few pitches run together too fast to hear apart, like an old computer reading a line of data. */
export function press(heavy = false) {
  if (!on || !ctx) return;
  const each = heavy ? 0.02 : 0.014;
  const loud = heavy ? 0.36 : 0.5;
  const pitches = heavy ? [390, 780, 520, 1040] : [780, 1560, 1040];
  const t = ctx.currentTime;
  const end = t + each * pitches.length;
  const o = ctx.createOscillator();
  const soft = ctx.createBiquadFilter();
  const g = ctx.createGain();
  o.type = "square";
  pitches.forEach((pitch, i) => o.frequency.setValueAtTime(pitch, t + i * each));
  soft.type = "lowpass";
  soft.frequency.value = 2600;
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(loud, t + 0.002);
  g.gain.setValueAtTime(loud, end - 0.004);
  g.gain.exponentialRampToValueAtTime(0.0005, end + 0.03);
  o.connect(soft).connect(g).connect(master);
  o.start(t);
  o.stop(end + 0.04);
}

/** Gives every button on the page its sound, by mouse, touch or keyboard. */
export function wireButtons(): () => void {
  const stop = new AbortController();
  const options = { signal: stop.signal, capture: true };
  const find = (e: Event) => (e.target instanceof Element ? e.target.closest("button") : null);
  const isHeavy = (b: Element) => b.matches(".strong, .choice button");
  let down: Element | null = null;
  document.addEventListener("pointerdown", (e) => {
    // A finger may only be scrolling the list, so touch waits for the click.
    down = e.pointerType === "mouse" ? find(e) : null;
    if (down) press(isHeavy(down));
  }, options);
  document.addEventListener("click", (e) => {
    const b = find(e);
    if (!b) return;
    const heard = b === down;
    down = null;
    if (!heard) press(isHeavy(b));
  }, options);
  return () => stop.abort();
}

/** One notch of the time dial. */
export const tick = () => { knock(2300, 7, 0.025, 0.6); tone({ from: 320, to: 200, len: 0.02, peak: 0.4 }); };
/** One stroke of the teletype. */
export const type = () => { knock(1500, 2, 0.02, 0.35); knock(520, 3, 0.03, 0.35, 0.003); };
/** The camera swinging round to a new target: a servo runs up, runs down and latches. */
export const swing = () => {
  tone({ from: 70, to: 210, len: 0.3, attack: 0.1, peak: 0.16, at: 0.08, type: "sawtooth", muffle: 900 });
  tone({ from: 205, to: 85, len: 0.4, attack: 0.14, peak: 0.14, at: 0.36, type: "sawtooth", muffle: 700 });
  knock(1700, 6, 0.05, 0.14, 0.86);
  tone({ from: 150, to: 80, len: 0.07, peak: 0.25, at: 0.86 });
};
/** "Not like that": two short buzzes. */
export const buzz = () => [0, 0.13].forEach((at) => tone({ from: 98, len: 0.06, attack: 0.015, peak: 0.35, at, type: "sawtooth", muffle: 900 }));
/** The breaker closes, the tube hums as it warms up, a relay brings in each panel, and a chime says you are logged in. */
export const power = () => {
  breaker();
  tone({ from: 55, to: 120, len: 1.1, attack: 0.5, peak: 0.3, at: 0.05, type: "triangle" });
  tone({ from: 2200, to: 7800, len: 0.5, attack: 0.15, peak: 0.018, at: 0.1 }); // the faint whine of a picture tube
  for (const at of PARTS_AT) { knock(2400, 8, 0.04, 0.18, at); knock(1100, 4, 0.06, 0.24, at + 0.02); }
  [587, 784, 1175].forEach((pitch, i) => bell(pitch, 0.2, 0.9 + i * 0.3, 1.65 + i * 0.14));
};
/** An alarm bell, rung hard. */
export const alarm = () => { for (let i = 0; i < 9; i++) bell(980, 0.17, 0.22, 0.12 + i * 0.075); };
