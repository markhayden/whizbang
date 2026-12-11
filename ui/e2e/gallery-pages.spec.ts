// The screenshots of Home, a kit's page and search open (plan mU, task B6; frames D3.1, D3.2
// and D6.1), at 1440, on a host of its own with a new store, so nothing another case did is
// in them. Compared on Ubuntu only, where their baselines are made (playwright.config.ts
// runs gallery*.spec.ts on Linux alone); the store's folder, a new name each run, is masked.
import type { Page } from "@playwright/test";
import { expect, test, withHost } from "./fixtures";

const READY = /(?<!not )ready/;

async function still(page: Page) {
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all([...document.images].map((image) => (image.complete ? undefined : new Promise((done) => image.addEventListener("load", done, { once: true })))));
  });
  return { animations: "disabled" as const, caret: "hide" as const, scale: "css" as const, mask: [page.locator(".status-bar")] };
}

test("Home, a kit's page and search open at 1440", async ({ page, pageDir }) => {
  await withHost(pageDir, [], async (host) => {
    await page.setViewportSize({ width: 1440, height: 940 });
    await page.goto(host.opening);
    await expect(page.getByRole("status")).toContainText(READY);
    await expect(page.locator(".home__library .home__none")).toBeVisible();
    await expect.soft(page).toHaveScreenshot("home-1440.png", await still(page));
    await page.keyboard.press("ControlOrMeta+k");
    await page.getByLabel("Search tools, tasks, examples and pictures").fill("fill");
    await expect(page.getByRole("option").first()).toBeVisible();
    await expect.soft(page).toHaveScreenshot("search-1440.png", await still(page));
    await page.keyboard.press("Escape");
    await page.evaluate(() => {
      window.location.hash = "#/k/rascal";
    });
    await expect(page.getByRole("heading", { level: 1, name: "Rascal" })).toBeVisible();
    await page.setViewportSize({ width: 1440, height: 1000 });
    await expect.soft(page).toHaveScreenshot("kit-1440.png", await still(page));
  });
});
