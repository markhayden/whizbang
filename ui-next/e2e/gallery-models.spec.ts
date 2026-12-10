// The screenshots of Models (plan mU, task B8; frames D3.5, D3.5b and D6.3) at 1440, on a host
// of its own with a new store: the page, Where pictures go, the approval's dialog and the
// allowance's. Compared on Ubuntu only, where their baselines are made (playwright.config.ts
// runs gallery*.spec.ts on Linux alone). The store's folder and the config's file, each a
// new name each run, and the day the store's allowance was set are masked.
import type { Page } from "@playwright/test";
import { expect, test, withHost } from "./fixtures";
import { openModels, recipient } from "./models";

async function still(page: Page) {
  await page.evaluate(async () => {
    await document.fonts.ready;
  });
  return { animations: "disabled" as const, caret: "hide" as const, scale: "css" as const, mask: [page.locator(".status-bar"), page.locator(".allowance-row__spent"), page.locator(".approve__file")] };
}

test("Models, where pictures go, approving a recipient and changing the allowance at 1440", async ({ page, pageDir }) => {
  await withHost(pageDir, [], async (host) => {
    // Tall enough for the whole page, which scrolls inside the shell.
    await page.setViewportSize({ width: 1440, height: 1200 });
    await openModels(page, host);
    await expect(page.locator(".models-panel .model-row").first()).toBeVisible();
    await expect(recipient(page, "https://remote-fill.example.org")).toBeVisible();
    await expect(page.locator(".allowance-row")).toContainText("left of $10.00");
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await expect.soft(page).toHaveScreenshot("models-1440.png", await still(page));
    await expect.soft(page.locator(".recipients")).toHaveScreenshot("egress-1440.png", await still(page));
    await page.setViewportSize({ width: 1440, height: 900 });
    await recipient(page, "https://remote-fill.example.org").getByRole("button", { name: "Approve…" }).click();
    const dialog = page.getByRole("dialog", { name: "Send pictures to remote-fill.example.org?" });
    await expect(dialog.getByRole("button", { name: "Approve remote-fill.example.org" })).toBeFocused();
    await expect.soft(page).toHaveScreenshot("approve-1440.png", await still(page));
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Change the allowance" }).click();
    await expect(page.getByLabel("New allowance, in US dollars")).toBeFocused();
    await expect.soft(page).toHaveScreenshot("allowance-1440.png", await still(page));
  });
});
