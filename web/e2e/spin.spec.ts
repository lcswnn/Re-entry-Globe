import { type Page, expect, test } from "@playwright/test";
import { enter } from "./helpers";

/** Where the objects' names stand on the screen. */
const spots = (page: Page) => page.evaluate(() => [...document.querySelectorAll<HTMLElement>("#labels span")].map((el) => {
  const m = new DOMMatrix(el.style.transform);
  return [m.e, m.f];
}));
/** Waits until the screen has been drawn again this many times: a busy test machine may manage only one a second. */
const drawn = (page: Page, times: number) => page.evaluate(async (n) => {
  for (let i = 0; i < n; i++) await new Promise(requestAnimationFrame);
}, times);
/** The most any name moves in a moment with nobody touching the Earth, in pixels. */
async function drift(page: Page, ms = 400) {
  await drawn(page, 2); // the last drag is drawn
  const a = await spots(page);
  await page.waitForTimeout(ms);
  await drawn(page, 2);
  const b = await spots(page);
  return Math.max(...a.map(([x, y], i) => Math.hypot(b[i][0] - x, b[i][1] - y)));
}
async function settled(page: Page) {
  await expect(page.locator("#terminal")).toHaveClass(/waking/); // it has begun
  await expect(page.locator("#terminal")).not.toHaveClass(/waking/);
}

/** Real input that carries its own times, so a slow test machine sees the same flick as a fast one: 200 pixels in an eighth of a second. */
async function flick(page: Page, hold = 0, y = 640) {
  const cdp = await page.context().newCDPSession(page);
  const began = Date.now() / 1000;
  const send = (type: "mousePressed" | "mouseMoved" | "mouseReleased", i: number, late = 0) =>
    cdp.send("Input.dispatchMouseEvent", { type, x: 600 + i * 25, y, button: "left", buttons: type === "mouseReleased" ? 0 : 1, clickCount: 1, timestamp: began + i * 0.016 + late });
  await page.mouse.move(600, y);
  await Promise.all([send("mousePressed", 0), ...[1, 2, 3, 4, 5, 6, 7, 8].map((i) => send("mouseMoved", i)), send("mouseReleased", 8, hold / 1000)]);
}

test("a flick spins the Earth, and it slows to a stop", async ({ page }) => {
  await enter(page);
  await settled(page);
  await flick(page);
  expect(await drift(page)).toBeGreaterThan(30);
  await expect.poll(() => drift(page), { timeout: 40_000 }).toBeLessThan(3);
});
test("holding the Earth still before letting go leaves it there", async ({ page }) => {
  await enter(page);
  await settled(page);
  await flick(page, 250);
  expect(await drift(page)).toBeLessThan(3);
});
test("the Earth keeps up with a drag made while the screen is still turning on", async ({ page }) => {
  await enter(page);
  await page.waitForFunction(() => [600, 800].every((x) => document.elementFromPoint(x, 460)?.id === "globe")); // the picture has opened that far
  await flick(page, 250, 460);
  expect(await drift(page)).toBeLessThan(3);
});
test("pressing a spinning Earth stops it", async ({ page }) => {
  await enter(page);
  await settled(page);
  await flick(page);
  expect(await drift(page, 200)).toBeGreaterThan(10);
  await page.mouse.down();
  await page.waitForTimeout(100);
  expect(await drift(page)).toBeLessThan(3);
  await page.mouse.up();
  expect(await drift(page)).toBeLessThan(3);
});
test.describe("close up, in the demo, where nothing else moves", () => {
  const view = (page: Page) => page.screenshot({ clip: { x: 300, y: 80, width: 840, height: 480 } });
  /** Waits until the picture holds still, and returns it. */
  async function rest(page: Page) {
    let last = await view(page);
    await expect(async () => {
      const before = last;
      await page.waitForTimeout(250);
      await drawn(page, 2);
      last = await view(page);
      expect(last.equals(before)).toBe(true);
    }).toPass({ timeout: 30_000 });
    return last;
  }
  const play = (page: Page) => page.getByRole("button", { name: "Play Demo" }).click();
  test.beforeEach(async ({ page }) => {
    await enter(page);
    await settled(page);
    await page.getByRole("button", { name: /^Old screen/ }).click(); // no moving grain
  });

  test("a flick turns the view, and it comes to rest", async ({ page }) => {
    await play(page);
    await rest(page);
    await flick(page, 0, 500);
    const a = await view(page);
    await page.waitForTimeout(250);
    await drawn(page, 2);
    expect((await view(page)).equals(a)).toBe(false);
    await rest(page);
  });
  test("moving on stops the spin", async ({ page }) => {
    await play(page);
    const usual = await rest(page);
    await page.getByRole("button", { name: "Exit demo" }).click();
    await flick(page);
    await play(page);
    expect((await rest(page)).equals(usual)).toBe(true);
  });
});

test.describe("with reduced motion", () => {
  test.use({ contextOptions: { reducedMotion: "reduce" } });
  test("a flick does not spin it", async ({ page }) => {
    await enter(page);
    await flick(page);
    expect(await drift(page)).toBeLessThan(3);
  });
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 664 }, hasTouch: true, isMobile: true });
  type Finger = { x: number; y: number };
  const fingers = async (page: Page) => {
    const cdp = await page.context().newCDPSession(page);
    return (type: "touchStart" | "touchMove" | "touchEnd", ...touchPoints: Finger[]) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints });
  };
  test("a flick of the finger spins the Earth", async ({ page }) => {
    await enter(page);
    await settled(page);
    const cdp = await page.context().newCDPSession(page);
    const began = Date.now() / 1000;
    const send = (type: "touchStart" | "touchMove" | "touchEnd", i: number) =>
      cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x: 80 + i * 25, y: 300 }], timestamp: began + i * 0.016 });
    await Promise.all([send("touchStart", 0), ...[1, 2, 3, 4, 5, 6, 7, 8].map((i) => send("touchMove", i)), send("touchEnd", 9)]);
    expect(await drift(page)).toBeGreaterThan(20);
  });
  test("a pinch does not spin it", async ({ page }) => {
    await enter(page);
    await settled(page);
    const touch = await fingers(page);
    const pair = (i: number, gap = 0) => [{ x: 160 - i * 8, y: 300 + gap }, { x: 220 + i * 8, y: 300 }];
    await touch("touchStart", ...pair(0));
    for (let i = 1; i <= 8; i++) await touch("touchMove", ...pair(i));
    await touch("touchMove", ...pair(9));
    await touch("touchEnd", pair(9)[1]); // one finger leaves first, and the other slips
    await touch("touchMove", { x: 320, y: 300 });
    await touch("touchEnd");
    expect(await drift(page)).toBeLessThan(3);
  });
});
