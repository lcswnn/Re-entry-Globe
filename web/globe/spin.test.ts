import { expect, test } from "vitest";
import { Spin } from "./spin";

/** A drag to the right at a steady speed in pixels per second, let go after a pause. */
function flick(speed: number, pause = 8, down = 0) {
  const spin = new Spin();
  spin.grab(0, 0, 0);
  for (let t = 8; t <= 160; t += 8) spin.move((speed * t) / 1000, (down * t) / 1000, t);
  spin.release(160 + pause);
  return spin;
}
/** How far it turns before stopping, and for how long, at a frame rate. */
function run(spin: Spin, fps = 60) {
  let x = 0, y = 0, frames = 0;
  const steps: number[] = [];
  while (spin.turning && frames < fps * 60) {
    const [dx, dy] = spin.step(1 / fps, 1);
    x += dx; y += dy; frames++; steps.push(dx);
  }
  return { x, y, seconds: frames / fps, steps };
}

test("let go while moving, and it carries on at the speed of the finger", () => {
  const [dx, dy] = flick(600, 8, -300).step(1 / 60, 1);
  expect(dx).toBeGreaterThan(8); // 600 px/s is 10 px a frame
  expect(dx).toBeLessThan(10.5);
  expect(dy / dx).toBeCloseTo(-0.5);
});
test("it slows down smoothly and stops, without creeping along at the end", () => {
  const { steps, seconds } = run(flick(1000));
  expect(steps.every((d, i) => i === 0 || d < steps[i - 1])).toBe(true);
  expect(seconds).toBeGreaterThan(2);
  expect(seconds).toBeLessThan(3.5);
  const slow = steps.filter((d) => d * 60 < 50).length / 60; // time spent under 50 px/s
  expect(slow).toBeLessThan(0.8);
  expect(steps.at(-1)! * 60).toBeLessThan(5); // no jolt
});
test("a harder flick spins further", () => {
  expect(run(flick(1600)).x).toBeGreaterThan(run(flick(800)).x * 1.8);
});
test("a wild flick has a top speed", () => {
  expect(run(flick(50_000)).x).toBeCloseTo(run(flick(20_000)).x);
});
test("holding still before letting go does not spin it", () => {
  expect(flick(1000, 150).turning).toBe(false);
});
test("it still spins on a slow device, which reports the finger, and its leaving, only now and then", () => {
  const slow = (pause: number) => {
    const spin = new Spin();
    spin.grab(0, 0, 0);
    for (const t of [90, 180, 270, 360]) spin.move(t, 0, t); // 1000 px/s
    spin.release(360 + pause);
    return spin;
  };
  const [dx] = slow(94).step(1 / 60, 1);
  expect(dx).toBeGreaterThan(15);
  expect(dx).toBeLessThan(17);
  expect(slow(250).turning).toBe(false); // held still
});
test("a slow drag does not creep on", () => {
  expect(flick(15).turning).toBe(false);
});
test("only the last moments of the drag count", () => {
  const spin = new Spin();
  spin.grab(0, 0, 0);
  for (let t = 8; t <= 400; t += 8) spin.move(t, 0, t); // right...
  for (let t = 8; t <= 160; t += 8) spin.move(400 - t, 0, 400 + t); // ...then back left
  spin.release(568);
  expect(spin.step(1 / 60, 1)[0]).toBeLessThan(-10);
});
test("taking hold stops it", () => {
  const spin = flick(1000);
  spin.grab(0, 0, 200);
  expect(spin.turning).toBe(false);
});
test("it turns as far on a slow screen as on a fast one", () => {
  expect(run(flick(1000), 12).x / run(flick(1000), 120).x).toBeCloseTo(1, 1);
});
