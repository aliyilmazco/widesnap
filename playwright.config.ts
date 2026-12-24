import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 60_000,
  expect: {
    timeout: 15_000,
  },
  outputDir: "coverage/playwright-results",
  preserveOutput: "failures-only",
  reporter: process.env.CI ? [["github"], ["list"]] : "list",
  use: {
    channel: "chromium",
    actionTimeout: 15_000,
    navigationTimeout: 15_000,
  },
});
