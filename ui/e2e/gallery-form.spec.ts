// The screenshots of the task form (plan mU, task B2a; frames 01, D4.05, D4.06) at 1440, on a
// host of its own with a new store: empty, ready, not ready, and a paid run over what is
// left. Compared on Ubuntu only, where their baselines are made (playwright.config.ts runs
// gallery*.spec.ts on Linux alone). What is left is read from the books; for the run over
// it, the page is told a smaller allowance than the store's, so nothing is spent or reset.
import type { Page } from "@playwright/test";
import { expect, test, withHost } from "./fixtures";
import { give, openForm, runButton } from "./form";

async function still(page: Page) {
  await page.evaluate(async () => {
    (document.activeElement as HTMLElement | null)?.blur();
    await document.fonts.ready;
    await Promise.all([...document.images].map((image) => (image.complete ? undefined : new Promise((done) => image.addEventListener("load", done, { once: true })))));
  });
  return { animations: "disabled" as const, caret: "hide" as const, scale: "css" as const };
}

test("the task form at 1440: empty, ready, not ready and over what is left", async ({ page, pageDir }) => {
  await withHost(pageDir, [], async (host) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await openForm(page, host, "#/k/rascal/remove_prompt");
    await expect(page.getByRole("heading", { level: 1, name: "Remove what you name" })).toBeVisible();
    await expect(page.locator(".run-dock__said")).toHaveText("Give Picture, What to remove.");
    await expect.soft(page).toHaveScreenshot("form-empty-1440.png", await still(page));
    await give(page, "image", "porch.png", 7, [640, 480]);
    await page.locator("#field-prompt").fill("the hose");
    await expect(runButton(page)).toBeEnabled();
    await expect(page.locator(".task-canvas__picture")).toBeVisible();
    await expect.soft(page).toHaveScreenshot("form-ready-1440.png", await still(page));
    await page.locator("#field-filler").click();
    await page.getByRole("radiogroup", { name: "Filler" }).locator("label", { hasText: "remote-fill" }).click();
    await expect(page.locator(".run-dock__said")).toContainText("fill");
    await page.getByRole("link", { name: "Approve…" }).scrollIntoViewIfNeeded();
    await expect.soft(page).toHaveScreenshot("form-not-ready-1440.png", await still(page));
    await page.locator("#field-filler").click();
    await page.getByRole("radiogroup", { name: "Filler" }).locator("label", { hasText: "cloud-fill" }).click();
    await expect(runButton(page)).toBeEnabled();
    // Over what is left: the books say a cent is left of a dollar.
    await page.route("**/api/spend", (route) =>
      route.fulfill({ json: { epoch: 1, allowance: 1, counted: { exactly: true, sum: { usd: 0.99 } }, charged: { usd: 0.99 }, held: { usd: 0 }, unresolved: { usd: 0 }, left: 0.01 } }),
    );
    await page.reload();
    await expect(page.getByRole("region", { name: "RUN DOCK · OVER WHAT'S LEFT" })).toContainText("short by");
    await expect(page.locator(".task-canvas__picture")).toBeVisible();
    await expect.soft(page).toHaveScreenshot("form-over-1440.png", await still(page));
  });
});
