// Letting go of the Earth while dragging it: it carries on at the speed of the finger, then slows to a stop.
const RECENT = 100; // ms of the drag that decide the speed
const HELD = 80; // ms without moving before letting go that mean it was put down
const FASTEST = 2500; // pixels per second
const START = 30; // slower than this and it was put down, not thrown
const DRAG = 60; // pixels per second lost every second, however slow it goes: this is what brings it to rest

export class Spin {
  turning = false;
  private path: { x: number; y: number; t: number }[] = [];
  private vx = 0;
  private vy = 0;

  /** The finger takes hold, which stops any spin. Times are in ms. */
  grab(x: number, y: number, t: number) {
    this.stop();
    this.path = [{ x, y, t }];
  }
  move(x: number, y: number, t: number) {
    if (this.path.length) this.path.push({ x, y, t });
  }
  release(t: number) {
    const path = this.path;
    this.path = [];
    if (path.length < 2) return;
    const b = path[path.length - 1];
    // A slow device reports the finger, and its leaving, only once a frame. That gap is not a pause.
    if (t - b.t > Math.max(HELD, 1.5 * (b.t - path[path.length - 2].t))) return;
    // Where the finger was a moment before the end, between two reports.
    const from = Math.max(path[0].t, b.t - RECENT);
    const i = path.findIndex((p, n) => n > 0 && p.t >= from);
    const [p, q] = [path[i - 1], path[i]];
    const f = (from - p.t) / (q.t - p.t || 1);
    const seconds = Math.max(16, b.t - from) / 1000;
    const vx = (b.x - p.x - (q.x - p.x) * f) / seconds, vy = (b.y - p.y - (q.y - p.y) * f) / seconds;
    const speed = Math.hypot(vx, vy);
    if (speed < START) return;
    const k = Math.min(1, FASTEST / speed);
    this.vx = vx * k;
    this.vy = vy * k;
    this.turning = true;
  }
  stop() {
    this.turning = false;
    this.path = [];
  }
  /** How many pixels of dragging the next dt seconds are worth. A larger glide spins for longer. */
  step(dt: number, glide: number): [number, number] {
    if (!this.turning) return [0, 0];
    // Air-like resistance plus steady friction, worked out exactly, so the frame rate makes no difference.
    const speed = Math.hypot(this.vx, this.vy), rub = DRAG * glide;
    const t = Math.min(dt, glide * Math.log(1 + speed / rub)); // it stops at the second of these
    const left = Math.exp(-t / glide);
    const d = ((speed + rub) * glide * (1 - left) - rub * t) / speed;
    const moved: [number, number] = [this.vx * d, this.vy * d];
    const k = ((speed + rub) * left - rub) / speed;
    this.vx *= k;
    this.vy *= k;
    if (t < dt) this.turning = false;
    return moved;
  }
}
