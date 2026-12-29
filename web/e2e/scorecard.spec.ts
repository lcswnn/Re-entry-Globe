import { type Page, expect, test } from "@playwright/test";
import { card, enter, noSideways, pick, serve, serveScores } from "./helpers";

const right = (page: Page) => page.locator("#right");
const open = (page: Page) => page.getByRole("button", { name: "How wrong were we?" }).click();

test("shows each fall against what we said, and adds them up", async ({ page }) => {
  await serveScores(page);
  await enter(page);
  await open(page);
  await expect(right(page).getByRole("row", { name: /5\.3 h late 44% of the time left, inside our window/ })).toBeVisible();
  await expect(right(page).getByRole("row", { name: /3\.6 h early 120% of the time left, outside our window/ })).toBeVisible();
  await expect(right(page)).toContainText("7 of 8");
  await expect(right(page)).toContainText("Worst miss for the time left: LATE R/B, 3.6 h early with 3 hours to go.");
  await expect(right(page)).toContainText("too few to judge");
  await expect(right(page)).toContainText("SL-3 R/B (27 December)");
});

test("the test on past falls stands below the live record, and is called a test", async ({ page }) => {
  await serveScores(page);
  await enter(page);
  await open(page);
  await expect(right(page).getByRole("heading")).toHaveText(["How wrong were we?", "The live record", "A test on past falls", "Whose word we take"]);
  await expect(right(page).getByRole("row", { name: /^3 hours 20\.0% \(36 min\) 50% 94%$/ })).toHaveCount(1);
});

test("before any fall is scored, it says so", async ({ page }) => {
  await serveScores(page, { falls: [], waiting: [] });
  await enter(page);
  await open(page);
  await expect(right(page)).toContainText("No fall has been scored yet");
});

test("without the record, the test on past falls still shows", async ({ page }) => {
  await serveScores(page, null);
  await enter(page);
  await open(page);
  await expect(right(page)).toContainText("The live record could not be loaded");
  await expect(right(page).getByRole("row", { name: /^10 days/ })).toHaveCount(1);
});

test("the scorecard clears the selection and also opens from a direct link", async ({ page }) => {
  await serveScores(page);
  await enter(page);
  await pick(page, "SL-3 R/B");
  await expect(page.locator("#band")).toBeVisible();
  await open(page);
  await expect(page.locator("#band")).toHaveCount(0);
  await expect(card(page)).toBeHidden();
  await right(page).getByRole("button", { name: "Close" }).click();
  await expect(card(page)).toHaveCount(0);
  await page.goto("about:blank");
  await serve(page);
  await page.goto("/#scorecard");
  await expect(right(page)).toContainText("ELECTRON R/B");
});

test("the buttons at the top open and close their panels, and swap one for the other", async ({ page }) => {
  await serveScores(page);
  await enter(page);
  const scores = page.getByRole("button", { name: "How wrong were we?" }), how = page.getByRole("button", { name: "How it works" });
  await pick(page, "SL-3 R/B");
  await how.click();
  await expect(page.locator("#band, #card")).toHaveCount(0);
  await scores.click();
  await expect(right(page)).toContainText("The live record");
  await expect(scores).toHaveAttribute("aria-expanded", "true");
  await how.click();
  await expect(right(page)).toContainText("The method");
  await how.click();
  await expect(right(page)).toHaveCount(0);
  await scores.click();
  await scores.click();
  await expect(right(page)).toHaveCount(0);
  await expect(scores).toHaveAttribute("aria-expanded", "false");
});

test("on a phone, Close shuts the whole sheet", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 664 });
  await serveScores(page);
  await enter(page);
  await page.getByRole("button", { name: "Settings" }).click();
  await open(page);
  await right(page).getByRole("button", { name: "Close" }).click();
  await expect(right(page)).toBeHidden();
});

for (const [width, height] of [[1440, 900], [1024, 700], [390, 664], [360, 640]]) {
  test(`fits at ${width} by ${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await serveScores(page);
    await enter(page);
    if (width <= 1000) await page.getByRole("button", { name: "Settings" }).click();
    await open(page);
    await expect(right(page)).toContainText("ELECTRON R/B");
    await page.screenshot({ path: `test-results/scorecard-${width}.png` });
    await noSideways(page);
    expect(await right(page).evaluate((e) => e.scrollWidth <= e.clientWidth)).toBe(true);
    // Nothing in a cell runs into the next one.
    expect(await right(page).locator("td, thead th").evaluateAll((cells) => cells.filter((c) => c.scrollWidth > c.clientWidth + 1).map((c) => c.textContent))).toEqual([]);
    if (width > 1000) {
      const [tag, actions] = await Promise.all(["#tag", "#actions"].map((s) => page.locator(s).boundingBox()));
      expect(tag!.x + tag!.width).toBeLessThan(actions!.x);
    }
  });
}
