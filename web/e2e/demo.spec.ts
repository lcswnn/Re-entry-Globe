import { type Page, expect, test } from "@playwright/test";
import { enter, noSideways, serve } from "./helpers";

const demo = (page: Page) => page.getByRole("region", { name: "Demo" });
const next = (page: Page) => demo(page).getByRole("button", { name: "Next" }).click();

for (const call of ["OPEN", "CLOSE"]) {
  test(`calling ${call} leads to the reveal`, async ({ page }) => {
    await enter(page);
    await page.getByRole("button", { name: "Play Demo" }).click();
    for (let i = 0; i < 4; i++) await next(page);
    await expect(demo(page)).toContainText("Step 5 of 6");
    await demo(page).getByRole("button", { name: call, exact: true }).click();
    const said = (label: string) => demo(page).locator(".verdicts > div", { hasText: label });
    await expect(said("You said").getByRole("img", { name: call })).toBeVisible();
    await expect(said("Spain and France").getByRole("img", { name: "CLOSE" })).toBeVisible();
    await expect(said("The model").getByRole("img", { name: "1.5%" })).toBeVisible();
    await expect(demo(page)).toContainText("Spain 1.5%, France 0.3%. Its full OPEN or CLOSE call arrives when flight data is added.");
    await expect(demo(page)).toContainText("Educational estimate. Not aviation advice.");
    await expect(demo(page)).toContainText("Why only 1.5%? The stage would cross Spain in about two minutes, and it could have fallen at any time over seven hours.");
    await expect(demo(page)).toContainText("closed because the harm could have been severe, not because a hit was likely.");
    await expect(demo(page).locator(".tele")).toContainText("10:01 UTC", { timeout: 15_000 });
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
  await expect(demo(page)).toContainText("Step 1 of 6");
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
  await expect(demo(page)).toContainText("Step 1 of 6");
});

test("fits a phone", async ({ browser }) => {
  const page = await browser.newPage({ viewport: { width: 360, height: 780 }, hasTouch: true, isMobile: true });
  await serve(page);
  await page.goto("/#demo");
  for (let i = 0; i < 4; i++) await next(page);
  await noSideways(page);
  await demo(page).getByRole("button", { name: "CLOSE" }).tap();
  await expect(demo(page).getByRole("button", { name: "Finish" })).toBeInViewport();
  await noSideways(page);
  await page.close();
});

for (const [width, height] of [[390, 664], [360, 780], [1440, 900]]) {
  test(`the panel never covers the rocket at ${width} by ${height}`, async ({ browser }) => {
    const page = await browser.newPage({ viewport: { width, height }, reducedMotion: "reduce" });
    await serve(page);
    await page.goto("/#demo");
    const frame = page.locator("#leader rect");
    const clear = async (step: number) => {
      await expect(demo(page)).toContainText(`Step ${step} of 6`);
      await expect.poll(async () => {
        const [f, d, h] = [await frame.boundingBox(), await demo(page).boundingBox(), await page.locator("h1").boundingBox()];
        return !!f && !!d && !!h && f.y > h.y + h.height && f.y + f.height < d.y;
      }, { message: `step ${step}` }).toBe(true);
    };
    for (let step = 1; step <= 4; step++) { await clear(step); await next(page); }
    await clear(5);
    await demo(page).getByRole("button", { name: "CLOSE" }).click();
    await clear(6);
    await noSideways(page);
    await page.close();
  });
}
