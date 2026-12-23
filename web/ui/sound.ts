// Relay clicks and soft radio beeps, made on the fly so there are no audio files.
let ctx: AudioContext | undefined;
let master: GainNode;
let on = false;

export function setSound(value: boolean) {
  on = value;
  if (on && !ctx) {
    ctx = new AudioContext();
    master = ctx.createGain();
    master.gain.value = 0.32;
    master.connect(ctx.destination);
  }
  if (on) void ctx?.resume();
}

const env = (g: GainNode, t: number, peak: number, len: number) => {
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + 0.004);
  g.gain.exponentialRampToValueAtTime(0.0001, t + len);
};
function tone(freq: number, len: number, peak = 0.3, delay = 0, type: OscillatorType = "sine", to = freq) {
  if (!on || !ctx) return;
  const t = ctx.currentTime + delay;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  o.frequency.exponentialRampToValueAtTime(to, t + len);
  env(g, t, peak, len);
  o.connect(g).connect(master);
  o.start(t);
  o.stop(t + len + 0.02);
}
function noise(freq: number, len: number, peak: number, delay = 0) {
  if (!on || !ctx) return;
  const t = ctx.currentTime + delay;
  const b = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * len), ctx.sampleRate);
  const d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const s = ctx.createBufferSource();
  const f = ctx.createBiquadFilter();
  const g = ctx.createGain();
  s.buffer = b;
  f.type = "bandpass";
  f.frequency.value = freq;
  f.Q.value = 1.4;
  env(g, t, peak, len);
  s.connect(f).connect(g).connect(master);
  s.start(t);
}

export const relay = () => { noise(2600, 0.03, 0.9); tone(150, 0.05, 0.5, 0, "triangle", 70); noise(1500, 0.025, 0.4, 0.045); };
export const beep = () => tone(880, 0.13, 0.16);
export const lock = () => { relay(); tone(660, 0.1, 0.16, 0.12); tone(990, 0.2, 0.16, 0.26); };
export const tick = () => noise(3400, 0.012, 0.35);
export const type = () => noise(1900, 0.016, 0.22);
export const power = () => { relay(); tone(55, 1.3, 0.4, 0.05, "triangle", 170); tone(880, 0.12, 0.14, 0.95); tone(1175, 0.22, 0.14, 1.12); };
export const alarm = () => [0, 0.24, 0.48].forEach((d) => tone(520, 0.16, 0.2, d, "triangle"));
