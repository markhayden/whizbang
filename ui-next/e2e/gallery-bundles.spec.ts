// The screenshots of Bundles, the replay of one run and chain replay (plan mU, task B9a;
// frames D3.6, D3.8 and D3.9), at 1440, on a host of its own with a new store. Compared on
// Ubuntu only, where their baselines are made (playwright.config.ts runs gallery*.spec.ts on
// Linux alone). What a run's time names (run ids, the bundle's digest, how long a run took)
// is masked; the pictures come from fixed seeds.
import type { Locator, Page } from "@playwright/test";
import { expect, test, withHost } from "./fixtures";
import { openForm } from "./form";
import { bundledVia, chainVia } from "./bundled";

async function still(page: Page, mask: Locator[] = []) {
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all([...document.images].map((image) => (image.complete ? undefined : new Promise((done) => image.addEventListener("load", done, { once: true })))));
  });
  return { animations: "disabled" as const, caret: "hide" as const, scale: "css" as const, mask: [page.locator(".status-bar"), page.locator(".top-bar .spend"), ...mask] };
}

test("Bundles, Replay and Chain replay at 1440", async ({ page, request, pageDir }) => {
  await withHost(pageDir, [], async (host) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const chain = await chainVia(request, host, 61, "the hose");
    const digest = await bundledVia(request, host, [chain.removal, chain.check]);
    // Bundles (D3.6): the bundle shown beside the list.
    await openForm(page, host, `#/bundles/${digest}`);
    await expect(page.locator(".bundles-card--shown")).toContainText("step 2 replays offline");
    await expect(page.locator(".bundle-row__picture")).toBeVisible();
    await expect.soft(page).toHaveScreenshot("bundles-1440.png", await still(page, [page.locator(".bundle-row__when"), page.locator(".bundles-card__digest")]));
    // Chain replay (D3.9): step 2 to review, its candidate bound to step 1's new run.
    await page.locator(".bundles-card--shown").getByRole("button", { name: "Replay a step at a time" }).click();
    const first = page.getByRole("button", { name: /^Run step 1 · / });
    await expect(first).toBeEnabled();
    await first.click();
    await page.getByRole("region", { name: "The chain" }).getByRole("link", { name: "Continue to step 2" }).click();
    await expect(page.getByRole("button", { name: /^Run step 2 · / })).toBeEnabled();
    await expect(page.locator(".viewer img").first()).toBeVisible();
    await expect.soft(page).toHaveScreenshot(
      "chain-1440.png",
      await still(page, [page.locator(".chain-step__line"), page.locator(".chain-main__bar"), page.locator(".chain-input__name"), page.locator(".chain-input__differs")]),
    );
    // Replay (D3.8): the dialog with the live cost reviewed, then the report of an offline replay.
    await page.goto(`${host.address}#/run/${chain.removal}`);
    await page.locator(".answer").getByRole("button", { name: "More" }).click();
    await page.getByRole("menuitem", { name: "Replay…" }).click();
    const dialog = page.getByRole("dialog", { name: "Replay Remove what you name" });
    await dialog.getByRole("radio").nth(1).check();
    await expect(dialog.getByRole("group", { name: "Live, with the cost reviewed" })).toBeVisible();
    await expect.soft(dialog).toHaveScreenshot("replay-dialog-1440.png", await still(page, [dialog.locator(".replay-dialog__line")]));
    await dialog.getByRole("radio").nth(0).check();
    await dialog.getByRole("button", { name: "Replay offline" }).click();
    const report = page.getByRole("region", { name: "Replay report" });
    await expect(report.locator(".replay-report__title")).toHaveText("Reproduced");
    await expect.soft(report).toHaveScreenshot("replay-report-1440.png", await still(page, [report.locator(".replay-report__of")]));
  });
});
