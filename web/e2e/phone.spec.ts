import { type Page, expect, test } from "@playwright/test";
import { card, enter, located, feedOf, noSideways, pick, serve } from "./helpers";

const box = async (page: Page, selector: string) => (await page.locator(selector).boundingBox())!;
const frame = (page: Page) => page.locator("#leader rect");
const demo = (page: Page) => page.getByRole("region", { name: "Demo" });

for (const [width, height] of [[360, 640], [375, 553], [390, 664]]) {
  test.describe(`on a ${width} by ${height} phone`, () => {
    test.use({ viewport: { width, height }, hasTouch: true, isMobile: true, contextOptions: { reducedMotion: "reduce" } });

    test("a selected object leaves the globe in view", async ({ page }) => {
      await enter(page);
      await page.getByRole("button", { name: "Objects" }).tap();
      await pick(page, "SL-3 R/B");
      await expect(page.locator("#left")).toBeHidden();
      const sheet = await box(page, "#card");
      expect(sheet.height).toBeLessThanOrEqual(Math.max(200, height * 0.32));
      // The chance and the dial show without scrolling; the rest is there to scroll to.
      for (const part of [card(page).getByRole("img", { name: "9.5%" }), card(page).getByLabel("Move through time")]) {
        const b = (await part.boundingBox())!;
        expect(b.y).toBeGreaterThanOrEqual(sheet.y);
        expect(b.y + b.height).toBeLessThanOrEqual(sheet.y + sheet.height);
      }
      await expect.poll(async () => { const f = await frame(page).boundingBox(); return !!f && f.y > 50 && f.y + f.height < sheet.y; }).toBe(true);
      await card(page).getByText("Launched").scrollIntoViewIfNeeded();
      await expect(card(page).getByText("Launched")).toBeInViewport();
      await expect(card(page).getByRole("button", { name: "Close card" })).toBeInViewport();
      await noSideways(page);
    });

    test("the time dial moves the object from the card", async ({ page }) => {
      await enter(page);
      await page.getByRole("button", { name: "Objects" }).tap();
      await pick(page, "SL-3 R/B");
      await expect(page.getByLabel("Move through time")).toHaveCount(1);
      await card(page).getByLabel("Move through time").fill("1000");
      await expect(card(page).locator("output")).toContainText("Most likely moment.");
    });

    test("Play Demo is always on screen, and no menu covers the whole globe", async ({ page }) => {
      await enter(page);
      const play = page.getByRole("button", { name: "Play Demo" });
      await expect(play).toHaveCount(1);
      await expect(play).toBeInViewport({ ratio: 1 });
      for (const name of ["Objects", "Settings"]) {
        await page.getByRole("button", { name, exact: true }).tap();
        await expect(play).toBeInViewport({ ratio: 1 });
        expect((await page.locator(".panel.open").boundingBox())!.y).toBeGreaterThan(height * 0.4);
        await expect(page.locator(".panel.open")).toHaveCount(1);
      }
      await page.getByRole("button", { name: "Objects" }).tap();
      await pick(page, "SL-3 R/B");
      await expect(play).toBeInViewport({ ratio: 1 });
      // A menu takes the card's place rather than lying on top of it.
      await page.getByRole("button", { name: "Settings", exact: true }).tap();
      await expect(card(page)).toBeHidden();
      await page.getByRole("button", { name: "Settings", exact: true }).tap();
      await expect(card(page)).toBeVisible();
    });

    test("the calculation goes back to the card", async ({ page }) => {
      await enter(page);
      await page.getByRole("button", { name: "Objects" }).tap();
      await pick(page, "SL-3 R/B");
      await page.getByRole("button", { name: "Show the calculation" }).tap();
      await expect(page.locator("#right")).toContainText("4,000");
      await expect(card(page)).toBeHidden();
      await noSideways(page);
      await page.locator("#detail").getByRole("button", { name: "Close" }).tap();
      await expect(page.locator("#right")).toBeHidden();
      await expect(card(page)).toBeVisible();
    });

    test("the demo never needs scrolling and never covers the rocket", async ({ page }) => {
      await serve(page, feedOf([located()]));
      await page.goto("/#demo");
      for (let step = 1; step <= 7; step++) {
        await expect(demo(page)).toContainText(`Step ${step} of 7`);
        expect(await demo(page).evaluate((d) => d.scrollHeight - d.clientHeight), `step ${step} scrolls`).toBeLessThanOrEqual(0);
        await expect(demo(page).getByRole("button", { name: "Exit demo" })).toBeInViewport({ ratio: 1 });
        await expect.poll(async () => {
          const f = await frame(page).boundingBox();
          return !!f && f.y > 50 && f.y + f.height < (await box(page, "#demo")).y;
        }, { message: `rocket clear at step ${step}` }).toBe(true);
        await noSideways(page);
        if (step < 7) await demo(page).getByRole("button", { name: step === 5 ? "CLOSE" : "Next" }).tap();
      }
      await demo(page).getByRole("button", { name: "Finish" }).tap();
      await expect(page.getByRole("button", { name: "Play Demo" })).toBeInViewport();
    });
  });
}
