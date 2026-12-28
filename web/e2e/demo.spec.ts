import { type Page, expect, test } from "@playwright/test";
import { enter, serve } from "./helpers";

const demo = (page: Page) => page.getByRole("region", { name: "Demo" });
const next = (page: Page) => demo(page).getByRole("button", { name: "Next" }).click();

for (const call of ["OPEN", "CLOSE"]) {
  test(`calling ${call} leads to the reveal`, async ({ page }) => {
    await enter(page);
    await page.getByRole("button", { name: "Play Demo" }).click();
    for (let i = 0; i < 4; i++) await next(page);
    await expect(demo(page)).toContainText("Step 5 of 7");
    await expect(demo(page).getByRole("img", { name: "1 IN 125" })).toBeVisible();
    await expect(demo(page)).toContainText("The UK considers closing airspace at 1 in 20 (5%). Educational estimate. Not aviation advice.");
    await demo(page).getByRole("button", { name: call, exact: true }).click();
    const said = (label: string) => demo(page).locator(".verdicts > div", { hasText: label });
    await expect(said("You said").getByRole("img", { name: call })).toBeVisible();
    await expect(said("Spain and France").getByRole("img", { name: "CLOSE" })).toBeVisible();
    await expect(said("Model said").getByRole("img", { name: "10:22" })).toBeVisible();
    await expect(said("Really fell").getByRole("img", { name: "10:01" })).toBeVisible();
    await expect(demo(page)).toContainText("21 minutes late, from an orbit 14 hours old. Its window: 08:08 to 15:32.");
    await expect(demo(page)).toContainText("Educational estimate. Not aviation advice.");
    await expect(demo(page).locator(".tele")).toContainText("10:01 UTC");
    await next(page);
    await expect(demo(page).getByRole("heading", { name: "Why close for 1 in 125?" })).toBeVisible();
    await expect(demo(page).locator(".tele")).toContainText("ABOUT TWO MINUTES");
    await expect(demo(page).locator(".tele")).toContainText("NOT BECAUSE A HIT WAS LIKELY");
    await expect(demo(page)).toContainText("Spain 1.7%, France 0.2%. Europe’s warning gave a 10.6-hour window and no chances. Spread evenly, that is about 1.1% for Spain, by our sum.");
    await expect(demo(page)).toContainText("Educational estimate. Not aviation advice.");
    const finish = demo(page).getByRole("button", { name: "Finish" });
    for (const height of [900, 680]) {
      await page.setViewportSize({ width: 1440, height });
      await expect(finish).toBeInViewport({ ratio: 1 });
    }
    await finish.click();
    await expect(demo(page)).toBeHidden();
  });
}

test("Back, Exit and Escape", async ({ page }) => {
  await enter(page);
  await page.getByRole("button", { name: "Play Demo" }).click();
  await next(page);
  await demo(page).getByRole("button", { name: "Back" }).click();
  await expect(demo(page)).toContainText("Step 1 of 7");
  await demo(page).getByRole("button", { name: "Exit demo" }).click();
  await expect(demo(page)).toBeHidden();
  await page.getByRole("button", { name: "Play Demo" }).click();
  await page.keyboard.press("Escape");
  await expect(demo(page)).toBeHidden();
  await expect(page.locator("#left")).toBeVisible();
});

test("/#demo opens the demo directly, even with the feed down", async ({ page }) => {
  await serve(page, null);
  await page.goto("/#demo");
  await expect(demo(page)).toContainText("Step 1 of 7");
});

test("the panel keeps clear of the rocket, and its size does not jump as the text types out", async ({ page }) => {
  await serve(page);
  await page.goto("/#demo");
  for (let step = 1; step <= 7; step++) {
    await expect(demo(page)).toContainText(`Step ${step} of 7`);
    const first = (await demo(page).boundingBox())!;
    await expect.poll(async () => {
      const f = await page.locator("#leader rect").boundingBox();
      return !!f && f.y + f.height < first.y;
    }, { message: `step ${step}` }).toBe(true);
    expect((await demo(page).boundingBox())!.height).toBe(first.height);
    if (step < 7) await demo(page).getByRole("button", { name: step === 5 ? "CLOSE" : "Next" }).click();
  }
});

/**
 * The frame round the rocket, once the camera has stopped. A slow machine can go half a second between
 * two frames in mid-flight, so it must stay put for 3 drawn frames as well as for half a second.
 */
const settled = (page: Page) => page.evaluate(() => new Promise<{ y: number; height: number }>((done) => {
  let was = "", since = 0, frames = 0;
  const look = (t: number) => {
    const { y, height } = document.querySelector("#leader rect")!.getBoundingClientRect();
    const now = `${Math.round(y)} ${Math.round(height)}`;
    if (now !== was || !height) [was, since, frames] = [now, t, 0];
    else if (++frames >= 3 && t - since >= 500) return done({ y, height });
    requestAnimationFrame(look);
  };
  requestAnimationFrame(look);
}));

for (const height of [705, 600, 500]) {
  test(`in a window only ${height} high, the text scrolls and leaves the rocket in view`, async ({ page }) => {
    test.slow(); // seven camera flights
    await page.setViewportSize({ width: 1180, height });
    await serve(page);
    await page.goto("/#demo");
    for (let step = 1; step <= 7; step++) {
      await expect(demo(page)).toContainText(`Step ${step} of 7`);
      expect(await demo(page).evaluate((d) => d.scrollTop), `step ${step} starts at the top`).toBe(0);
      const frame = await settled(page);
      expect(frame.y, `rocket below the top at step ${step}`).toBeGreaterThan(0);
      expect(frame.y + frame.height, `rocket clear of the text at step ${step}`).toBeLessThan((await demo(page).boundingBox())!.y);
      await demo(page).evaluate((d) => d.scrollTo(0, d.scrollHeight));
      await expect(demo(page).locator(".count")).toBeInViewport({ ratio: 1 });
      if (step < 7) await demo(page).getByRole("button", { name: step === 5 ? "CLOSE" : "Next" }).click();
    }
  });
}
