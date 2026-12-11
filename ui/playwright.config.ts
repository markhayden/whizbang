// The Chrome tier (plan mU, tasks B1b and S; ADR 0043): Playwright's runner driving the
// Google Chrome installed on the machine (`channel: "chrome"`; no browser is downloaded), one
// worker, no retry, 30 seconds a case. Two projects, each starting its own fixture host:
// `page`, on the page the fixture host embeds (ui/dist, as the binary ships it), and
// `gallery`, with `--page-dir` (a debug build's switch) on the gallery build
// (target/ui-gallery), for the screenshot cases and the shell's cases, which read its sample
// of a page of three columns. `scripts/e2e.sh` builds the gallery and the fixture host, runs
// this, and holds its test time to the tier's limit.
import { resolve } from "node:path";
import { defineConfig } from "@playwright/test";
import type { PageOptions } from "./e2e/fixtures";

/** The screenshot cases (gallery*.spec.ts) run on Linux alone, where their baselines are made (plan mU, B1c). */
const screenshots = process.platform === "linux" ? ["**/gallery*.spec.ts"] : [];

export default defineConfig<PageOptions>({
  testDir: "e2e",
  testMatch: "**/*.spec.ts",
  workers: 1,
  // Each case is its own unit of a shard (one worker still runs them one at a time), so each
  // shard of CI holds a share of this tree's cases.
  fullyParallel: true,
  retries: 0,
  timeout: 30_000,
  expect: { timeout: 10_000 },
  forbidOnly: true,
  outputDir: "../target/e2e/results",
  reporter: [["list"], ["json", { outputFile: "../target/e2e/report.json" }], ["html", { outputFolder: "../target/e2e/html", open: "never" }]],
  use: {
    channel: "chrome",
    headless: true,
    viewport: { width: 1440, height: 900 },
    trace: "retain-on-failure",
    launchOptions: {
      // A name a hostile page could point at loopback (security.spec.ts): resolved by
      // Chrome alone, so the machine's own resolver is not touched.
      args: ["--host-resolver-rules=MAP rebind.test 127.0.0.1"],
    },
  },
  projects: [
    // The shell's cases read the gallery build's sample of a page of three columns (B1c).
    // No page folder: the page the fixture host embeds.
    { name: "page", testIgnore: ["**/gallery*.spec.ts", "**/shell.spec.ts"], use: { pageDir: "" } },
    { name: "gallery", testMatch: [...screenshots, "**/shell.spec.ts"], use: { pageDir: resolve("../target/ui-gallery") } },
  ],
});
