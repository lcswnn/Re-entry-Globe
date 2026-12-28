import { defineConfig, devices } from "@playwright/test";

const PORT = 3100;

export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  // GitHub's machines have no graphics chip, and some are half as fast again as others. With four browsers
  // at once, the slow ones ran out of time on a different test each run.
  workers: process.env.CI ? 3 : 4,
  timeout: process.env.CI ? 90_000 : 30_000,
  expect: { timeout: process.env.CI ? 25_000 : 5_000 },
  reporter: [["list"]],
  use: {
    ...devices["Desktop Chrome"],
    baseURL: `http://127.0.0.1:${PORT}`,
    viewport: { width: 1440, height: 900 },
    // Your own Chrome locally; the browser Playwright installs on GitHub.
    channel: process.env.CI ? undefined : "chrome",
    launchOptions: { args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] },
  },
  webServer: { command: `npm run start -- -p ${PORT}`, url: `http://127.0.0.1:${PORT}`, reuseExistingServer: !process.env.CI },
});
