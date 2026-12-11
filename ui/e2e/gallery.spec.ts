// The screenshots of the gallery build (plan mU, task B1c, item 4; spec section 7, item 3):
// the gallery at 1440, and the shell of three columns at 1280, 1440 and 1920. They are
// compared on Ubuntu only, where their baselines are made (playwright.config.ts runs this
// file on Linux alone); fonts are the bundled ones and animations are off.
import { expect, test } from "./fixtures";

const still = { animations: "disabled", caret: "hide", scale: "css" } as const;

async function open(page: import("@playwright/test").Page, opening: string, hash: string) {
  await page.goto(opening);
  await page.evaluate((to) => {
    window.localStorage.clear();
    window.location.hash = to;
  }, hash);
  await page.evaluate(async () => {
    await document.fonts.ready;
  });
}

test("the gallery at 1440", async ({ page, host }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page, host.opening, "#/components");
  await expect(page.getByRole("heading", { name: "Components · v1.0" })).toBeVisible();
  // The page scrolls inside the shell, so the window is made as tall as the gallery.
  const tall = await page.evaluate(() => document.querySelector(".shell__page")?.scrollHeight ?? 900);
  await page.setViewportSize({ width: 1440, height: tall + 52 });
  await expect(page).toHaveScreenshot("gallery-1440.png", still);
});

test("the shell at 1280, 1440 and 1920", async ({ page, host }) => {
  for (const [width, height] of [
    [1280, 800],
    [1440, 900],
    [1920, 1080],
  ] as const) {
    await page.setViewportSize({ width, height });
    await open(page, host.opening, "#/components/shell");
    await page.reload();
    await expect(page.locator(".columns__main")).toBeVisible();
    // Soft, so one run shows each width's picture when more than one has changed.
    await expect.soft(page).toHaveScreenshot(`shell-${width}.png`, still);
  }
});
