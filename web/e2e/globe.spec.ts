import { expect, test } from "@playwright/test";
import { card, enter, feedOf, located, overdue, pick } from "./helpers";

test("selecting an object frames it on the globe", async ({ page }) => {
  await enter(page);
  const frame = page.locator("#leader rect");
  await expect(frame).toBeHidden();
  await pick(page, "SL-3 R/B");
  await expect(frame).toBeVisible();
  await expect.poll(async () => (await frame.boundingBox())!.width).toBeGreaterThan(60);
  await expect(page.locator("#labels")).toContainText("Most likely, ± 2 hours");
});

test("the likeliest lap is named, with how many there could be", async ({ page }) => {
  await enter(page);
  const shown = page.locator("#labels :is(.laps, .pulse):visible");
  await expect(shown).toHaveCount(0);
  await pick(page, "SL-3 R/B");
  await page.getByRole("button", { name: "See likely spot" }).click();
  await expect(shown).toHaveText(["Most likely, ± 2 hoursLikeliest of 3 laps"]); // a window of 4 hours, at 88 minutes a lap
  await page.keyboard.press("Escape");
  await expect(shown).toHaveCount(0);
});

test("clicking an object's label on the globe selects it", async ({ page }) => {
  await enter(page);
  const label = page.locator("#labels .obj:visible").first();
  const name = await label.textContent();
  await label.dispatchEvent("click");
  await expect(card(page).getByRole("heading", { name: name! })).toBeVisible();
});

test("without 3D, the list and cards still work", async ({ page }) => {
  await page.addInitScript(() => {
    const real = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, ...rest: unknown[]) {
      return kind.startsWith("webgl") ? null : Reflect.apply(real, this, [kind, ...rest]);
    } as typeof real;
  });
  await enter(page);
  await expect(page.getByText("This browser can't draw the globe. The list still works.")).toBeVisible();
  await pick(page, "SL-3 R/B");
  await expect(card(page)).toContainText("San Francisco Oceanic");
});

test("a stale feed shows its age", async ({ page }) => {
  await enter(page, feedOf([located()], 7));
  await expect(page.getByText("Last updated 7 hours ago")).toBeVisible();
  await pick(page, "SL-3 R/B");
  await expect(card(page)).toBeVisible();
});

test("with the data feed down the terminal still opens and the demo is offered", async ({ page }) => {
  await enter(page, null);
  await expect(page.getByText("Live objects could not be loaded. Play the demo while we retry.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Play Demo" })).toBeVisible();
});

test("an object past its window waits for confirmation", async ({ page }) => {
  await enter(page, feedOf([overdue()]));
  await pick(page, "LATE R/B");
  await expect(card(page)).toContainText("Expected to have fallen. Waiting for confirmation.");
  await expect(card(page)).not.toContainText("%");
});
