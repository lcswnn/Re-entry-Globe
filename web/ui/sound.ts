// The terminal's sounds: soft digital steps for the controls, relays and a chime for POWER ON. All made on the fly, so there are no audio files.
let ctx: BaseAudioContext | undefined;
let master: GainNode;
let on = false;
let left = false; // whether the page has been left, by going away or by not being used, since the audio was started
let hum: ConstantSourceNode | undefined; // what holds the speakers open
let resting: ReturnType<typeof setTimeout> | undefined;
let lastTick = -1; // when the time dial last ticked, on the audio's own clock

/** Sends the sounds to an audio context, through a limiter so that sounds on top of each other never crackle. */
export function connect(to: BaseAudioContext) {
  ctx = to;
  lastTick = -1;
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
  // An iPhone's ringer switch silences a page's sounds unless the page says it is playing something, as a video does.
  // It also pauses any music, so only while the sound is on. Only Safari has this; elsewhere the ringer makes no difference.
  const { audioSession } = navigator as Navigator & { audioSession?: { type: string } };
  if (audioSession) audioSession.type = on ? "playback" : "auto";
  if (on) connect(ctx ?? new AudioContext());
  else {
    release();
    if (ctx) master.gain.setTargetAtTime(0, ctx.currentTime, 0.02); // the chime may still be ringing
  }
  wake();
}

const REST_MS = 5 * 60_000;
/** Browsers close a page's output after 30 silent seconds, though its audio still says it is running. Speakers can take
    longer to open again than a button's sound lasts, so a level too faint to hear holds them open while the page is in use.
    No longer than that: an open output also keeps the computer from sleeping. */
function hold() {
  if (!on || !(ctx instanceof AudioContext) || document.visibilityState === "hidden") return;
  clearTimeout(resting);
  resting = setTimeout(leave, REST_MS);
  if (hum) return;
  hum = ctx.createConstantSource();
  hum.offset.value = 0.0001;
  hum.connect(ctx.destination);
  hum.start();
}
function release() {
  clearTimeout(resting);
  hum?.stop();
  hum = undefined;
}
function leave() {
  left = true;
  release();
}

/** Browsers cut a page's audio when it is left, and phones can leave it dead even when it says it is running.
    So the first press after coming back starts afresh. Browsers only allow that during a press. */
function wake() {
  if (!on || !(ctx instanceof AudioContext)) return;
  if (left) {
    left = false;
    release();
    void ctx.close();
    connect(new AudioContext());
  } else if (ctx.state !== "running") void ctx.resume();
  hold();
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

/** A softer bell, like a rubbed glass: its overtones are in tune and fade early. */
function glass(pitch: number, peak: number, len: number, at = 0) {
  for (const [ratio, loud, long] of [[1, 1, 1], [2.003, 0.3, 0.6], [3.01, 0.1, 0.3]])
    tone({ from: pitch * ratio, len: len * long, peak: peak * loud, at, attack: 0.012 });
}

/** A main breaker closing, for POWER ON. */
function breaker() {
  knock(1922, 5, 0.03, 0.6);
  knock(775, 3, 0.09, 1.1, 0.016);
  tone({ from: vary(118), to: 43, len: 0.16, peak: 1.2, at: 0.016 });
}

interface Steps { each: number; peak: number; at?: number; attack?: number; tail?: number; type?: OscillatorType }
/** The terminal's digital voice: one soft tone stepping through pitches. */
function steps(pitches: number[], { each, peak, at = 0, attack = 0.002, tail = 0.02, type = "square" }: Steps) {
  if (!on || !ctx) return;
  const t = ctx.currentTime + at;
  const end = t + each * pitches.length;
  const o = ctx.createOscillator();
  const soft = ctx.createBiquadFilter();
  const g = ctx.createGain();
  o.type = type;
  pitches.forEach((pitch, i) => o.frequency.setValueAtTime(pitch, t + i * each));
  soft.type = "lowpass";
  soft.frequency.value = 1500;
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(peak, t + attack);
  g.gain.setValueAtTime(peak, end - 0.002);
  g.gain.exponentialRampToValueAtTime(0.0005, end + tail);
  o.connect(soft).connect(g).connect(master);
  o.start(t);
  o.stop(end + tail + 0.01);
}

// The pitches a small button can start on, and how far it then falls. All from one scale, so any two sound right together.
const KEYS = [262, 294, 330, 392, 440];
const FALLS = [2 / 3, 3 / 4, 4 / 5];
let lastKey = -1;

/** A button: two low pitches, falling. Never on the same pitch twice in a row, and never quite as long or loud. */
export function press(heavy = false) {
  // Any key but the last one.
  lastKey = (lastKey + 1 + Math.floor(Math.random() * (KEYS.length - 1))) % KEYS.length;
  const from = heavy ? KEYS[lastKey] / 2 : KEYS[lastKey];
  const fall = FALLS[Math.floor(Math.random() * FALLS.length)];
  steps([from, from * fall], { each: vary(heavy ? 0.022 : 0.014, 0.15), peak: vary(heavy ? 0.6 : 0.55, 0.12) });
}

/** Gives every button on the page its sound, by mouse, touch or keyboard, and brings the sound back after the page has been left. */
export function wireButtons(): () => void {
  const stop = new AbortController();
  const options = { signal: stop.signal, capture: true };
  const find = (e: Event) => (e.target instanceof Element ? e.target.closest("button") : null);
  const isHeavy = (b: Element) => b.matches(".strong, .choice button");
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") leave();
    else if (on && ctx instanceof AudioContext) {
      void ctx.resume(); // enough on most computers, before any press
      hold();
    }
  }, options);
  addEventListener("pagehide", leave, options);
  document.addEventListener("pointermove", hold, options); // so the speakers are ready before the press
  // Before the listeners below, so the press that wakes the sound is heard too.
  for (const press of ["pointerdown", "touchend", "click", "keydown"]) {
    document.addEventListener(press, (e) => {
      if (!(e instanceof PointerEvent && e.type === "pointerdown" && e.pointerType !== "mouse")) wake(); // a finger going down is not yet a press
    }, options);
  }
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

const TICK_GAP = 0.07; // seconds
/** One notch of the time dial, higher the further along it is (0 to 1). Dragged fast, it ticks no faster than it can be heard, and softer. */
export function tick(along: number) {
  if (!on || !ctx) return;
  const gap = ctx.currentTime - lastTick;
  if (gap < TICK_GAP) return;
  lastTick = ctx.currentTime;
  steps([220 * 2 ** along], { each: 0.01, peak: gap < 0.15 ? 0.13 : 0.24, attack: 0.005, tail: 0.03, type: "triangle" });
}
/** One stroke of the teletype, on one of three pitches so that it patters like data. */
export const type = () => steps([[260, 310, 390][Math.floor(Math.random() * 3)]], { each: 0.007, peak: 0.2, tail: 0.015 });
/** The camera swinging round to a new target: the tone climbs in steps, settles, and locks on. */
export const swing = () => {
  steps([110, 131, 147, 165, 196, 220, 262, 294, 262, 247, 220], { each: 0.05, peak: 0.05, at: 0.1, tail: 0.04 });
  steps([330, 440], { each: 0.05, peak: 0.13, at: 0.74, tail: 0.12 });
};
/** The breaker closes, the tube hums as it warms up, a relay brings in each panel, and a chime says you are logged in. */
export const power = () => {
  breaker();
  tone({ from: 55, to: 120, len: 1.1, attack: 0.5, peak: 0.3, at: 0.05, type: "triangle" });
  tone({ from: 2200, to: 7800, len: 0.5, attack: 0.15, peak: 0.018, at: 0.1 }); // the faint whine of a picture tube
  for (const at of PARTS_AT) { knock(2400, 8, 0.04, 0.18, at); knock(1100, 4, 0.06, 0.24, at + 0.02); }
  // Four calm notes: up, back a little, then up to the highest, which rings longest. That one is softer, as high notes sound louder, most of all on a phone.
  [587, 880, 740, 1175].forEach((pitch, i) => glass(pitch, i < 3 ? 0.14 : 0.1, i < 3 ? 1.5 : 1.88, 1.65 + i * 0.24));
};
/** An alarm bell, rung hard. */
export const alarm = () => { for (let i = 0; i < 9; i++) bell(980, 0.17, 0.22, 0.12 + i * 0.075); };
